// Einstellungen „Dienstvertrag“: Schalter für die Mappe, Vorlagen mit Abschnitten, Platzhalter, Vorschau.
// Gespeichert wird nur über public.vertragsvorlage_speichern / _aktiv_setzen: die Datenbank prüft die
// Platzhalter und legt jede Änderung als neue Fassung an (alte Fassungen bleiben erhalten).
import * as api from "./api.js";
import { PLATZHALTER, BEDINGUNGEN, BEISPIEL, ersetzen } from "./vertrag.js";

const $ = (sel) => document.querySelector(sel);

let umgebung;          // { stand(), neuLaden(), meldung(text, fehler) }
let vorlagen = [];     // aktuelle Fassungen (ersetzt_durch ist leer)
let abschnitte = new Map();   // vorlage_id -> Abschnitte
let entwurf = null;    // { id, name, funktion_id, gesellschaft_id, abschnitte: [{ titel, text, bedingung }] }
let zuletzt = null;    // zuletzt bearbeitetes Feld (für „Platzhalter einfügen“)

export function vertragEinrichten(u) {
  umgebung = u;
  $("#vertrag-in-mappe").addEventListener("change", mappeSchalten);
  $("#vertragsvorlagen").addEventListener("change", aktivSetzen);
  $("#vertragsvorlagen").addEventListener("click", (e) => {
    const k = e.target.closest("[data-vorlage-bearbeiten]");
    if (k) editorOeffnen(vorlagen.find((v) => v.id === k.dataset.vorlageBearbeiten));
  });
  $("#vorlage-neu").addEventListener("click", () => editorOeffnen(null));
  $("#vorlage-abbrechen").addEventListener("click", editorSchliessen);
  $("#abschnitt-neu").addEventListener("click", () => {
    entwurf.abschnitte.push({ titel: "", text: "", bedingung: "immer" });
    abschnitteZeichnen();
    $(`#vorlage-abschnitte [data-i="${entwurf.abschnitte.length - 1}"][data-feld="titel"]`).focus();
  });
  const liste = $("#vorlage-abschnitte");
  liste.addEventListener("input", abschnittGeaendert);
  liste.addEventListener("change", abschnittGeaendert);
  liste.addEventListener("focusin", (e) => { if (e.target.matches("input[data-feld], textarea[data-feld]")) zuletzt = e.target; });
  liste.addEventListener("click", abschnittKnopf);
  $("#platzhalter-knoepfe").innerHTML = Object.entries(PLATZHALTER).map(([n, t]) =>
    `<button type="button" class="knopf knopf-leise platzhalter" data-platzhalter="${n}" title="${text(t)}">{{${n}}}</button>`).join("");
  $("#platzhalter-knoepfe").addEventListener("click", platzhalterEinfuegen);
  const form = $("#vorlage-editor");
  form.addEventListener("input", (e) => { if (e.target.name === "name") entwurf.name = e.target.value; });
  form.addEventListener("change", (e) => { if (e.target.name === "funktion_id" || e.target.name === "gesellschaft_id") entwurf[e.target.name] = e.target.value || null; });
  form.addEventListener("submit", speichern);
}

export async function vertragLaden() {
  schalterZeichnen();
  try {
    vorlagen = await api.lesen("vertragsvorlage", "select=*&ersetzt_durch=is.null&order=name");
    const ids = vorlagen.map((v) => v.id);
    const liste = ids.length
      ? await api.lesen("vertragsabschnitt", `select=*&vorlage_id=in.(${ids.join(",")})&order=reihenfolge`)
      : [];
    abschnitte = new Map(ids.map((id) => [id, liste.filter((a) => a.vorlage_id === id)]));
  } catch (e) {
    umgebung.meldung(`Vertragsvorlagen nicht geladen: ${e.message}`, true);
    vorlagen = [];
    abschnitte = new Map();
  }
  listeZeichnen();
  schalterZeichnen();
}

// ---------------------------------------------------------------- Schalter „in der Mappe verwenden“
function schalterZeichnen() {
  const org = umgebung.stand().organisation;
  const an = Boolean(org.vertrag_in_mappe);
  $("#vertrag-in-mappe").checked = an;
  const keineVorlage = !vorlagen.some((v) => v.aktiv);
  let hinweis = an
    ? `Eingeschaltet. Gilt für neue Dienstverhältnisse mit Dienstantritt ab ${datum(org.vertrag_ab)}.`
    : "Ausgeschaltet: Die Mappe enthält nur den Dienstzettel und die Onboarding-Unterlagen.";
  if (an && keineVorlage) hinweis += " Achtung: Es ist noch keine Vorlage eingeschaltet.";
  $("#vertrag-ab-hinweis").textContent = hinweis;
}

async function mappeSchalten(e) {
  const an = e.target.checked;
  const org = umgebung.stand().organisation;
  try {
    await api.aendern("organisation", `id=eq.${org.id}`, { vertrag_in_mappe: an });
    await umgebung.neuLaden();
    umgebung.meldung(an ? "Dienstvertrag in der Mappe eingeschaltet." : "Dienstvertrag in der Mappe ausgeschaltet.");
  } catch (f) {
    umgebung.meldung(`Nicht gespeichert: ${f.message}`, true);
  }
  schalterZeichnen();
}

// ---------------------------------------------------------------- Liste der Vorlagen
function giltFuer(v) {
  const s = umgebung.stand();
  const teile = [];
  if (v.funktion_id) teile.push(s.funktionen.find((f) => f.id === v.funktion_id)?.name || "eine Funktion");
  if (v.gesellschaft_id) teile.push(s.gesellschaften.get(v.gesellschaft_id)?.name || "eine GmbH");
  return teile.length ? teile.join(" in ") : "alle Dienstverhältnisse";
}

function listeZeichnen() {
  $("#vertragsvorlagen").innerHTML = vorlagen.map((v) => `<tr${v.aktiv ? "" : ' class="inaktiv"'}>
    <th scope="row">${text(v.name)}</th>
    <td>${text(giltFuer(v))}</td>
    <td>${(abschnitte.get(v.id) || []).length}</td>
    <td><input type="checkbox" data-vorlage-aktiv="${v.id}"${v.aktiv ? " checked" : ""} aria-label="${text(v.name)}: aktiv"></td>
    <td><button type="button" class="knopf knopf-leise" data-vorlage-bearbeiten="${v.id}">Bearbeiten</button></td>
  </tr>`).join("") || '<tr><td colspan="5">Noch keine Vorlage. Mit „Neue Vorlage“ anlegen.</td></tr>';
}

async function aktivSetzen(e) {
  const el = e.target.closest("[data-vorlage-aktiv]");
  if (!el) return;
  const v = vorlagen.find((x) => x.id === el.dataset.vorlageAktiv);
  try {
    await api.funktion("vertragsvorlage_aktiv_setzen", { p_vorlage_id: v.id, p_aktiv: el.checked });
    umgebung.meldung(`Gespeichert: ${v.name} ${el.checked ? "eingeschaltet" : "ausgeschaltet"}.`);
  } catch (f) {
    umgebung.meldung(`Nicht gespeichert: ${f.message}`, true);
  }
  await vertragLaden();
}

// ---------------------------------------------------------------- Bearbeiten
function editorOeffnen(v) {
  const s = umgebung.stand();
  entwurf = v
    ? { id: v.id, name: v.name, funktion_id: v.funktion_id, gesellschaft_id: v.gesellschaft_id,
      abschnitte: (abschnitte.get(v.id) || []).map((a) => ({ titel: a.titel, text: a.text, bedingung: a.bedingung })) }
    : { id: null, name: "", funktion_id: null, gesellschaft_id: null, abschnitte: [{ titel: "", text: "", bedingung: "immer" }] };
  const f = $("#vorlage-editor").elements;
  f.name.value = entwurf.name;
  f.funktion_id.innerHTML = '<option value="">Alle Funktionen</option>' + s.funktionen
    .map((x) => `<option value="${text(x.id)}"${x.id === entwurf.funktion_id ? " selected" : ""}>${text(x.name)}</option>`).join("");
  f.gesellschaft_id.innerHTML = '<option value="">Alle GmbHs</option>' + [...s.gesellschaften.values()]
    .map((g) => `<option value="${text(g.id)}"${g.id === entwurf.gesellschaft_id ? " selected" : ""}>${text(g.name)}</option>`).join("");
  $("#vorlage-editor-titel").textContent = v ? `Vorlage bearbeiten: ${v.name}` : "Neue Vorlage";
  $("#vorlage-fehler").textContent = "";
  zuletzt = null;
  abschnitteZeichnen();
  $("#vorlage-editor").hidden = false;
  $("#vorlage-neu").hidden = true;
  $("#vorlage-editor-titel").focus();
}

function editorSchliessen() {
  entwurf = null;
  $("#vorlage-editor").hidden = true;
  $("#vorlage-neu").hidden = false;
}

function abschnitteZeichnen() {
  const n = entwurf.abschnitte.length;
  $("#vorlage-abschnitte").innerHTML = entwurf.abschnitte.map((a, i) => `<fieldset class="vorlage-abschnitt">
    <legend>Abschnitt ${i + 1}</legend>
    <div class="reihe">
      <label class="feld breit"><span>Titel</span><input data-i="${i}" data-feld="titel" value="${text(a.titel)}" maxlength="120"></label>
      <label class="feld schmal"><span>Erscheint</span><select data-i="${i}" data-feld="bedingung">${Object.entries(BEDINGUNGEN)
        .map(([w, t]) => `<option value="${w}"${a.bedingung === w ? " selected" : ""}>${text(t)}</option>`).join("")}</select></label>
    </div>
    <label class="feld"><span>Text</span><textarea data-i="${i}" data-feld="text" rows="4" maxlength="10000">${text(a.text)}</textarea></label>
    <div class="reihe">
      <button type="button" class="knopf knopf-leise" data-hoch="${i}"${i === 0 ? " disabled" : ""} aria-label="Abschnitt ${i + 1} nach oben">Nach oben</button>
      <button type="button" class="knopf knopf-leise" data-runter="${i}"${i === n - 1 ? " disabled" : ""} aria-label="Abschnitt ${i + 1} nach unten">Nach unten</button>
      <button type="button" class="knopf knopf-leise" data-weg="${i}"${n === 1 ? " disabled" : ""} aria-label="Abschnitt ${i + 1} aus der Vorlage nehmen">Aus der Vorlage nehmen</button>
    </div>
  </fieldset>`).join("");
  vorschauZeichnen();
}

function abschnittGeaendert(e) {
  const el = e.target;
  if (!el.dataset.feld || el.dataset.i === undefined) return;
  entwurf.abschnitte[Number(el.dataset.i)][el.dataset.feld] = el.value;
  vorschauZeichnen();
}

function abschnittKnopf(e) {
  const k = e.target.closest("[data-hoch], [data-runter], [data-weg]");
  if (!k) return;
  const liste = entwurf.abschnitte;
  let ziel;
  if (k.dataset.hoch !== undefined) {
    const i = Number(k.dataset.hoch);
    [liste[i - 1], liste[i]] = [liste[i], liste[i - 1]];
    ziel = `[data-hoch="${i - 1}"]`;
  } else if (k.dataset.runter !== undefined) {
    const i = Number(k.dataset.runter);
    [liste[i + 1], liste[i]] = [liste[i], liste[i + 1]];
    ziel = `[data-runter="${i + 1}"]`;
  } else {
    liste.splice(Number(k.dataset.weg), 1);
    ziel = "#abschnitt-neu";
  }
  zuletzt = null;
  abschnitteZeichnen();
  const fokus = document.querySelector(ziel);
  (fokus && !fokus.disabled ? fokus : $("#abschnitt-neu")).focus();
}

function platzhalterEinfuegen(e) {
  const k = e.target.closest("[data-platzhalter]");
  if (!k) return;
  const feld = zuletzt && document.body.contains(zuletzt)
    ? zuletzt
    : $(`#vorlage-abschnitte [data-i="${entwurf.abschnitte.length - 1}"][data-feld="text"]`);
  const stueck = `{{${k.dataset.platzhalter}}}`;
  const anfang = feld.selectionStart ?? feld.value.length;
  const ende = feld.selectionEnd ?? anfang;
  feld.value = feld.value.slice(0, anfang) + stueck + feld.value.slice(ende);
  feld.dispatchEvent(new Event("input", { bubbles: true }));
  feld.focus();
  feld.setSelectionRange(anfang + stueck.length, anfang + stueck.length);
}

// Vorschau: Platzhalter mit der Beispielperson ersetzt; unbekannte Platzhalter markiert
function vorschauText(t) {
  return ersetzen(text(t), BEISPIEL).replace(/\{\{[^}]*\}\}/g, (rest) => `<mark>${rest}</mark>`).replace(/\n/g, "<br>");
}

function vorschauZeichnen() {
  $("#vorlage-vorschau").innerHTML = entwurf.abschnitte.map((a, i) => `<section>
    <h5>§ ${i + 1} ${vorschauText(a.titel || "(ohne Titel)")}${a.bedingung && a.bedingung !== "immer"
      ? ` <span class="merkmal">${text(BEDINGUNGEN[a.bedingung])}</span>` : ""}</h5>
    <p>${vorschauText(a.text)}</p></section>`).join("")
    + '<p class="einleitung klein">Abschnitte mit Bedingung stehen nur im Vertrag, wenn die Bedingung zutrifft. Gelb markierte Platzhalter kennt die App nicht.</p>';
}

async function speichern(e) {
  e.preventDefault();
  $("#vorlage-fehler").textContent = "";
  try {
    await api.funktion("vertragsvorlage_speichern", {
      p_vorlage_id: entwurf.id, p_name: entwurf.name.trim(), p_funktion_id: entwurf.funktion_id || null,
      p_gesellschaft_id: entwurf.gesellschaft_id || null,
      p_abschnitte: entwurf.abschnitte.map((a) => ({ titel: a.titel.trim(), text: a.text, bedingung: a.bedingung || "immer" })),
    });
    const name = entwurf.name.trim();
    editorSchliessen();
    umgebung.meldung(`Vorlage gespeichert: ${name}.`);
    await vertragLaden();
    $("#vorlage-neu").focus();
  } catch (f) {
    $("#vorlage-fehler").textContent = f.message;
    umgebung.meldung(`Nicht gespeichert: ${f.message}`, true);
  }
}

function datum(iso) {
  if (!iso) return "heute";
  const [j, m, t] = String(iso).slice(0, 10).split("-");
  return `${t}.${m}.${j}`;
}

function text(wert) {
  return String(wert ?? "").replace(/[&<>"']/g, (z) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[z]);
}
