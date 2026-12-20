// Seite „Organigramm“: Wer leitet gerade welche Region und welches Studio?
// Grundlage sind die vorhandenen Daten: Funktion und Arbeitsort jedes Dienstverhältnisses
// (mitarbeiter_verzeichnis, also nur, was die Rolle ohnehin sehen darf), Standorte und GmbHs.
// Der reine Teil (organigrammAufbauen) wird mit Node getestet.
import { $, text, datum, avatarFarbe, tageZwischen } from "./hilfen.js";
import { normalisieren } from "./suche.js";

// So weit zurück gilt eine Leitung als „neu“, so weit voraus zeigen wir kommende Wechsel
export const TAGE_NEU = 30;
export const TAGE_VORAUS = 60;

const klein = (s) => normalisieren(s);

// Welche Funktionen sind Leitungen, und auf welcher Ebene?
// Region: Funktion heißt wie die Rolle „bereichsleitung“ der Firma (z. B. Regionalleitung) oder enthält Region/Bereich/Gebiet.
// Standort: Funktion heißt wie die Rolle „standortleitung“ (z. B. Studioleitung), erlaubt eine Leiterzulage oder enthält „leit“.
export function leitungsEbene(funktion, rechte = []) {
  if (!funktion) return null;
  const name = klein(funktion.name);
  const bez = (rolle) => klein(rechte.find((r) => r.rolle === rolle)?.bezeichnung || "");
  const bereich = bez("bereichsleitung");
  const standort = bez("standortleitung");
  if ((bereich && name === bereich) || (/region|bereich|gebiet/.test(name) && /leit/.test(name))) return "region";
  if ((standort && name === standort) || funktion.leiterzulage_moeglich || /leit/.test(name)) return "standort";
  return null;
}

// Noch (oder bald) im Dienst? Ausgetretene, nicht Angetretene und Stornos zählen nicht.
const zaehlt = (z, heute) =>
  !["nicht_angetreten", "storno_ausstaendig", "abgemeldet"].includes(z.status) && (!z.austritt || z.austritt >= heute)
  && tageZwischen(heute, z.eintritt) <= TAGE_VORAUS;

// Hinweis an einer Person: beginnt bald, neu, oder geht bald
export function wechsel(z, heute) {
  const bis = z.austritt ? tageZwischen(heute, z.austritt) : null;
  if (bis !== null && bis <= TAGE_VORAUS) return { art: "geht", text: bis === 0 ? "Letzter Tag heute" : `Letzter Tag ${datum(z.austritt)}` };
  const seit = tageZwischen(z.eintritt, heute);
  if (seit < 0) return { art: "kommt", text: `Beginnt am ${datum(z.eintritt)}` };
  if (seit <= TAGE_NEU) return { art: "neu", text: `Neu seit ${datum(z.eintritt)}` };
  return null;
}

// Im Kasten „Was sich gerade ändert“: wer geht, wer kommt, wer neu ist
const REIHENFOLGE = { geht: 0, kommt: 1, neu: 2 };

// Baut die Gruppen: je GmbH die Regionalleitung(en) und die Standorte mit ihren Leitungen.
// Standorte der Zentrale kommen in eine eigene Gruppe am Ende.
export function organigrammAufbauen({ zeilen = [], funktionen = [], standorte = [], gesellschaften = new Map(), rechte = [], heute }) {
  const fkt = new Map(funktionen.map((f) => [f.id, f]));
  const ort = new Map(standorte.map((s) => [s.id, s]));
  const person = (z) => ({
    id: z.dienstverhaeltnis_id, vorname: z.vorname || "", nachname: z.nachname || "",
    funktion: fkt.get(z.funktion_id)?.name || "", standort_id: z.standort_id,
    telefon: z.telefon || null, email: z.email || null, seit: z.eintritt, wechsel: wechsel(z, heute),
  });
  const sortName = (a, b) => `${a.nachname} ${a.vorname}`.localeCompare(`${b.nachname} ${b.vorname}`, "de");
  // Wer bald kommt, steht hinter der aktuellen Leitung
  const sortLeitung = (a, b) => (a.wechsel?.art === "kommt") - (b.wechsel?.art === "kommt") || sortName(a, b);

  const gruppen = new Map();
  const gruppe = (s) => {
    const zentrale = s.art === "zentrale";
    const schluessel = zentrale ? "zentrale" : s.gesellschaft_id || "ohne";
    if (!gruppen.has(schluessel)) {
      gruppen.set(schluessel, { schluessel, zentrale, name: zentrale ? "" : gesellschaften.get(s.gesellschaft_id)?.name || "",
        region: [], standorte: new Map() });
    }
    return gruppen.get(schluessel);
  };
  for (const s of standorte) gruppe(s).standorte.set(s.id, { ...s, leitung: [] });

  for (const z of zeilen) {
    const ebene = leitungsEbene(fkt.get(z.funktion_id), rechte);
    const s = ort.get(z.standort_id);
    if (!ebene || !s || !zaehlt(z, heute)) continue;
    const g = gruppe(s);
    if (ebene === "region" && !g.zentrale) g.region.push(person(z));
    else g.standorte.get(s.id).leitung.push(person(z));
  }

  const liste = [...gruppen.values()].map((g) => ({
    ...g,
    region: g.region.sort(sortLeitung),
    standorte: [...g.standorte.values()]
      .map((s) => ({ ...s, leitung: s.leitung.sort(sortLeitung) }))
      .filter((s) => !g.zentrale || s.leitung.length)
      .sort((a, b) => (a.name || "").localeCompare(b.name || "", "de")),
  })).filter((g) => g.region.length || g.standorte.length);
  liste.sort((a, b) => a.zentrale - b.zentrale || a.name.localeCompare(b.name, "de"));

  // Alle Wechsel (neu, kommt, geht) für den Kasten oben
  const wechselListe = liste.flatMap((g) => [
    ...g.region.map((p) => ({ ...p, wo: g.name, ebene: "region" })),
    ...g.standorte.flatMap((s) => s.leitung.map((p) => ({ ...p, wo: s.name, ebene: "standort" }))),
  ]).filter((p) => p.wechsel).sort((a, b) => REIHENFOLGE[a.wechsel.art] - REIHENFOLGE[b.wechsel.art] || sortName(a, b));

  const studios = liste.filter((g) => !g.zentrale).flatMap((g) => g.standorte);
  const ohne = studios.filter((s) => !s.leitung.some((p) => p.wechsel?.art !== "kommt"));
  return { gruppen: liste, wechsel: wechselListe, anzahlStandorte: studios.length, ohneLeitung: ohne.length };
}

// Trifft die Suche (Name, Funktion, Standort oder GmbH)?
export function passt(eingabe, ...felder) {
  const woerter = klein(eingabe).split(/\s+/).filter(Boolean);
  const heu = klein(felder.join(" "));
  return woerter.every((w) => heu.includes(w));
}

// ------------------------------------------------------------------ Anzeige

let eingerichtet = false;
let zuletzt = null;

export async function organigrammZeigen(stand, laden) {
  if (!eingerichtet) {
    $("#organigramm-suche").addEventListener("input", () => zuletzt && zeichnen(stand, zuletzt));
    eingerichtet = true;
  }
  const b = stand.begriffe?.standort || { einzahl: "Studio", mehrzahl: "Studios" };
  $("#organigramm-einleitung").textContent = stand.recht?.reichweite === "alle"
    ? `Wer leitet gerade welche Region und welches ${b.einzahl}? Wechsel siehst du hier, sobald sie erfasst sind.`
    : `Die Leitungen der ${b.mehrzahl}, für die du zuständig bist.`;
  $("#organigramm-suche").placeholder = `Name, ${b.einzahl} oder Region`;
  $("#organigramm-inhalt").innerHTML = '<p class="leer-zustand">Wird geladen …</p>';
  try {
    await laden();
  } catch (fehler) {
    zuletzt = null;
    $("#organigramm-inhalt").innerHTML = `<p class="fehler">Das Organigramm konnte nicht geladen werden: ${text(fehler.message)}</p>`;
    return;
  }
  const heute = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  zuletzt = organigrammAufbauen({ zeilen: stand.liste, funktionen: stand.funktionen, standorte: stand.standorte,
    gesellschaften: stand.gesellschaften, rechte: stand.rechte, heute });
  zeichnen(stand, zuletzt);
}

const rolle = (stand, r, ersatz) => stand.rechte?.find((x) => x.rolle === r)?.bezeichnung || ersatz;

// ebene: Bezeichnung über der Liste (z. B. Studioleitung); heißt die Funktion gleich, steht sie nicht noch einmal da
function personHtml(p, mitOrt = false, ebene = "") {
  const name = `${p.vorname} ${p.nachname}`.trim();
  const initialen = `${p.vorname[0] || ""}${p.nachname[0] || ""}`.toUpperCase();
  const kontakt = [
    p.telefon ? `<a href="tel:${text(p.telefon.replace(/[^\d+]/g, ""))}">${text(p.telefon)}</a>` : "",
    p.email ? `<a href="mailto:${text(p.email)}" title="${text(p.email)}">${text(p.email)}</a>` : "",
  ].filter(Boolean).join("");
  return `<li class="org-person${p.wechsel ? ` org-${p.wechsel.art}` : ""}">
    <span class="avatar ${avatarFarbe(name)}" data-i="${text(initialen)}" aria-hidden="true"></span>
    <span class="org-person-text">
      <a class="name" href="#akte/${text(p.id)}/uebersicht">${text(name)}</a>
      ${mitOrt ? `<span class="zeile-unter">${text(`${p.funktion} · ${p.wo}`)}</span>`
        : klein(p.funktion) !== klein(ebene) ? `<span class="zeile-unter">${text(p.funktion)}</span>` : ""}
      ${p.wechsel ? `<span class="merkmal org-merkmal-${p.wechsel.art}">${text(p.wechsel.text)}</span>` : ""}
      ${kontakt && !mitOrt ? `<span class="org-kontakt">${kontakt}</span>` : ""}
    </span>
  </li>`;
}

function zeichnen(stand, daten) {
  const b = stand.begriffe?.standort || { einzahl: "Studio", mehrzahl: "Studios" };
  const zentraleWort = stand.begriffe?.zentrale?.einzahl || "Büro";
  const standortLeitung = rolle(stand, "standortleitung", `${b.einzahl}leitung`);
  const regionLeitung = rolle(stand, "bereichsleitung", "Regionalleitung");
  const suche = $("#organigramm-suche").value;
  const sucht = suche.trim() !== "";

  // Kurzer Überblick in einem Satz
  const teile = [`${daten.anzahlStandorte} ${daten.anzahlStandorte === 1 ? b.einzahl : b.mehrzahl}`];
  if (daten.ohneLeitung) teile.push(`${daten.ohneLeitung} ohne ${standortLeitung}`);
  if (daten.wechsel.length) teile.push(`${daten.wechsel.length} ${daten.wechsel.length === 1 ? "aktueller Wechsel" : "aktuelle Wechsel"}`);
  $("#organigramm-anzahl").textContent = daten.anzahlStandorte || daten.gruppen.length ? teile.join(" · ") : "";

  const wechselHtml = !sucht && daten.wechsel.length ? `
    <section class="org-wechsel akte-block" aria-labelledby="t-org-wechsel">
      <h2 id="t-org-wechsel">Was sich gerade ändert</h2>
      <ul class="org-personen">${daten.wechsel.map((p) => personHtml(p, true)).join("")}</ul>
    </section>` : "";

  const gruppenHtml = daten.gruppen.map((g) => {
    const gruppeTrifft = !sucht || passt(suche, g.name);
    const region = g.region.filter((p) => gruppeTrifft || passt(suche, p.vorname, p.nachname, p.funktion));
    const orte = g.standorte.filter((s) => gruppeTrifft || passt(suche, s.name, s.vertragsbezeichnung)
      || s.leitung.some((p) => passt(suche, p.vorname, p.nachname, p.funktion)));
    if (!region.length && !orte.length) return "";
    const titel = g.zentrale ? zentraleWort : g.name || "Ohne Zuordnung";
    return `
    <section class="org-gruppe" aria-label="${text(titel)}">
      <header class="org-kopf">
        <h2>${text(titel)}</h2>
        ${g.zentrale ? "" : `<div class="org-region">
          <span class="org-ebene">${text(regionLeitung)}</span>
          ${region.length ? `<ul class="org-personen">${region.map((p) => personHtml(p, false, regionLeitung)).join("")}</ul>`
            : `<p class="org-leer">Nicht eingetragen</p>`}
        </div>`}
      </header>
      <ul class="org-standorte">${orte.map((s) => {
        const aktuell = s.leitung.some((p) => p.wechsel?.art !== "kommt");
        return `<li class="org-standort${aktuell ? "" : " org-ohne"}">
          <h3>${text(s.name || s.vertragsbezeichnung)}</h3>
          <span class="org-ebene">${text(g.zentrale ? "Leitung" : standortLeitung)}</span>
          ${s.leitung.length ? `<ul class="org-personen">${s.leitung.map((p) => personHtml(p, false, g.zentrale ? "" : standortLeitung)).join("")}</ul>` : ""}
          ${aktuell ? "" : `<p class="org-leer">Keine ${text(standortLeitung)} eingetragen</p>`}
        </li>`;
      }).join("")}</ul>
    </section>`;
  }).join("");

  $("#organigramm-inhalt").innerHTML = wechselHtml + (gruppenHtml.trim()
    || `<p class="leer-zustand">${sucht ? "Keine Treffer für diese Suche." : `Noch keine ${text(b.mehrzahl)} oder Leitungen erfasst.`}</p>`);
}
