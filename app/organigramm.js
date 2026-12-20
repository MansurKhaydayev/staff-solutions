// Seite „Organigramm“: Wer leitet gerade was?
// Die Datenbank (public.organigramm, Migration 047) liefert nur Leitungen, und nur die, die die Rolle sehen darf:
//   Büro alle, Studio- und Regionalleitung ihre Studios mit Region und Büro, Mitarbeiter nur ihre eigenen Vorgesetzten.
// Die Ebene (Geschäftsführung, Abteilung im Büro, Region, Studio) steht je Funktion in den Einstellungen.
// Ist Migration 047 noch nicht eingespielt, rechnet die App wie bisher aus der Mitarbeiterliste.
// Der reine Teil (organigrammAufbauen, leitungsEbene, wechsel, passt) wird mit Node getestet.
import { $, text, datum, avatarFarbe, tageZwischen } from "./hilfen.js";
import { normalisieren } from "./suche.js";
import * as api from "./api.js";

// So weit zurück gilt eine Leitung als „neu“, so weit voraus zeigen wir kommende Wechsel
export const TAGE_NEU = 30;
export const TAGE_VORAUS = 60;
export const EBENEN = ["geschaeftsfuehrung", "abteilung", "region", "standort"];

const klein = (s) => normalisieren(s);

// Ebene einer Funktion. Ist sie eingestellt (Spalte organigramm), gilt sie.
// Sonst Vorschlag aus dem Namen (wie die Vorbelegung in Migration 047).
export function leitungsEbene(funktion, rechte = []) {
  if (!funktion) return null;
  if ("organigramm" in funktion) return funktion.organigramm || null;
  const name = klein(funktion.name);
  const bez = (rolle) => klein(rechte.find((r) => r.rolle === rolle)?.bezeichnung || "");
  if (/geschaftsfuhr|geschaeftsfuehr/.test(name)) return "geschaeftsfuehrung";
  if ((bez("bereichsleitung") && name === bez("bereichsleitung")) || (/region|bereich|gebiet/.test(name) && /leit/.test(name))) return "region";
  if (funktion.bereich === "zentrale") return /leit/.test(name) ? "abteilung" : null;
  if ((bez("standortleitung") && name === bez("standortleitung")) || funktion.leiterzulage_moeglich || /leit/.test(name)) return "standort";
  return null;
}

// Hinweis an einer Person: beginnt bald, neu, oder geht bald
export function wechsel(z, heute) {
  const bis = z.austritt ? tageZwischen(heute, z.austritt) : null;
  if (bis !== null && bis <= TAGE_VORAUS) return { art: "geht", text: bis === 0 ? "Letzter Tag heute" : `Letzter Tag ${datum(z.austritt)}` };
  const seit = tageZwischen(z.eintritt, heute);
  if (seit < 0) return { art: "kommt", text: `Beginnt am ${datum(z.eintritt)}` };
  if (seit <= TAGE_NEU) return { art: "neu", text: `Neu seit ${datum(z.eintritt)}` };
  return null;
}

// Ersatz, solange Migration 047 fehlt: Zeilen der Mitarbeiterliste in die Form von public.organigramm bringen
export function ausVerzeichnis(liste, funktionen, rechte, heute) {
  const fkt = new Map(funktionen.map((f) => [f.id, f]));
  return (liste || []).filter((z) =>
    !["nicht_angetreten", "nicht_angetreten_gemeldet", "storno_ausstaendig", "abgemeldet"].includes(z.status)
    && (!z.austritt || z.austritt >= heute) && tageZwischen(heute, z.eintritt) <= TAGE_VORAUS)
    .map((z) => ({ ...z, ebene: leitungsEbene(fkt.get(z.funktion_id), rechte), betreut: null, akte: true }))
    .filter((z) => z.ebene);
}

const REIHENFOLGE = { geht: 0, kommt: 1, neu: 2 };

// Baut die Ansicht aus den Zeilen von public.organigramm.
// nurStandorte: Set der Standorte, die gezeigt werden (Leitung: zugeordnete); null = alle.
export function organigrammAufbauen({ zeilen = [], funktionen = [], standorte = [], gesellschaften = new Map(), heute, nurStandorte = null }) {
  const fkt = new Map(funktionen.map((f) => [f.id, f]));
  const ort = new Map(standorte.map((s) => [s.id, s]));
  const person = (z) => ({
    id: z.dienstverhaeltnis_id, vorname: z.vorname || "", nachname: z.nachname || "",
    funktion: fkt.get(z.funktion_id)?.name || "", standort_id: z.standort_id, ebene: z.ebene, akte: z.akte !== false,
    telefon: z.telefon || null, email: z.email || null, seit: z.eintritt, wechsel: wechsel(z, heute),
  });
  const sortName = (a, b) => `${a.nachname} ${a.vorname}`.localeCompare(`${b.nachname} ${b.vorname}`, "de");
  const sortLeitung = (a, b) => (a.wechsel?.art === "kommt") - (b.wechsel?.art === "kommt") || sortName(a, b);
  const zentrale = (id) => ort.get(id)?.art === "zentrale";

  // Spitze und Büro: Geschäftsführung, dann Abteilungen (auch eine Standort-Leitung mit Arbeitsort Büro)
  const spitze = zeilen.filter((z) => z.ebene === "geschaeftsfuehrung").map(person).sort(sortLeitung);
  const abteilungen = zeilen.filter((z) => z.ebene === "abteilung" || (z.ebene === "standort" && zentrale(z.standort_id)))
    .map(person).sort((a, b) => a.funktion.localeCompare(b.funktion, "de") || sortLeitung(a, b));

  // Regionen: je GmbH die Studios, dazu die Regionalleitungen, die mindestens ein Studio der GmbH betreuen
  const gruppen = new Map();
  for (const s of standorte) {
    if (s.art === "zentrale" || (nurStandorte && !nurStandorte.has(s.id))) continue;
    const g = s.gesellschaft_id || "ohne";
    if (!gruppen.has(g)) gruppen.set(g, { schluessel: g, name: gesellschaften.get(s.gesellschaft_id)?.name || "", region: [], standorte: new Map() });
    gruppen.get(g).standorte.set(s.id, { ...s, leitung: [] });
  }
  for (const z of zeilen) {
    if (z.ebene === "standort" && !zentrale(z.standort_id)) {
      for (const g of gruppen.values()) g.standorte.get(z.standort_id)?.leitung.push(person(z));
    }
    if (z.ebene === "region") {
      const betreut = new Set(z.betreut?.length ? z.betreut
        : standorte.filter((s) => s.gesellschaft_id === ort.get(z.standort_id)?.gesellschaft_id).map((s) => s.id));
      for (const g of gruppen.values()) if ([...g.standorte.keys()].some((id) => betreut.has(id))) g.region.push(person(z));
    }
  }
  const liste = [...gruppen.values()].map((g) => ({
    ...g,
    region: g.region.sort(sortLeitung),
    standorte: [...g.standorte.values()].map((s) => ({ ...s, leitung: s.leitung.sort(sortLeitung) }))
      .sort((a, b) => (a.name || "").localeCompare(b.name || "", "de")),
  })).sort((a, b) => a.name.localeCompare(b.name, "de"));

  // Alle Wechsel (jede Person einmal)
  const gesehen = new Set();
  const wechselListe = [
    ...spitze.map((p) => ({ ...p, wo: "" })), ...abteilungen.map((p) => ({ ...p, wo: "" })),
    ...liste.flatMap((g) => [...g.region.map((p) => ({ ...p, wo: g.name })),
      ...g.standorte.flatMap((s) => s.leitung.map((p) => ({ ...p, wo: s.name })))]),
  ].filter((p) => p.wechsel && !gesehen.has(p.id) && gesehen.add(p.id))
    .sort((a, b) => REIHENFOLGE[a.wechsel.art] - REIHENFOLGE[b.wechsel.art] || sortName(a, b));

  const studios = liste.flatMap((g) => g.standorte);
  const ohne = studios.filter((s) => !s.leitung.some((p) => p.wechsel?.art !== "kommt"));
  return { spitze, abteilungen, gruppen: liste, wechsel: wechselListe, anzahlStandorte: studios.length, ohneLeitung: ohne.length };
}

// Für Mitarbeiter: meine Vorgesetzten in einer kurzen Liste, von nah nach fern
export function meineAnsprechpartner(zeilen, funktionen, heute) {
  const fkt = new Map(funktionen.map((f) => [f.id, f]));
  const rang = { standort: 0, abteilung: 1, region: 2, geschaeftsfuehrung: 3 };
  return zeilen.map((z) => ({
    id: z.dienstverhaeltnis_id, vorname: z.vorname || "", nachname: z.nachname || "", funktion: fkt.get(z.funktion_id)?.name || "",
    ebene: z.ebene, standort_id: z.standort_id, akte: z.akte === true, telefon: z.telefon || null, email: z.email || null,
    wechsel: wechsel(z, heute),
  })).sort((a, b) => rang[a.ebene] - rang[b.ebene] || (a.wechsel?.art === "kommt") - (b.wechsel?.art === "kommt")
    || `${a.nachname} ${a.vorname}`.localeCompare(`${b.nachname} ${b.vorname}`, "de"));
}

// Trifft die Suche (Name, Funktion, Standort oder GmbH)?
export function passt(eingabe, ...felder) {
  const woerter = klein(eingabe).split(/\s+/).filter(Boolean);
  const heu = klein(felder.join(" "));
  return woerter.every((w) => heu.includes(w));
}

// ------------------------------------------------------------------ Laden

const heuteIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);

async function zeilenLaden(stand, verzeichnisLaden) {
  try {
    return await api.funktion("organigramm");
  } catch (fehler) {
    // Migration 047 fehlt noch (Funktion unbekannt): wie bisher aus der Mitarbeiterliste
    if (fehler.status !== 404) throw fehler;
    if (stand.recht?.reichweite === "eigene") return [];
    await verzeichnisLaden();
    return ausVerzeichnis(stand.liste, stand.funktionen, stand.rechte, heuteIso());
  }
}

// ------------------------------------------------------------------ Anzeige

let eingerichtet = false;
let zuletzt = null;

export async function organigrammZeigen(stand, verzeichnisLaden) {
  if (!eingerichtet) {
    $("#organigramm-suche").addEventListener("input", () => zuletzt && zeichnen(stand, zuletzt));
    eingerichtet = true;
  }
  const b = stand.begriffe?.standort || { einzahl: "Studio", mehrzahl: "Studios" };
  const eigene = stand.recht?.reichweite === "eigene";
  $("#organigramm-einleitung").textContent = eigene
    ? "Deine Vorgesetzten auf einen Blick."
    : stand.recht?.reichweite === "alle"
      ? "Wer leitet gerade was? Wechsel siehst du hier, sobald sie erfasst sind."
      : `Deine ${b.mehrzahl} mit ihren Leitungen, dazu Region und ${stand.begriffe?.zentrale?.einzahl || "Büro"}.`;
  $("#organigramm-filter").hidden = eigene;
  $("#organigramm-suche").placeholder = `Name, ${b.einzahl} oder Region`;
  $("#organigramm-anzahl").textContent = "";
  $("#organigramm-inhalt").innerHTML = '<p class="leer-zustand">Wird geladen …</p>';
  let zeilen;
  try {
    zeilen = await zeilenLaden(stand, verzeichnisLaden);
  } catch (fehler) {
    zuletzt = null;
    $("#organigramm-inhalt").innerHTML = `<p class="fehler">Das Organigramm konnte nicht geladen werden: ${text(fehler.message)}</p>`;
    return;
  }
  const heute = heuteIso();
  if (eigene) {
    zuletzt = null;
    zeichnenEigene(stand, meineAnsprechpartner(zeilen, stand.funktionen, heute));
    return;
  }
  zuletzt = organigrammAufbauen({ zeilen, funktionen: stand.funktionen, standorte: stand.standorte,
    gesellschaften: stand.gesellschaften, heute,
    nurStandorte: stand.recht?.reichweite === "zugeordnet" ? new Set(stand.meineStandorte || []) : null });
  zeichnen(stand, zuletzt);
}

const rolle = (stand, r, ersatz) => stand.rechte?.find((x) => x.rolle === r)?.bezeichnung || ersatz;

// Anzeigewort je Ebene (aus Rollen und Begriffen der Firma)
export function ebenenText(stand) {
  const b = stand.begriffe?.standort || { einzahl: "Studio" };
  return {
    geschaeftsfuehrung: rolle(stand, "geschaeftsfuehrung", "Geschäftsführung"),
    abteilung: `Leitung im ${stand.begriffe?.zentrale?.einzahl || "Büro"}`,
    region: rolle(stand, "bereichsleitung", "Regionalleitung"),
    standort: rolle(stand, "standortleitung", `${b.einzahl}leitung`),
  };
}

// ebene: Bezeichnung über der Liste; heißt die Funktion gleich, steht sie nicht noch einmal da
function personHtml(p, { mitOrt = false, ebene = "" } = {}) {
  const name = `${p.vorname} ${p.nachname}`.trim();
  const initialen = `${p.vorname[0] || ""}${p.nachname[0] || ""}`.toUpperCase();
  const kontakt = [
    p.telefon ? `<a href="tel:${text(p.telefon.replace(/[^\d+]/g, ""))}">${text(p.telefon)}</a>` : "",
    p.email ? `<a href="mailto:${text(p.email)}" title="${text(p.email)}">${text(p.email)}</a>` : "",
  ].filter(Boolean).join("");
  const unter = mitOrt ? [p.funktion, p.wo].filter(Boolean).join(" · ") : klein(p.funktion) !== klein(ebene) ? p.funktion : "";
  return `<li class="org-person${p.wechsel ? ` org-${p.wechsel.art}` : ""}">
    <span class="avatar ${avatarFarbe(name)}" data-i="${text(initialen)}" aria-hidden="true"></span>
    <span class="org-person-text">
      ${p.akte ? `<a class="name" href="#akte/${text(p.id)}/uebersicht">${text(name)}</a>` : `<span class="name">${text(name)}</span>`}
      ${unter ? `<span class="zeile-unter">${text(unter)}</span>` : ""}
      ${p.wechsel ? `<span class="merkmal org-merkmal-${p.wechsel.art}">${text(p.wechsel.text)}</span>` : ""}
      ${kontakt && !mitOrt ? `<span class="org-kontakt">${kontakt}</span>` : ""}
    </span>
  </li>`;
}

// Mitarbeiter: eine Karte je Vorgesetztem, mit der Rolle als Überschrift
function zeichnenEigene(stand, personen) {
  const e = ebenenText(stand);
  const ort = new Map(stand.standorte.map((s) => [s.id, s.name]));
  const b = stand.begriffe?.standort || { einzahl: "Studio" };
  const ueber = (p) => (p.ebene === "standort" ? `Deine ${e.standort}` : p.ebene === "region" ? `Deine ${e.region}` : e[p.ebene]);
  $("#organigramm-inhalt").innerHTML = personen.length ? `<ul class="org-meine">${personen.map((p) => `
    <li class="org-standort">
      <span class="org-ebene">${text(ueber(p))}</span>
      ${p.ebene === "standort" && ort.get(p.standort_id) ? `<h3>${text(ort.get(p.standort_id))}</h3>` : ""}
      <ul class="org-personen">${personHtml(p, { ebene: e[p.ebene] })}</ul>
    </li>`).join("")}</ul>`
    : `<p class="leer-zustand">Für dein ${text(b.einzahl)} ist noch keine Leitung eingetragen. Frag im ${text(stand.begriffe?.zentrale?.einzahl || "Büro")} nach.</p>`;
}

function zeichnen(stand, daten) {
  const b = stand.begriffe?.standort || { einzahl: "Studio", mehrzahl: "Studios" };
  const e = ebenenText(stand);
  const zentraleWort = stand.begriffe?.zentrale?.einzahl || "Büro";
  const suche = $("#organigramm-suche").value;
  const sucht = suche.trim() !== "";
  const trifft = (p) => passt(suche, p.vorname, p.nachname, p.funktion);

  const teile = [];
  if (daten.anzahlStandorte) teile.push(`${daten.anzahlStandorte} ${daten.anzahlStandorte === 1 ? b.einzahl : b.mehrzahl}`);
  if (daten.ohneLeitung) teile.push(`${daten.ohneLeitung} ohne ${e.standort}`);
  if (daten.wechsel.length) teile.push(`${daten.wechsel.length} ${daten.wechsel.length === 1 ? "aktueller Wechsel" : "aktuelle Wechsel"}`);
  $("#organigramm-anzahl").textContent = teile.join(" · ");

  const wechselHtml = !sucht && daten.wechsel.length ? `
    <section class="org-wechsel akte-block" aria-labelledby="t-org-wechsel">
      <h2 id="t-org-wechsel">Was sich gerade ändert</h2>
      <ul class="org-personen">${daten.wechsel.map((p) => personHtml(p, { mitOrt: true })).join("")}</ul>
    </section>` : "";

  // Geschäftsführung oben, darunter die Leitungen im Büro (eine Karte je Funktion)
  const spitze = daten.spitze.filter((p) => !sucht || trifft(p) || passt(suche, zentraleWort));
  const abteilungen = daten.abteilungen.filter((p) => !sucht || trifft(p) || passt(suche, zentraleWort));
  const nachFunktion = new Map();
  for (const p of abteilungen) {
    if (!nachFunktion.has(p.funktion)) nachFunktion.set(p.funktion, []);
    nachFunktion.get(p.funktion).push(p);
  }
  const bueroHtml = spitze.length || abteilungen.length ? `
    <section class="org-gruppe org-buero" aria-label="${text(e.geschaeftsfuehrung)} und ${text(zentraleWort)}">
      <header class="org-kopf">
        <h2>${text(e.geschaeftsfuehrung)}</h2>
        <div class="org-region">${spitze.length
          ? `<ul class="org-personen">${spitze.map((p) => personHtml(p, { ebene: e.geschaeftsfuehrung })).join("")}</ul>`
          : `<p class="org-leer">Nicht eingetragen</p>`}</div>
      </header>
      ${nachFunktion.size ? `<ul class="org-standorte">${[...nachFunktion].map(([funktion, personen]) => `
        <li class="org-standort org-abteilung">
          <span class="org-ebene">${text(zentraleWort)}</span>
          <h3>${text(funktion)}</h3>
          <ul class="org-personen">${personen.map((p) => personHtml(p, { ebene: funktion })).join("")}</ul>
        </li>`).join("")}</ul>` : ""}
    </section>` : "";

  const gruppenHtml = daten.gruppen.map((g) => {
    const gruppeTrifft = !sucht || passt(suche, g.name);
    const region = g.region.filter((p) => gruppeTrifft || trifft(p));
    const orte = g.standorte.filter((s) => gruppeTrifft || passt(suche, s.name, s.vertragsbezeichnung) || s.leitung.some(trifft));
    if (!region.length && !orte.length) return "";
    const titel = g.name || "Ohne Zuordnung";
    return `
    <section class="org-gruppe" aria-label="${text(titel)}">
      <header class="org-kopf">
        <h2>${text(titel)}</h2>
        <div class="org-region">
          <span class="org-ebene">${text(e.region)}</span>
          ${region.length ? `<ul class="org-personen">${region.map((p) => personHtml(p, { ebene: e.region })).join("")}</ul>`
            : `<p class="org-leer">Nicht eingetragen</p>`}
        </div>
      </header>
      <ul class="org-standorte">${orte.map((s) => {
        const aktuell = s.leitung.some((p) => p.wechsel?.art !== "kommt");
        return `<li class="org-standort${aktuell ? "" : " org-ohne"}">
          <h3>${text(s.name || s.vertragsbezeichnung)}</h3>
          <span class="org-ebene">${text(e.standort)}</span>
          ${s.leitung.length ? `<ul class="org-personen">${s.leitung.map((p) => personHtml(p, { ebene: e.standort })).join("")}</ul>` : ""}
          ${aktuell ? "" : `<p class="org-leer">Keine ${text(e.standort)} eingetragen</p>`}
        </li>`;
      }).join("")}</ul>
    </section>`;
  }).join("");

  const inhalt = (bueroHtml + gruppenHtml).trim();
  $("#organigramm-inhalt").innerHTML = wechselHtml + (inhalt
    || `<p class="leer-zustand">${sucht ? "Keine Treffer für diese Suche." : `Noch keine ${text(b.mehrzahl)} oder Leitungen erfasst.`}</p>`);
}
