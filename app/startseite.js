// Startseite: das Wichtigste nach der Anmeldung, ohne zu überfordern.
// Oben was ansteht (offene Punkte, Unterschriften, die nächsten 30 Tage), darunter vier Kernzahlen und ein Weg
// zur Auswertung. Diagramme, Monatstabelle, Verteilungen und der PDF-Download stehen nur in der Auswertung.
// Die Daten kommen aus mitarbeiter_verzeichnis; die Datenbank liefert jeder Rolle nur, was sie sehen darf.
import * as api from "./api.js";
import { $, text, datum } from "./hilfen.js";
import * as k from "./kennzahlen.js";
import { punktText, ueberfaellig } from "./offene_punkte.js";
import { MONATE, zahl, prozent, kachel, hinweisOhneAustritte } from "./auswertung.js";

let geladen = null;     // { zeilen, offen, unterschreiben }

export async function startseiteZeigen(stand, { offenePunkte = false } = {}) {
  const heute = k.heuteWien();
  $("#start-untertitel").textContent = `${stand.organisation?.name || ""} · Stand ${datum(heute)}`.replace(/^ · /, "");
  $("#start-inhalt").innerHTML = '<p class="start-laden">Wird geladen …</p>';
  try {
    const [verzeichnis, status, offen, unterschreiben] = await Promise.all([
      api.funktion("mitarbeiter_verzeichnis"),
      // Status (z. B. „nicht angetreten“) aus dem Austritt-Modul; fehlt er, zählt alles wie bisher
      api.funktion("mitarbeiter_status").catch(() => null),
      offenePunkte ? api.funktion("offene_punkte").catch(() => null) : Promise.resolve(null),
      stand.recht.darf_arbeitgeber_unterschreiben
        ? api.funktion("arbeitgeber_offen_liste").catch(() => null) : Promise.resolve(null),
    ]);
    geladen = { zeilen: k.mitStatus(verzeichnis, status), offen, unterschreiben };
  } catch (fehler) {
    $("#start-inhalt").innerHTML = `<p class="fehler" role="alert">Die Zahlen konnten nicht geladen werden: ${text(fehler.message)}</p>`;
    return;
  }
  const zeilen = k.zaehlbar(geladen.zeilen);
  const probezeit = stand.organisation?.probezeit_monate ?? 1;
  $("#start-inhalt").innerHTML = [
    demoTipp(stand, geladen.zeilen, heute),
    hinweisOhneAustritte(geladen.zeilen),
    teilAchtung(stand, zeilen, heute, probezeit),
    teilKernzahlen(zeilen, heute),
  ].join("");
}

// ------------------------------------------------------------------ Demo: wo man die Mappe ausprobieren kann

// In einer Demo-Firma haben alle, die schon arbeiten, fertige Unterlagen. Offen ist die Mappe nur bei denen,
// die in den nächsten Tagen beginnen: Den Nächsten davon direkt verlinken.
export function demoTipp(stand, zeilen, heute) {
  if (!stand.demoBis || !stand.zentrale) return "";
  const naechster = (zeilen || []).filter((z) => z.eintritt > heute && !z.austritt)
    .sort((a, b) => a.eintritt.localeCompare(b.eintritt))[0];
  if (!naechster) return "";
  return `<p class="start-hinweis demo-tipp" role="note"><strong>Zum Ausprobieren:</strong> Wer in den nächsten Tagen
    beginnt, hat die Unterschriftsmappe noch offen, zum Beispiel
    <a href="#mappe/${text(naechster.dienstverhaeltnis_id)}">${text(`${naechster.vorname} ${naechster.nachname}`)}</a>
    (Beginn ${text(datum(naechster.eintritt))}). Bei allen anderen ist schon alles unterschrieben.</p>`;
}

// ------------------------------------------------------------------ Vier Kernzahlen

function teilKernzahlen(zeilen, heute) {
  const [jahr, monat] = heute.split("-").map(Number);
  const m = k.monatsZahlen(zeilen, jahr, monat, heute);
  const zwoelf = k.zwoelfMonate(zeilen, jahr, monat, heute);
  const name = MONATE[monat - 1];
  const geplant = (n) => (n ? `dazu ${zahl(n)} geplant` : "");
  return `<section class="start-teil" aria-labelledby="t-kern">
    <h2 id="t-kern">Personal auf einen Blick <small>${text(`${name} ${jahr}`)}</small></h2>
    <div class="kacheln kacheln-vier">
      ${kachel("Im Dienst heute", zahl(m.standEnde), `am Monatsanfang ${zahl(m.standAnfang)}`)}
      ${kachel(`Eintritte im ${name}`, zahl(m.eintritte), geplant(m.eintritteGeplant))}
      ${kachel(`Austritte im ${name}`, zahl(m.austritte), geplant(m.austritteGeplant))}
      ${kachel("Fluktuation", prozent(zwoelf.fluktuation), "letzte 12 Monate", "kachel-betont")}
    </div>
    <a class="karte zur-auswertung" href="#auswertung">
      <span><strong>Alle Zahlen in der Auswertung</strong>
        <small>Diagramme, Monatstabelle, Personal nach Arbeitsort und Funktion, PDF</small></span>
      <span class="pfeil" aria-hidden="true">→</span>
    </a>
  </section>`;
}

// ------------------------------------------------------------------ Was ansteht

function personenListe(eintraege, zusatz) {
  if (!eintraege.length) return '<p class="leise">Keine.</p>';
  return `<ul class="personen">${eintraege.slice(0, 6).map((z) =>
    `<li><a href="#akte/${text(z.dienstverhaeltnis_id)}">${text(`${z.nachname} ${z.vorname}`)}</a>` +
    `<span>${text(zusatz(z))}</span></li>`).join("")}</ul>` +
    (eintraege.length > 6 ? `<p class="leise">und ${eintraege.length - 6} weitere</p>` : "");
}

// Offene Punkte direkt zeigen: die ersten 5, überfällige zuerst (rot), dann nach Datum
const ERSTE = 5;
function zuTunOffen(heute) {
  const alle = geladen.offen || [];
  if (!alle.length) return "";
  const sortiert = [...alle].sort((a, b) => (Number(ueberfaellig(b, heute)) - Number(ueberfaellig(a, heute)))
    || (a.datum || "9999").localeCompare(b.datum || "9999") || `${a.nachname}`.localeCompare(`${b.nachname}`, "de"));
  const zeilen = sortiert.slice(0, ERSTE).map((p) => `<li${ueberfaellig(p, heute) ? ' class="ueberfaellig"' : ""}>
      ${ueberfaellig(p, heute) ? '<span class="merkmal merkmal-fehlt">überfällig</span>' : ""}
      <a href="#akte/${text(p.dienstverhaeltnis_id)}/uebersicht">${text(`${p.nachname || ""} ${p.vorname || ""}`.trim() || "–")}</a>
      <span class="was">${text(punktText(p))}${p.datum ? ` · ${text(datum(p.datum))}` : ""}</span></li>`).join("");
  return zuTunKasten("offen", "#offen", "Offene Punkte", alle.length, zeilen,
    `Alle ${zahl(alle.length)} offenen Punkte`);
}

function zuTunUnterschreiben() {
  const alle = geladen.unterschreiben || [];
  if (!alle.length) return "";
  const zeilen = alle.slice(0, ERSTE).map((e) => `<li${e.dringend_grund ? ' class="ueberfaellig"' : ""}>
      ${e.dringend_grund ? '<span class="merkmal merkmal-fehlt">dringend</span>' : ""}
      <a href="#unterschreiben">${text(`${e.nachname || ""} ${e.vorname || ""}`.trim() || "–")}</a>
      <span class="was">${text([e.arbeitsort, e.eintritt ? `ab ${datum(e.eintritt)}` : ""]
        .filter(Boolean).join(" · "))}</span></li>`).join("");
  return zuTunKasten("unterschreiben", "#unterschreiben", "Zu unterschreiben", alle.length, zeilen, `Alle ${zahl(alle.length)} ansehen`);
}

function zuTunKasten(art, ziel, titel, anzahl, zeilen, alleText) {
  return `<div class="karte achtung zu-tun-kasten ${art}">
    <h3><a href="${ziel}">${text(titel)}</a> <span class="anzahl">${zahl(anzahl)}</span></h3>
    <ul class="personen zu-tun-liste">${zeilen}</ul>
    ${anzahl > ERSTE ? `<a class="alle" href="${ziel}">${text(alleText)}</a>` : ""}
  </div>`;
}

function teilAchtung(stand, zeilen, heute, probezeit) {
  const h = k.hinweise(zeilen, heute, probezeit, 30);
  // Nur Kästen mit Einträgen; ist nichts los, steht ein ruhiger Satz statt vier leerer Kästen
  const box = (titel, eintraege, zusatz) => (eintraege.length
    ? `<div class="karte achtung"><h3>${text(titel)} <span class="anzahl">${zahl(eintraege.length)}</span></h3>${personenListe(eintraege, zusatz)}</div>` : "");
  const zuTun = [zuTunOffen(heute), zuTunUnterschreiben()].filter(Boolean);
  const kaesten = [
    box("Noch nicht angemeldet", h.nichtAngemeldet, (z) => `ab ${datum(z.eintritt)}`),
    box("Kommende Dienstantritte", h.kommend, (z) => datum(z.eintritt)),
    box("Probezeit endet", h.probezeit, (z) => datum(z.bis)),
    stand.recht.sieht_personendaten ? box("Befristung endet", h.befristung, (z) => datum(z.bis)) : "",
  ].join("");
  return `<section class="start-teil" aria-labelledby="t-achtung">
    <h2 id="t-achtung">Was ansteht <small>nächste 30 Tage</small></h2>
    ${zuTun.length ? `<div class="zu-tun-raster">${zuTun.join("")}</div>` : ""}
    ${kaesten ? `<div class="achtung-raster">${kaesten}</div>`
      : '<p class="karte start-ruhig">Nichts Dringendes in den nächsten 30 Tagen.</p>'}
  </section>`;
}
