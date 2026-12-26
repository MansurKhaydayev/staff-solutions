// Seite „Unterschriftsmappe“ (#mappe/<Dienstverhältnis>): Der neue Mitarbeiter unterschreibt am iPad
// zuerst den Dienstzettel, dann (wenn eingeschaltet) den Dienstvertrag, dann die Onboarding-Unterlagen.
// Das PDF erzeugt die Edge Function.
import * as api from "./api.js";
import { $, text, datum } from "./hilfen.js";
import { heuteWien } from "./frist.js";
import { unterschriftsFeld } from "./unterschrift.js";
import { fehlendText } from "./vertrag.js";

let lauf = 0;  // verhindert, dass eine ältere Antwort eine neuere Ansicht überschreibt

const ziel = () => $("#mappe-inhalt");

export async function mappeZeigen(stand, dvId) {
  const meinLauf = ++lauf;
  ziel().innerHTML = '<p class="leer-zustand">Mappe wird geladen …</p>';
  let m;
  try {
    m = await api.funktion("mappe_inhalt", { p_dienstverhaeltnis_id: dvId });
  } catch (fehler) {
    if (meinLauf !== lauf) return;
    ziel().innerHTML = `<p class="fehler">Die Mappe konnte nicht geladen werden: ${text(fehler.message)}</p>
      <p><a href="#mitarbeiter">Zur Mitarbeiterliste</a></p>`;
    return;
  }
  if (meinLauf !== lauf) return;
  const offen = m.schritte.findIndex((s) => s.status === "offen");
  if (offen < 0) fertigZeigen(m, dvId);
  else schrittZeigen(stand, m, offen, dvId);
}

const TITEL = { dienstzettel: "Dienstzettel", dienstvertrag: "Dienstvertrag", onboarding: "Onboarding" };
const GROSS = { DIENSTZETTEL: "Dienstzettel", DIENSTVERTRAG: "Dienstvertrag" };
const STATUS = { unterschrieben: "unterschrieben", abgeschlossen: "erledigt", abgelehnt: "abgelehnt", offen: "offen" };

function fortschritt(m, aktuell) {
  return `<ol class="mappe-fortschritt">${m.schritte.map((s, i) => {
    const name = s.inhalt?.titel || s.titel || TITEL[s.art];
    const zustand = i === aktuell ? "aktuell" : s.status === "offen" ? "offen" : s.status === "abgelehnt" ? "abgelehnt" : "erledigt";
    return `<li class="${zustand}"${i === aktuell ? ' aria-current="step"' : ""}>${text(GROSS[name] || name)}
      <small>${text(i === aktuell ? "jetzt" : STATUS[s.status] || s.status)}</small></li>`;
  }).join("")}</ol>`;
}

// Beim Vertrag: Inhaltsübersicht, die zu den Abschnitten springt (langer Text am iPad)
function uebersicht(inhalt) {
  if (inhalt.art !== "dienstvertrag" || (inhalt.abschnitte || []).length < 4) return "";
  return `<nav class="mappe-uebersicht" aria-label="Inhalt des Vertrags"><h3>Inhalt</h3><ol>${inhalt.abschnitte.map((a, i) =>
    `<li><a href="#" data-abschnitt="${i}">${text(a.titel)}</a></li>`).join("")}</ol></nav>`;
}

export function blatt(inhalt) {
  return `<article id="mappe-blatt" class="mappe-blatt">
    <p class="mappe-firma">${text(inhalt.kopf?.firma)}<br><span>${text(inhalt.kopf?.adresse)}</span></p>
    <h2>${text(inhalt.titel)}</h2>
    ${inhalt.untertitel ? `<p class="mappe-untertitel">${text(inhalt.untertitel)}</p>` : ""}
    ${(inhalt.felder || []).length ? `<dl class="mappe-felder">${inhalt.felder.map(([b, w]) =>
      `<div><dt>${text(b)}</dt><dd>${text(w)}</dd></div>`).join("")}</dl>` : ""}
    ${uebersicht(inhalt)}
    ${(inhalt.abschnitte || []).map((a, i) => `<section id="mappe-abschnitt-${i}" tabindex="-1">${a.titel ? `<h3>${text(a.titel)}</h3>` : ""}
      ${String(a.text ?? "").split("\n").map((z) => `<p>${text(z)}</p>`).join("")}</section>`).join("")}
  </article>`;
}

function schrittZeigen(stand, m, index, dvId) {
  const s = m.schritte[index];
  const onboarding = s.art === "onboarding";
  const zeile = (s.inhalt?.unterschrift_zeilen || []).find((z) => z.rolle === "mitarbeiter");
  const fristOffen = s.art === "dienstzettel" && m.frist?.verletzt;
  const freiwillig = s.pflicht === false;
  const fehlend = s.art === "dienstvertrag" ? s.inhalt?.fehlend || [] : [];
  ziel().innerHTML = `
    <header class="mappe-kopf">
      <h1 class="seitentitel">Unterschriftsmappe: ${text(m.name)}</h1>
      <p class="mappe-schritt">Schritt ${index + 1} von ${m.schritte.length}${freiwillig ? ' <span class="merkmal">freiwillig</span>' : ""}</p>
      ${fortschritt(m, index)}
    </header>
    ${blatt(s.inhalt)}
    ${fehlend.length ? `<p id="mappe-fehlt" class="fehler" role="alert">Im Vertrag fehlt: ${text(fehlendText(fehlend))}.
      Bitte zuerst in der Akte ergänzen (Tätigkeit: in den Einstellungen bei der Funktion), dann die Mappe neu öffnen.</p>` : ""}
    <section class="mappe-unterschrift" aria-label="Unterschrift">
      ${freiwillig ? '<p class="hinweis" id="mappe-freiwillig">Diese Unterlage ist freiwillig. Du kannst sie auch ablehnen.</p>' : ""}
      <label class="ankreuzen"><input type="checkbox" id="mappe-gelesen"> Ich habe den Text gelesen und bin einverstanden.</label>
      <p class="mappe-ort">${text(m.ort)}, ${text(datum(heuteWien()))}</p>
      <div id="unterschrift-feld" class="unterschrift-feld"></div>
      <div class="unterschrift-unter">
        <span>${text(zeile?.beschriftung || "Unterschrift")}</span>
        <button type="button" class="knopf knopf-leise" id="unterschrift-loeschen">Unterschrift löschen</button>
      </div>
      <p id="unterschrift-hinweis" class="hinweis" hidden>Die Bildschirmgröße hat sich geändert. Bitte erneut unterschreiben.</p>
      <div id="mappe-dringend" class="mappe-dringend"${fristOffen ? "" : " hidden"}>
        <label class="feld"><span>Grund für die dringende Anmeldung</span><textarea rows="2" maxlength="300"></textarea></label>
        <p class="hinweis">Der Dienstantritt liegt vor dem frühesten Termin. Mit dem Grund übernimmst du die Verantwortung,
          dass die Anmeldung rechtzeitig erledigt wird. Das Personalbüro sieht den Grund.</p>
      </div>
      <p id="mappe-meldung" class="fehler" role="alert"></p>
      <div class="knopf-reihe">
        <button type="button" class="knopf knopf-haupt" id="mappe-unterschreiben">Unterschreiben</button>
        <button type="button" class="knopf knopf-leise" id="mappe-ablehnen"${onboarding ? "" : " hidden"}>Lehnt ab</button>
        <span id="mappe-ablehnen-frage" class="mappe-frage" hidden>Wirklich ablehnen?
          <button type="button" class="knopf" id="mappe-ablehnen-ja">Ja, lehnt ab</button></span>
        <a href="#akte/${text(dvId)}/dokumente" class="knopf knopf-leise">Später fortsetzen</a>
      </div>
    </section>`;

  const hinweis = $("#unterschrift-hinweis");
  const feld = unterschriftsFeld($("#unterschrift-feld"), { beiGroessenwechsel: () => { hinweis.hidden = false; } });
  const meldung = (t) => { $("#mappe-meldung").textContent = t; };
  const dringend = $("#mappe-dringend");
  const knoepfe = () => ziel().querySelectorAll("#mappe-unterschreiben, #mappe-ablehnen, #mappe-ablehnen-ja");
  let sendet = false;

  ziel().querySelectorAll("[data-abschnitt]").forEach((a) => a.addEventListener("click", (e) => {
    e.preventDefault();
    const ziel_ = $(`#mappe-abschnitt-${a.dataset.abschnitt}`);
    ziel_.scrollIntoView({ behavior: "smooth", block: "start" });
    ziel_.focus({ preventScroll: true });
  }));
  if (fehlend.length) $("#mappe-unterschreiben").disabled = true;

  $("#unterschrift-loeschen").addEventListener("click", () => { feld.loeschen(); hinweis.hidden = true; });
  $("#unterschrift-feld").addEventListener("pointerdown", () => { hinweis.hidden = true; meldung(""); });

  async function senden(ergebnis) {
    sendet = true;
    knoepfe().forEach((k) => { k.disabled = true; });
    const knopf = $("#mappe-unterschreiben");
    const vorher = knopf.textContent;
    knopf.textContent = "Wird abgelegt …";
    meldung("");
    try {
      const daten = { dienstverhaeltnis_id: dvId, art: s.art, fassung: s.fassung, ergebnis };
      if (onboarding) daten.unterlage_id = s.unterlage_id;
      if (ergebnis === "unterschrieben") daten.png_base64 = await base64(await feld.png());
      const grund = dringend.hidden ? "" : dringend.querySelector("textarea").value.trim();
      if (grund) daten.dringend_grund = grund;
      await api.mappe("mitarbeiter", daten);
      await mappeZeigen(stand, dvId);
    } catch (fehler) {
      if (fehler.frist) {
        dringend.hidden = false;
        dringend.querySelector("textarea").focus();
      }
      meldung(fehler.message);
      knoepfe().forEach((k) => { k.disabled = false; });
      knopf.textContent = vorher;
      sendet = false;
    }
  }

  $("#mappe-unterschreiben").addEventListener("click", () => {
    if (sendet || fehlend.length) return;
    if (!$("#mappe-gelesen").checked) return meldung("Bitte bestätigen, dass der Text gelesen wurde.");
    if (feld.leer()) return meldung("Bitte unterschreiben.");
    if (!dringend.hidden && !dringend.querySelector("textarea").value.trim()) {
      return meldung("Bitte einen Grund für die dringende Anmeldung angeben.");
    }
    senden("unterschrieben");
  });
  $("#mappe-ablehnen").addEventListener("click", () => { $("#mappe-ablehnen-frage").hidden = false; });
  $("#mappe-ablehnen-ja").addEventListener("click", () => { if (!sendet) senden("abgelehnt"); });
}

function fertigZeigen(m, dvId) {
  const abgelehnt = m.schritte.filter((s) => s.status === "abgelehnt");
  // Ist nicht bekannt, ob eine Unterlage Pflicht war, stehen beide Sätze da
  const folgen = [
    abgelehnt.some((s) => s.pflicht !== true) ? "Freiwillige Unterlagen sind damit erledigt." : "",
    abgelehnt.some((s) => s.pflicht !== false) ? "Abgelehnte Pflichtunterlagen klärt das Personalbüro mit der Geschäftsführung." : "",
  ].filter(Boolean).join(" ");
  ziel().innerHTML = `
    <section id="mappe-fertig" class="mappe-fertig">
      <h1 class="seitentitel">Unterschriftsmappe: ${text(m.name)}</h1>
      ${fortschritt(m, -1)}
      <p class="mappe-ergebnis">Fertig. Alle Unterlagen sind abgelegt.</p>
      ${abgelehnt.length ? `<p class="hinweis">Abgelehnt: ${abgelehnt.map((s) => text(s.titel || s.inhalt?.titel || "Unterlage")).join(", ")}.
        ${folgen}</p>` : ""}
      ${"uebergabe" in m ? uebergabeFrage(m.uebergabe) : ""}
      <p><a href="#akte/${text(dvId)}/dokumente" class="knopf knopf-haupt">Zur Akte</a></p>
    </section>`;
  ziel().querySelectorAll("[data-uebergabe]").forEach((k) => k.addEventListener("click", async () => {
    const art = k.dataset.uebergabe;
    const meldung = $("#uebergabe-meldung");
    ziel().querySelectorAll("[data-uebergabe]").forEach((x) => { x.disabled = true; });
    meldung.className = "hinweis";
    meldung.textContent = "Wird gespeichert …";
    try {
      await api.funktion("uebergabe_festhalten", { p_dienstverhaeltnis_id: dvId, p_art: art });
      ziel().querySelectorAll("[data-uebergabe]").forEach((x) => x.setAttribute("aria-pressed", String(x === k)));
      meldung.textContent = art === "email" ? "Gespeichert: Die Unterlagen kommen per E-Mail." : "Gespeichert: Die Unterlagen kommen ausgedruckt.";
    } catch (fehler) {
      meldung.className = "fehler";
      meldung.textContent = fehler.message;
    }
    ziel().querySelectorAll("[data-uebergabe]").forEach((x) => { x.disabled = false; });
  }));
}

// „Wie möchtest du deine Unterlagen erhalten?“ – das Büro sieht die Wahl beim Vermerk „ausgehändigt“
function uebergabeFrage(gewaehlt) {
  const knopf = (art, name) => `<button type="button" class="knopf" data-uebergabe="${art}" aria-pressed="${gewaehlt === art}">${name}</button>`;
  return `<section class="mappe-uebergabe" aria-labelledby="uebergabe-frage">
    <h2 id="uebergabe-frage">Wie möchtest du deine Unterlagen erhalten?</h2>
    <div class="knopf-reihe">${knopf("ausdruck", "Ausgedruckt")}${knopf("email", "Per E-Mail")}</div>
    <p id="uebergabe-meldung" class="hinweis" role="status">${gewaehlt ? (gewaehlt === "email" ? "Gewählt: per E-Mail." : "Gewählt: ausgedruckt.") : ""}</p>
  </section>`;
}

export function base64(blob) {
  return new Promise((ok, nein) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result).split(",")[1]);
    r.onerror = () => nein(new Error("Die Unterschrift konnte nicht gelesen werden."));
    r.readAsDataURL(blob);
  });
}
