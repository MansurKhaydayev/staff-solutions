// Einstellungen-Seite: Rechte je Rolle, Funktionen, Regeln für Dienstverträge.
// Jede Änderung wird sofort gespeichert. Ob sie erlaubt ist, entscheidet die
// Datenbank; diese Seite zeigt nur das Ergebnis an.
import * as api from "./api.js";
import { euro, betragLesen } from "./fristen.js";
import { text, einmal } from "./hilfen.js";
import { austrittsartenVergessen } from "./akte_austritt.js";
import { vertragEinrichten, vertragLaden } from "./einstellungen_vertrag.js";
import { EBENEN, ebenenText } from "./organigramm.js";

const $ = (sel) => document.querySelector(sel);

const STUFEN = ["sieht_kontakt", "sieht_personendaten", "sieht_entgelt", "sieht_lohnverrechnung", "sieht_dokumente"];
const STUFEN_NAMEN = {
  sieht_kontakt: "Kontakt", sieht_personendaten: "Personendaten", sieht_entgelt: "Entgelt",
  sieht_lohnverrechnung: "Lohnverrechnung", sieht_dokumente: "Dokumente",
};
const REIHENFOLGE = ["admin", "geschaeftsfuehrung", "hr", "buchhaltung", "verwaltung",
  "bereichsleitung", "standortleitung", "mitarbeiter"];
const REICHWEITE = { alle: "Alle Standorte", zugeordnet: "Nur zugeordnete", eigene: "Nur eigene Daten" };
// Kästchen in Tabellen: die ganze Zelle ist Klickfläche (mindestens 48 × 48 px)
const haken = (eingabe) => `<label class="haken-zelle">${eingabe}</label>`;

// ---------------------------------------------------------------- Speichern der Reihe nach, ohne Eingaben zu verlieren
// Jede Änderung wird sofort gespeichert und danach neu gezeichnet. Damit schnelle Klicks hintereinander alle ankommen,
// läuft immer nur ein Speichern. Beim Neuzeichnen bleiben die Felder stehen (gleiches Element, gleicher Fokus): Was gerade
// getippt wird oder noch auf das Speichern wartet, wird nicht überschrieben.
let schlange = Promise.resolve();
let wartend = [];      // [{ feld, wert }] angeklickt, aber noch nicht gespeichert
let gesendet = null;   // { feld, wert } wird gerade gespeichert

const FELDER = "input[data-feld], select[data-feld], textarea[data-feld], input[data-rolle], input[data-id]";
const feldName = (el) => [el.dataset.id, el.dataset.rolle, el.dataset.feld].join("|");
const wertVon = (el) => (el.type === "checkbox" ? el.checked : el.value);
const hatText = (el) => el.tagName !== "SELECT" && el.type !== "checkbox";

// arbeit(wert) speichert und zeichnet neu. Der Wert gilt, wie er beim Ändern war.
function nacheinander(el, arbeit) {
  const auftrag = { feld: feldName(el), wert: wertVon(el) };
  wartend.push(auftrag);
  schlange = schlange.then(async () => {
    wartend = wartend.filter((a) => a !== auftrag);
    gesendet = auftrag;
    try { await arbeit(auftrag.wert); } finally { gesendet = null; }
  }).catch((fehler) => meldung(`Nicht gespeichert: ${fehler.message}`, true));
  return schlange;
}

// Feld auf den gespeicherten Wert bringen, außer jemand hat dort inzwischen etwas anderes eingegeben
function feldAngleichen(alt, neu) {
  if (wartend.some((a) => a.feld === feldName(alt))) return;
  if (!hatText(alt)) { if (alt.type === "checkbox") alt.checked = neu.checked; else alt.value = neu.value; return; }
  const getippt = alt.value !== alt.defaultValue && !(gesendet?.feld === feldName(alt) && gesendet.wert === alt.value);
  if (!getippt && alt.value !== neu.value) alt.value = neu.value;
  alt.defaultValue = neu.defaultValue;
}

const gleichesFeld = (a, b) => feldName(a) === feldName(b) && a.dataset.text === b.dataset.text && a.dataset.textZeile === b.dataset.textZeile;
function gleichGebaut(a, b) {
  if (a.nodeName !== b.nodeName) return false;
  if (a.nodeType !== Node.ELEMENT_NODE || a.nodeName === "TEXTAREA") return a.nodeType !== Node.ELEMENT_NODE || gleichesFeld(a, b);
  return gleichesFeld(a, b) && a.childNodes.length === b.childNodes.length
    && [...a.childNodes].every((k, i) => gleichGebaut(k, b.childNodes[i]));
}
function angleichen(a, b) {
  if (a.nodeType !== Node.ELEMENT_NODE) { if (a.nodeValue !== b.nodeValue) a.nodeValue = b.nodeValue; return; }
  if (a.className !== b.className) a.className = b.className;
  if (b.hasAttribute("aria-label")) a.setAttribute("aria-label", b.getAttribute("aria-label"));
  if (a.matches(FELDER)) feldAngleichen(a, b);
  else [...a.childNodes].forEach((k, i) => angleichen(k, b.childNodes[i]));
}

// Tabelle oder Liste neu zeichnen: gleicher Aufbau = nur Werte angleichen; sonst (neue Zeile, andere Reihenfolge) neu
// aufbauen und Eingaben, offene Texte und Fokus übernehmen
function neuZeichnen(sel, html) {
  const ziel = $(sel);
  const neu = ziel.cloneNode(false);
  neu.innerHTML = html;
  if (ziel.childNodes.length === neu.childNodes.length && [...ziel.childNodes].every((k, i) => gleichGebaut(k, neu.childNodes[i]))) {
    [...ziel.childNodes].forEach((k, i) => angleichen(k, neu.childNodes[i]));
    return;
  }
  const alte = new Map([...ziel.querySelectorAll(FELDER)].map((el) => [feldName(el), el]));
  const offen = [...ziel.querySelectorAll("[data-text-zeile]:not([hidden])")].map((z) => z.dataset.textZeile);
  const fokus = ziel.contains(document.activeElement) ? document.activeElement : null;
  const auswahl = fokus && fokus.matches("input[type=text], textarea") ? [fokus.selectionStart, fokus.selectionEnd] : null;
  ziel.replaceChildren(...neu.childNodes);
  for (const id of offen) {
    const zeile = ziel.querySelector(`[data-text-zeile="${CSS.escape(id)}"]`);
    if (!zeile) continue;
    zeile.hidden = false;
    ziel.querySelector(`[data-text="${CSS.escape(id)}"]`)?.setAttribute("aria-expanded", "true");
  }
  for (const el of ziel.querySelectorAll(FELDER)) {
    const alt = alte.get(feldName(el));
    if (!alt) continue;
    const warte = wartend.findLast((a) => a.feld === feldName(el));
    if (warte) { if (el.type === "checkbox") el.checked = warte.wert; else el.value = warte.wert; }
    else if (hatText(el) && alt.value !== alt.defaultValue && !(gesendet?.feld === feldName(el) && gesendet.wert === alt.value)) {
      el.value = alt.value;
      // Der Browser meldet „change“ nur für selbst Getipptes, nicht für übernommenen Text: beim Verlassen nachholen
      let gemeldet = false;
      el.addEventListener("change", () => { gemeldet = true; }, { once: true });
      el.addEventListener("blur", () => { if (!gemeldet && el.value !== el.defaultValue) el.dispatchEvent(new Event("change", { bubbles: true })); }, { once: true });
    }
    if (alt === fokus) {
      el.focus({ preventScroll: true });
      if (auswahl) el.setSelectionRange(...auswahl);
    }
  }
}

// Felder der Formulare mit eigenem „Speichern“: Beim Öffnen der Seite (frisch) und nach dem Speichern dieser Werte
// (gespeichert) kommt der Stand aus der Datenbank, sonst bleibt stehen, was jemand gerade eingetippt hat
function formularFuellen(felder, werte, { frisch = false, gespeichert = null } = {}) {
  for (const [name, wert] of Object.entries(werte)) {
    const el = felder[name];
    if (frisch || el.value === el.defaultValue || gespeichert?.[name] === el.value) el.value = wert;
    el.defaultValue = wert;
  }
}
const formularWerte = (form) => Object.fromEntries([...form.elements].filter((el) => el.name).map((el) => [el.name, el.value]));

let stand;
let neuLaden;
let eingerichtet = false;

export function einstellungenZeigen(s, nachAenderung) {
  stand = s;
  neuLaden = nachAenderung;
  const verwalten = Boolean(stand.recht.darf_verwalten);
  // Wer nur das Analyse-Recht vergibt (z. B. Geschäftsführung ohne „verwalten“), sieht nur diesen Teil
  document.querySelectorAll("#seite-einstellungen .einstellung").forEach((el) => {
    el.hidden = el.id === "einstellung-analyse" ? !stand.recht.vergibt_analyse_export : !verwalten;
  });
  if (!eingerichtet) {
    $("#analyse-rechte").addEventListener("change", analyseRechtSetzen);
    $("#rechte").addEventListener("change", rechtAendern);
    $("#funktionen").addEventListener("change", funktionAendern);
    $("#regeln").addEventListener("submit", regelnSpeichern);
    $("#onboarding-einstellungen").addEventListener("change", onboardingAendern);
    $("#onboarding-neu").addEventListener("submit", onboardingAnlegen);
    $("#onboarding-einstellungen").addEventListener("click", (e) => {
      const k = e.target.closest("[data-text]");
      if (!k) return;
      const zeile = document.querySelector(`[data-text-zeile="${k.dataset.text}"]`);
      zeile.hidden = !zeile.hidden;
      k.setAttribute("aria-expanded", String(!zeile.hidden));
      if (!zeile.hidden) zeile.querySelector("textarea").focus();
    });
    $("#textbausteine").addEventListener("change", bausteinAendern);
    $("#textbausteine").addEventListener("click", bausteinAbweichend);
    $("#textbaustein-gmbh").addEventListener("change", bausteineZeichnen);
    $("#textbaustein-neu").addEventListener("submit", bausteinAnlegen);
    $("#austritt-regeln").addEventListener("submit", austrittRegelnSpeichern);
    $("#lohnverrechner-einstellungen").addEventListener("change", lohnverrechnerAendern);
    $("#austrittsarten-einstellungen").addEventListener("change", austrittsartAendern);
    $("#austrittsart-neu").addEventListener("submit", austrittsartAnlegen);
    vertragEinrichten({ stand: () => stand, neuLaden: () => neuLaden(), meldung });
    eingerichtet = true;
  }
  analyseRechteZeichnen();
  if (!verwalten) return;
  // Beim Öffnen steht überall der gespeicherte Stand (z. B. statt einer abgelehnten Eingabe vom letzten Mal)
  for (const el of $("#seite-einstellungen").querySelectorAll(FELDER)) {
    if (el.closest("#vorlage-editor")) continue;   // hat einen eigenen Entwurf, der beim Seitenwechsel bleibt
    if (hatText(el) && !wartend.some((a) => a.feld === feldName(el))) el.value = el.defaultValue;
  }
  zeichnen({ frisch: true });
  // Beim ersten Öffnen sind einige Tabellen noch leer: sagen, dass sie kommen
  if (!geladen) meldung(LAEDT);
  Promise.allSettled([onboardingLaden(), bausteineLaden(), vertragLaden(), austrittLaden({ frisch: true })]).then(() => {
    geladen = true;
    if ($("#einstellungen-status").textContent === LAEDT) meldung("");
  });
}
const LAEDT = "Wird geladen …";
let geladen = false;

// ---------------------------------------------------------------- Austritt: Abmeldefrist, Mail-Adressen, Austrittsarten
export const mailGueltig = (t) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(t);
const MAIL_FEHLER = "Bitte eine gültige E-Mail-Adresse eingeben.";
let lohnverrechner = [];
let austrittsarten = [];

async function austrittLaden(optionen) {
  formularFuellen($("#austritt-regeln").elements, {
    abmeldefrist_tage: String(stand.organisation.abmeldefrist_tage ?? 7), buero_email: stand.organisation.buero_email || "" }, optionen);
  try {
    [lohnverrechner, austrittsarten] = await Promise.all([
      api.lesen("lohnverrechner", "select=id,name,email&order=name"),
      api.lesen("austrittsart", "select=*&order=reihenfolge,bezeichnung"),
    ]);
  } catch (e) {
    meldung(`Austritt-Einstellungen nicht geladen: ${e.message}`, true);
  }
  neuZeichnen("#lohnverrechner-einstellungen", lohnverrechner.map((l) => `<tr><th scope="row">${text(l.name)}</th>
    <td><input type="email" data-id="${text(l.id)}" value="${text(l.email || "")}" maxlength="200" aria-label="${text(l.name)}: E-Mail"></td></tr>`).join("")
    || '<tr><td colspan="2">Noch keine Lohnverrechner hinterlegt.</td></tr>');
  neuZeichnen("#austrittsarten-einstellungen", austrittsarten.map((a) => `<tr${a.aktiv ? "" : ' class="inaktiv"'}>
    <th scope="row"><input type="text" data-id="${text(a.id)}" data-feld="bezeichnung" value="${text(a.bezeichnung)}" maxlength="120" aria-label="Bezeichnung"></th>
    <td><input type="number" data-id="${text(a.id)}" data-feld="reihenfolge" value="${text(a.reihenfolge)}" min="0" step="1" aria-label="${text(a.bezeichnung)}: Reihenfolge"></td>
    <td class="mit-haken">${haken(`<input type="checkbox" data-id="${text(a.id)}" data-feld="aktiv"${a.aktiv ? " checked" : ""} aria-label="${text(a.bezeichnung)}: aktiv">`)}</td></tr>`).join(""));
}

async function austrittRegelnSpeichern(e) {
  e.preventDefault();
  const f = e.target.elements;
  const tage = Number(f.abmeldefrist_tage.value);
  const mail = f.buero_email.value.trim();
  if (!Number.isInteger(tage) || tage < 1 || tage > 7 || f.abmeldefrist_tage.value === "") return meldung("Bitte 1 bis 7 Tage eingeben.", true);
  if (mail && !mailGueltig(mail)) return meldung(MAIL_FEHLER, true);
  let gespeichert = formularWerte(e.target);
  await nacheinander(e.target, async () => {
    try {
      await api.aendern("organisation", `id=eq.${stand.organisation.id}`, { abmeldefrist_tage: tage, buero_email: mail || null });
      await neuLaden();
      meldung("Austritt-Einstellungen gespeichert.");
    } catch (fehler) {
      meldung(`Nicht gespeichert: ${fehler.message}`, true);
      gespeichert = null;
    }
    await austrittLaden({ gespeichert });
  });
}

function lohnverrechnerAendern(e) {
  const l = lohnverrechner.find((x) => x.id === e.target.dataset.id);
  if (!l) return;
  const mail = e.target.value.trim();
  if (mail && !mailGueltig(mail)) return meldung(MAIL_FEHLER, true);
  return nacheinander(e.target, async () => {
    try {
      await api.aendern("lohnverrechner", `id=eq.${l.id}`, { email: mail || null });
      meldung(`Gespeichert: ${l.name}.`);
    } catch (fehler) {
      meldung(`Nicht gespeichert: ${fehler.message}`, true);
    }
    await austrittLaden();
  });
}

function austrittsartAendern(e) {
  const el = e.target;
  const a = austrittsarten.find((x) => x.id === el.dataset.id);
  if (!a) return;
  const name = el.dataset.feld === "bezeichnung";
  return nacheinander(el, async (roh) => {
    const wert = el.dataset.feld === "reihenfolge" ? Number(roh) : name ? String(roh).trim() : roh;
    if (name && !wert) { meldung("Die Bezeichnung darf nicht leer sein.", true); return austrittLaden(); }
    try {
      await api.aendern("austrittsart", `id=eq.${a.id}`, { [el.dataset.feld]: wert });
      austrittsartenVergessen();
      meldung(`Gespeichert: ${name ? wert : a.bezeichnung}.`);
    } catch (fehler) {
      meldung(`Nicht gespeichert: ${fehler.message}`, true);
    }
    await austrittLaden();
  });
}

const sendeKnopf = (e) => e.target.querySelector("button[type=submit]");

async function austrittsartAnlegen(e) {
  e.preventDefault();
  const f = e.target.elements;
  const bezeichnung = f.bezeichnung.value.trim();
  if (!bezeichnung) return;
  let schluessel = schluesselAus(bezeichnung);
  while (austrittsarten.some((a) => a.schluessel === schluessel)) schluessel += "_neu";
  const reihenfolge = Math.max(0, ...austrittsarten.map((a) => Number(a.reihenfolge) || 0)) + 1;
  await einmal(sendeKnopf(e), async () => {
    try {
      await api.anlegen("austrittsart", { organisation_id: stand.organisation.id, schluessel, bezeichnung, reihenfolge, aktiv: true });
      austrittsartenVergessen();
      meldung(`Hinzugefügt: ${bezeichnung}.`);
      e.target.reset();
    } catch (fehler) {
      meldung(`Nicht gespeichert: ${fehler.message}`, true);
    }
    await austrittLaden();
  });
}

// ---------------------------------------------------------------- Recht „Analyse herunterladen“
// Nur über public.analyse_recht_setzen (prüft, ob man vergeben darf, und protokolliert jede Änderung).
// Mitarbeiter mit Reichweite „eigene“ sehen ohnehin nur sich selbst; für sie ist die Analyse sinnlos.
function analyseRechteZeichnen() {
  if (!stand.recht.vergibt_analyse_export) return;
  $("#analyse-rechte").innerHTML = (stand.rechte || [])
    .filter((r) => r.reichweite !== "eigene")
    .sort((a, b) => REIHENFOLGE.indexOf(a.rolle) - REIHENFOLGE.indexOf(b.rolle))
    .map((r) => `<li><label class="ankreuzen"><input type="checkbox" data-analyse-recht="${text(r.rolle)}"${r.darf_analyse_export ? " checked" : ""}>
      ${text(r.bezeichnung || r.rolle)}</label></li>`).join("");
}

async function analyseRechtSetzen(e) {
  const feld = e.target;
  const rolle = stand.rechte.find((r) => r.rolle === feld.dataset.analyseRecht);
  if (!rolle) return;
  const darf = feld.checked;
  feld.disabled = true;
  try {
    await api.funktion("analyse_recht_setzen", { p_rolle: rolle.rolle, p_darf: darf });
    rolle.darf_analyse_export = darf;
    if (rolle.rolle === stand.profil.rolle) stand.recht.darf_analyse_export = darf;
    meldung(`Gespeichert: ${rolle.bezeichnung || rolle.rolle} ${darf ? "darf" : "darf nicht mehr"} die Analyse herunterladen.`);
  } catch (fehler) {
    feld.checked = !darf;
    meldung(`Nicht gespeichert: ${fehler.message}`, true);
  } finally {
    feld.disabled = false;
  }
}

// ---------------------------------------------------------------- Textbausteine für den Dienstzettel
let bausteine = [];

async function bausteineLaden() {
  const auswahl = $("#textbaustein-gmbh");
  if (!auswahl.options.length) {
    auswahl.innerHTML = '<option value="">Alle GmbHs</option>' + [...stand.gesellschaften.values()]
      .map((g) => `<option value="${text(g.id)}">${text(g.name)}</option>`).join("");
  }
  try {
    bausteine = await api.lesen("textbaustein", "select=*&order=reihenfolge,titel");
  } catch (e) {
    meldung(`Textbausteine nicht geladen: ${e.message}`, true);
    bausteine = [];
  }
  bausteineZeichnen();
}

function bausteinFelder(b, hinweis = "") {
  return `<div class="baustein${b.aktiv ? "" : " inaktiv"}">
    <div class="reihe">
      <label class="feld"><span>Titel</span><input data-id="${b.id}" data-feld="titel" value="${text(b.titel)}" maxlength="80"></label>
      <label class="feld schmal"><span>Reihenfolge</span><input type="number" data-id="${b.id}" data-feld="reihenfolge" value="${text(b.reihenfolge)}" min="0" step="1"></label>
      <label class="ankreuzen"><input type="checkbox" data-id="${b.id}" data-feld="aktiv"${b.aktiv ? " checked" : ""}> aktiv</label>
    </div>
    <label class="feld"><span>Text${hinweis}</span><textarea data-id="${b.id}" data-feld="text" rows="3">${text(b.text)}</textarea></label>
  </div>`;
}

function bausteineZeichnen() {
  const gmbh = $("#textbaustein-gmbh").value;
  const alle = bausteine.filter((b) => !b.gesellschaft_id);
  $("#textbaustein-neu").hidden = Boolean(gmbh);
  if (!gmbh) {
    neuZeichnen("#textbausteine", alle.map((b) => bausteinFelder(b)).join("") || '<p class="leer-zustand">Noch keine Textbausteine.</p>');
    return;
  }
  const name = stand.gesellschaften.get(gmbh)?.name || "diese GmbH";
  neuZeichnen("#textbausteine", alle.map((b) => {
    const eigen = bausteine.find((x) => x.gesellschaft_id === gmbh && x.schluessel === b.schluessel);
    if (eigen) return bausteinFelder(eigen, ` (nur ${text(name)})`);
    return `<div class="baustein geerbt"><p><strong>${text(b.titel)}</strong> – gilt wie für alle GmbHs.</p>
      <p class="einleitung klein">${text(b.text)}</p>
      <button type="button" class="knopf knopf-leise" data-abweichend="${text(b.schluessel)}">Für ${text(name)} abweichend festlegen</button></div>`;
  }).join(""));
}

function bausteinAendern(e) {
  const el = e.target;
  const b = bausteine.find((x) => x.id === el.dataset.id);
  if (!b) return;
  return nacheinander(el, async (roh) => {
    const wert = el.dataset.feld === "reihenfolge" ? Number(roh) : roh;
    if (el.dataset.feld === "titel" && !String(wert).trim()) { meldung("Der Titel darf nicht leer sein.", true); return bausteineZeichnen(); }
    try {
      await api.aendern("textbaustein", `id=eq.${b.id}`, { [el.dataset.feld]: wert });
      meldung(`Gespeichert: ${b.titel}.`);
    } catch (f) {
      meldung(`Nicht gespeichert: ${f.message}`, true);
    }
    await bausteineLaden();
  });
}

async function bausteinAbweichend(e) {
  const k = e.target.closest("[data-abweichend]");
  if (!k) return;
  const gmbh = $("#textbaustein-gmbh").value;
  const vorlage = bausteine.find((b) => !b.gesellschaft_id && b.schluessel === k.dataset.abweichend);
  await einmal(k, async () => {
    try {
      await api.anlegen("textbaustein", { organisation_id: stand.organisation.id, gesellschaft_id: gmbh, schluessel: vorlage.schluessel,
        titel: vorlage.titel, text: vorlage.text, reihenfolge: vorlage.reihenfolge });
      meldung(`Eigene Fassung angelegt: ${vorlage.titel}. Jetzt den Text anpassen.`);
    } catch (f) {
      meldung(`Nicht gespeichert: ${f.message}`, true);
    }
    await bausteineLaden();
  });
}

// „Dienstort & Wechsel“ → „dienstort_wechsel“
export function schluesselAus(titel) {
  return titel.toLowerCase().replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss")
    .replace(/[^a-z]+/g, "_").replace(/^_+|_+$/g, "") || "abschnitt";
}

async function bausteinAnlegen(e) {
  e.preventDefault();
  const f = e.target.elements;
  const titel = f.titel.value.trim();
  if (!titel) return;
  let schluessel = schluesselAus(titel);
  while (bausteine.some((b) => !b.gesellschaft_id && b.schluessel === schluessel)) schluessel += "_neu";
  const reihenfolge = Math.max(0, ...bausteine.map((b) => Number(b.reihenfolge) || 0)) + 1;
  await einmal(sendeKnopf(e), async () => {
    try {
      await api.anlegen("textbaustein", { organisation_id: stand.organisation.id, gesellschaft_id: null, schluessel, titel,
        text: f.text.value.trim(), reihenfolge });
      meldung(`Hinzugefügt: ${titel}.`);
      e.target.reset();
    } catch (fehler) {
      meldung(`Nicht gespeichert: ${fehler.message}`, true);
    }
    await bausteineLaden();
  });
}

// ---------------------------------------------------------------- Onboarding-Unterlagen
// Anzeigetexte aus den Begriffen der Firma (z. B. Studio, Büro); Werte in der Datenbank: standort | zentrale | beide
const giltTexte = () => {
  const ort = stand?.begriffe?.standort?.einzahl || "Studio";
  const zentrale = stand?.begriffe?.zentrale?.einzahl || "Büro";
  return { beide: `${ort} und ${zentrale}`, standort: `nur ${ort}`, zentrale: `nur ${zentrale}` };
};
const giltOptionen = (wert) => Object.entries(giltTexte()).map(([w, t]) =>
  `<option value="${w}"${wert === w ? " selected" : ""}>${text(t)}</option>`).join("");
let unterlagen = [];

async function onboardingLaden() {
  try {
    unterlagen = await api.lesen("onboarding_unterlage", "select=*&order=reihenfolge,bezeichnung");
  } catch (e) {
    meldung(`Onboarding-Unterlagen nicht geladen: ${e.message}`, true);
    unterlagen = [];
  }
  onboardingZeichnen();
}

function onboardingZeichnen() {
  const neu = $("#onboarding-neu").elements.gilt_fuer;
  const gewaehlt = neu.value || "beide";
  neu.innerHTML = giltOptionen(gewaehlt);
  neuZeichnen("#onboarding-einstellungen", unterlagen.map((u) => `<tr${u.aktiv ? "" : ' class="inaktiv"'}>
    <th scope="row"><input type="text" data-id="${u.id}" data-feld="bezeichnung" value="${text(u.bezeichnung)}"
      aria-label="Bezeichnung" maxlength="120"></th>
    <td><input type="number" data-id="${u.id}" data-feld="reihenfolge" value="${text(u.reihenfolge)}" min="0" step="1"
      aria-label="${text(u.bezeichnung)}: Reihenfolge"></td>
    <td class="mit-haken">${haken(`<input type="checkbox" data-id="${u.id}" data-feld="pflicht"${u.pflicht ? " checked" : ""}
      aria-label="${text(u.bezeichnung)}: Pflicht">`)}</td>
    <td><select data-id="${u.id}" data-feld="gilt_fuer" aria-label="${text(u.bezeichnung)}: gilt für">${giltOptionen(u.gilt_fuer)}</select></td>
    <td class="mit-haken">${haken(`<input type="checkbox" data-id="${u.id}" data-feld="aktiv"${u.aktiv ? " checked" : ""}
      aria-label="${text(u.bezeichnung)}: aktiv">`)}</td>
    <td><button type="button" class="knopf knopf-leise" data-text="${u.id}" aria-expanded="false">${u.text ? "Text bearbeiten" : "Text fehlt"}</button></td>
  </tr>
  <tr class="text-zeile" data-text-zeile="${u.id}" hidden><td colspan="6">
    <label class="feld"><span>Text, den der Mitarbeiter in der Unterschriftsmappe liest</span>
      <textarea data-id="${u.id}" data-feld="text" rows="4">${text(u.text || "")}</textarea></label></td></tr>`).join("")
    || '<tr><td colspan="6">Noch keine Unterlagen.</td></tr>');
}

function onboardingAendern(e) {
  const el = e.target;
  const u = unterlagen.find((x) => x.id === el.dataset.id);
  if (!u) return;
  return nacheinander(el, async (roh) => {
    const wert = el.dataset.feld === "reihenfolge" ? Number(roh) : roh;
    if (el.dataset.feld === "bezeichnung" && !String(wert).trim()) { meldung("Die Bezeichnung darf nicht leer sein.", true); return onboardingZeichnen(); }
    try {
      await api.aendern("onboarding_unterlage", `id=eq.${u.id}`, { [el.dataset.feld]: wert });
      meldung(`Gespeichert: ${u.bezeichnung}.`);
    } catch (f) {
      meldung(`Nicht gespeichert: ${f.message}`, true);
    }
    await onboardingLaden();
  });
}

async function onboardingAnlegen(e) {
  e.preventDefault();
  const f = e.target.elements;
  const bezeichnung = f.bezeichnung.value.trim();
  if (!bezeichnung) return;
  const reihenfolge = Math.max(0, ...unterlagen.map((u) => Number(u.reihenfolge) || 0)) + 1;
  await einmal(sendeKnopf(e), async () => {
    try {
      await api.anlegen("onboarding_unterlage", { organisation_id: stand.organisation.id, bezeichnung, reihenfolge,
        pflicht: f.pflicht.checked, gilt_fuer: f.gilt_fuer.value });
      meldung(`Hinzugefügt: ${bezeichnung}.`);
      e.target.reset();
    } catch (fehler) {
      meldung(`Nicht gespeichert: ${fehler.message}`, true);
    }
    await onboardingLaden();
  });
}

function zeichnen(optionen) {
  const rechte = [...stand.rechte].sort((a, b) => REIHENFOLGE.indexOf(a.rolle) - REIHENFOLGE.indexOf(b.rolle));
  neuZeichnen("#rechte", rechte.map((r) => {
    const gesperrt = r.rolle === "admin" ? " disabled" : "";
    const kaestchen = STUFEN.map((k) => `<td class="mit-haken">${haken(`<input type="checkbox" data-rolle="${r.rolle}" data-feld="${k}"
        aria-label="${text(r.bezeichnung)}: ${STUFEN_NAMEN[k]}"${r[k] ? " checked" : ""}${gesperrt}>`)}</td>`).join("");
    const reichweite = `<select data-rolle="${r.rolle}" data-feld="reichweite" aria-label="${text(r.bezeichnung)}: Standorte"${gesperrt}>
        ${Object.entries(REICHWEITE).map(([w, t]) => `<option value="${w}"${r.reichweite === w ? " selected" : ""}>${t}</option>`).join("")}
      </select>`;
    return `<tr>
      <th scope="row">${text(r.bezeichnung)}</th>
      ${kaestchen}
      <td>${reichweite}</td>
      <td class="mit-haken">${haken(`<input type="checkbox" data-rolle="${r.rolle}" data-feld="darf_anlegen"
        aria-label="${text(r.bezeichnung)}: darf anlegen"${r.darf_anlegen ? " checked" : ""}${gesperrt}>`)}</td>
      <td class="mit-haken">${haken(`<input type="checkbox" data-rolle="${r.rolle}" data-feld="darf_arbeitgeber_unterschreiben"
        aria-label="${text(r.bezeichnung)}: Arbeitgeber-Unterschrift"${r.darf_arbeitgeber_unterschreiben ? " checked" : ""}${gesperrt}>`)}</td>
      <td class="mit-haken">${haken(`<input type="checkbox" data-rolle="${r.rolle}" data-feld="darf_liste_export"
        aria-label="${text(r.bezeichnung)}: Liste exportieren"${r.darf_liste_export ? " checked" : ""}${gesperrt}>`)}</td>
    </tr>`;
  }).join(""));

  // Spalte „Im Organigramm“ erst, wenn die Datenbank sie kennt (Migration 047)
  const mitOrganigramm = stand.funktionen.some((f) => "organigramm" in f);
  // Spalten „… darf anlegen“: die Rollen der Gruppe Leitung mit ihrem Anzeigenamen
  const SPALTEN = ["standortleitung", "bereichsleitung"];   // bisherige Reihenfolge: Studioleitung vor Regionalleitung
  const rang = (r) => (SPALTEN.includes(r.rolle) ? SPALTEN.indexOf(r.rolle) : SPALTEN.length);
  const leitungen = rechte.filter((r) => r.gruppe === "leitung").sort((a, b) => rang(a) - rang(b));
  $("#funktionen-kopf").innerHTML = `<th scope="col">Funktion</th><th scope="col">Arbeitet im</th>
    ${leitungen.map((r) => `<th scope="col">${text(r.bezeichnung)} darf anlegen</th>`).join("")}
    <th scope="col">Leiterzulage möglich</th>${mitOrganigramm ? '<th scope="col">Im Organigramm</th>' : ""}<th scope="col">Tätigkeit (Dienstzettel und Vertrag)</th>`;
  const ort = stand.begriffe?.standort?.einzahl || "Studio";
  const zentraleText = stand.begriffe?.zentrale?.einzahl || "Büro";
  const ebenen = ebenenText(stand);
  const ebeneWahl = (f) => `<select data-id="${f.id}" data-feld="organigramm" aria-label="${text(f.name)}: im Organigramm">
    <option value="">Nicht zeigen</option>${EBENEN.map((e) =>
    `<option value="${e}"${f.organigramm === e ? " selected" : ""}>${text(ebenen[e])}</option>`).join("")}</select>`;
  neuZeichnen("#funktionen", stand.funktionen.map((f) => {
    const zentrale = f.bereich === "zentrale";
    const darf = (rolle) => (f.anlegen_durch || []).includes(rolle);
    return `<tr>
      <th scope="row">${text(f.name)}</th>
      <td>${text(zentrale ? zentraleText : ort)}</td>
      ${leitungen.map((r) => `<td class="mit-haken">${haken(`<input type="checkbox" data-id="${f.id}" data-rolle="${text(r.rolle)}"
        aria-label="${text(f.name)}: ${text(r.bezeichnung)} darf anlegen"${darf(r.rolle) ? " checked" : ""}${zentrale ? " disabled" : ""}>`)}</td>`).join("")}
      <td class="mit-haken">${haken(`<input type="checkbox" data-id="${f.id}" data-feld="leiterzulage_moeglich"
        aria-label="${text(f.name)}: Leiterzulage möglich"${f.leiterzulage_moeglich ? " checked" : ""}>`)}</td>
      ${mitOrganigramm ? `<td>${ebeneWahl(f)}</td>` : ""}
      <td><textarea data-id="${f.id}" data-feld="taetigkeit" rows="2" maxlength="2000" class="taetigkeit"
        aria-label="${text(f.name)}: Tätigkeit" placeholder="z. B. Beratung und Betreuung der Kunden">${text(f.taetigkeit || "")}</textarea></td>
    </tr>`;
  }).join(""));

  const grenze = stand.organisation.geringfuegig_grenze;
  formularFuellen($("#regeln").elements, {
    ...Object.fromEntries(["vollzeit_stunden", "max_stunden_tag", "probezeit_monate", "befristung_monate",
      "tage_dazwischen_vor", "tage_dazwischen_nach"].map((name) => [name, String(stand.organisation[name] ?? "")])),
    geringfuegig_grenze: grenze === null || grenze === undefined || grenze === "" ? "" : euro(grenze),
    anmeldung_stichzeit: String(stand.organisation.anmeldung_stichzeit || "12:00").slice(0, 5),
  }, optionen);
}

function meldung(textInhalt, fehler = false) {
  const el = $("#einstellungen-status");
  el.textContent = textInhalt;
  el.classList.toggle("fehler", fehler);
}

async function speichernUnd(aktion, erfolg, gespeichert = null) {
  try {
    await aktion();
    await neuLaden();
    meldung(erfolg);
  } catch (e) {
    meldung(`Nicht gespeichert: ${e.message}`, true);
    gespeichert = null;
  }
  zeichnen({ gespeichert });
}

function rechtAendern(e) {
  const el = e.target;
  const rolle = stand.rechte.find((r) => r.rolle === el.dataset.rolle);
  return nacheinander(el, (wert) => speichernUnd(
    () => api.aendern("rollen_recht",
      `organisation_id=eq.${stand.organisation.id}&rolle=eq.${encodeURIComponent(el.dataset.rolle)}`,
      { [el.dataset.feld]: wert }),
    `Gespeichert: ${rolle.bezeichnung}.`));
}

function funktionAendern(e) {
  const el = e.target;
  return nacheinander(el, (wert) => {
    const f = stand.funktionen.find((x) => x.id === el.dataset.id);   // erst jetzt: mit dem Haken, der davor gespeichert wurde
    let werte;
    if (el.dataset.feld === "taetigkeit") {
      werte = { taetigkeit: wert.trim() };
    } else if (el.dataset.feld === "organigramm") {
      werte = { organigramm: wert || null };
    } else if (el.dataset.feld) {
      werte = { [el.dataset.feld]: wert };
    } else {
      const menge = new Set(f.anlegen_durch || []);
      if (wert) menge.add(el.dataset.rolle); else menge.delete(el.dataset.rolle);
      werte = { anlegen_durch: [...menge] };
    }
    return speichernUnd(async () => {
      await api.aendern("funktion", `id=eq.${f.id}`, werte);
      Object.assign(f, werte);
    }, `Gespeichert: ${f.name}.`);
  });
}

async function regelnSpeichern(e) {
  e.preventDefault();
  const r = e.target.elements;
  const zahl = (n) => (r[n].value === "" ? null : Number(r[n].value));
  const grenze = betragLesen(r.geringfuegig_grenze.value);
  if (Number.isNaN(grenze) || grenze < 0) {
    r.geringfuegig_grenze.focus();
    return meldung("Bitte die Geringfügigkeitsgrenze als Betrag eingeben, z. B. 551,10.", true);
  }
  const eingetippt = formularWerte(e.target);
  const werte = {
    vollzeit_stunden: zahl("vollzeit_stunden"),
    max_stunden_tag: zahl("max_stunden_tag"),
    geringfuegig_grenze: grenze,
    probezeit_monate: zahl("probezeit_monate"),
    befristung_monate: zahl("befristung_monate"),
    anmeldung_stichzeit: r.anmeldung_stichzeit.value || "12:00",
    tage_dazwischen_vor: zahl("tage_dazwischen_vor"),
    tage_dazwischen_nach: zahl("tage_dazwischen_nach"),
  };
  await nacheinander(e.target, () =>
    speichernUnd(() => api.aendern("organisation", `id=eq.${stand.organisation.id}`, werte), "Regeln gespeichert.", eingetippt));
}
