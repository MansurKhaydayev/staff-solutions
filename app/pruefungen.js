import { fruehesterDienstantritt, fristMeldung, heuteWien } from "./frist.js";

// Prüfregeln für den Dienstzettel. Dieselben Regeln prüft auch die Datenbank;
// hier stehen sie, damit Fehler schon beim Tippen auffallen.

// ------------------------------------------------------------------ Texte säubern, druckbare Zeichen, Längen

const UNSICHTBAR = /[\u00AD\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/g;

// Unsichtbare Zeichen (kommen beim Kopieren mit) weg, jeder Leerraum wird ein Leerzeichen, Akzente zusammengesetzt
export const saeubern = (wert) => String(wert ?? "").normalize("NFC").replace(UNSICHTBAR, "").replace(/\s+/g, " ").trim();

// Zeichen, die das PDF der Mappe drucken kann: Latein mit allen Akzenten, Griechisch, Kyrillisch, Satzzeichen.
// WICHTIG: Dieselben Bereiche und Längen stehen in der Datenbank (Migration 054, app.druckbar und app.laenge_und_schrift).
export const ZEICHEN = String.raw`\u0020-\u007E\u00A0-\u00AC\u00AE-\u024F\u0259\u02BB\u02BC\u0300-\u034E\u0370-\u0377\u037A-\u037F\u0384-\u038A\u038C\u038E-\u03A1\u03A3-\u04FF\u1E00-\u1EFB\u2000-\u200A\u2010-\u2027\u202F-\u205F\u20AC\u2122`;
const NICHT_DRUCKBAR = new RegExp(`[^${ZEICHEN}]`);
export const druckbar = (wert) => !NICHT_DRUCKBAR.test(String(wert ?? ""));

export const LAENGEN = { vorname: 100, nachname: 100, strasse: 120, ort: 80, telefon: 30, email: 254, staatsangehoerigkeit: 60, bic: 11 };

export function svNummerGueltig(nr) {
  const s = String(nr).replace(/\s+/g, "");
  if (!/^\d{10}$/.test(s)) return false;
  const gewichte = [3, 7, 9, 0, 5, 8, 4, 2, 1, 6];
  const summe = [...s].reduce((acc, z, i) => acc + Number(z) * gewichte[i], 0);
  return summe % 11 === Number(s[3]);
}

export function ibanGueltig(iban) {
  const s = String(iban).replace(/\s+/g, "").toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(s)) return false;
  const ziffern = (s.slice(4) + s.slice(0, 4)).replace(/[A-Z]/g, (c) => String(c.charCodeAt(0) - 55));
  let rest = 0;
  for (const z of ziffern) rest = (rest * 10 + Number(z)) % 97;
  return rest === 1;
}

export function alterAm(geburtIso, stichtagIso) {
  const [gj, gm, gt] = geburtIso.split("-").map(Number);
  const [sj, sm, st] = stichtagIso.split("-").map(Number);
  return sj - gj - (sm < gm || (sm === gm && st < gt) ? 1 : 0);
}

// Der heutige Tag in Wien, auch wenn das Gerät auf eine andere Zeitzone eingestellt ist
export const heuteIso = () => heuteWien();

export function tageVersetzt(iso, tage) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + tage);
  return d.toISOString().slice(0, 10);
}

const zahl = (n) => Number(n).toLocaleString("de-DE", { maximumFractionDigits: 1 });
const geld = (n) => Number(n).toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// Arbeitszeit und Entgelt: gilt für Dienstzettel und Stundenanpassung gleich.
// w = { beschaeftigungsart, wochenstunden, arbeitstage, netto } (Texte aus dem Formular)
export function arbeitszeitPruefen(w, regeln) {
  const f = {};
  // Arbeitszeit
  const stunden = w.wochenstunden === "" ? null : Number(w.wochenstunden);
  const tage = w.arbeitstage === "" ? null : Number(w.arbeitstage);
  if (tage !== null && (!Number.isInteger(tage) || tage < 1 || tage > 6)) {
    f.arbeitstage = "1 bis 6 Arbeitstage pro Woche.";
  }
  if (stunden !== null && stunden <= 0) f.wochenstunden = "Stunden müssen größer als 0 sein.";
  if (stunden && tage && !f.arbeitstage && stunden / tage > regeln.max_stunden_tag) {
    f.wochenstunden = `${zahl(stunden)} Stunden an ${tage} ${tage === 1 ? "Tag" : "Tagen"} sind ` +
      `${zahl(stunden / tage)} Stunden pro Tag. Höchstens ${zahl(regeln.max_stunden_tag)} sind möglich.`;
  }
  if (stunden && !f.wochenstunden) {
    if (w.beschaeftigungsart === "vollzeit" && stunden !== Number(regeln.vollzeit_stunden)) {
      f.wochenstunden = `Vollzeit sind ${zahl(regeln.vollzeit_stunden)} Stunden. Bei weniger bitte Teilzeit wählen.`;
    }
    if (["teilzeit", "geringfuegig"].includes(w.beschaeftigungsart) && stunden >= Number(regeln.vollzeit_stunden)) {
      f.wochenstunden = `Mit ${zahl(stunden)} Stunden ist das Vollzeit.`;
    }
  }

  // Entgelt
  const netto = w.netto === "" ? null : Number(w.netto);
  if (netto !== null && netto <= 0) f.netto = "Muss größer als 0 sein.";
  if (netto && w.beschaeftigungsart === "geringfuegig" && regeln.geringfuegig_grenze &&
      netto > Number(regeln.geringfuegig_grenze)) {
    f.netto = `Geringfügig geht nur bis € ${geld(regeln.geringfuegig_grenze)} pro Monat.`;
  }
  return f;
}

const GEBURT_ZUKUNFT = "Das Geburtsdatum liegt in der Zukunft. Bitte das Jahr prüfen.";

// Liefert { feldname: "Meldung" } für alle Probleme.
// w = Formularwerte, regeln = Einstellungen der Firma, auswahl = gewählte Funktion/Standort
// jetzt = Zeitpunkt der Prüfung (für Tests einstellbar); gerechnet wird in Wiener Zeit
export function dienstzettelPruefen(w, regeln, auswahl, jetzt = new Date(), begriffe = {}) {
  const f = {};
  const pflicht = (name, wert, meldung) => {
    if (wert === null || wert === undefined || saeubern(wert) === "") f[name] = meldung;
  };

  pflicht("funktion", w.funktion, "Bitte eine Funktion wählen.");
  pflicht("standort", w.standort, "Bitte einen Arbeitsort wählen.");
  pflicht("eintritt", w.eintritt, "Dienstantritt fehlt.");
  pflicht("beschaeftigungsart", w.beschaeftigungsart, "Bitte eine Beschäftigungsart wählen.");
  pflicht("wochenstunden", w.wochenstunden, "Stunden pro Woche fehlen.");
  pflicht("arbeitstage", w.arbeitstage, "Arbeitstage pro Woche fehlen.");
  pflicht("anrede", w.anrede, "Anrede fehlt.");
  pflicht("vorname", w.vorname, "Vorname fehlt.");
  pflicht("nachname", w.nachname, "Nachname fehlt.");
  pflicht("geburtsdatum", w.geburtsdatum, "Geburtsdatum fehlt.");
  pflicht("strasse", w.strasse, "Straße fehlt.");
  pflicht("plz", w.plz, "PLZ fehlt.");
  pflicht("ort", w.ort, "Ort fehlt.");
  pflicht("telefon", w.telefon, "Telefonnummer fehlt.");
  pflicht("email", w.email, "E-Mail fehlt.");
  pflicht("staatsangehoerigkeit", w.staatsangehoerigkeit, "Staatsangehörigkeit fehlt.");
  pflicht("netto", w.netto, "Netto pro Monat fehlt.");
  pflicht("iban", w.iban, "IBAN fehlt.");
  if (!w.svNachreichen) {
    pflicht("sv_nummer", w.svNummer, "Versicherungsnummer fehlt. Gibt es noch keine, unten ankreuzen.");
  }

  // Funktion und Arbeitsort
  const { funktion, standort } = auswahl;
  if (funktion && standort) {
    const zentrale = begriffe.zentrale?.einzahl || "Büro";
    const ort = begriffe.standort?.einzahl || "Studio";
    if (funktion.bereich === "zentrale" && standort.art !== "zentrale") {
      f.standort = `${funktion.name} arbeitet im ${zentrale}. Bitte das ${zentrale} wählen.`;
    } else if (funktion.bereich === "standort" && standort.art === "zentrale") {
      f.standort = `${funktion.name} arbeitet in einem ${ort}, nicht im ${zentrale}.`;
    }
  }

  Object.assign(f, arbeitszeitPruefen(w, regeln));

  // Daten
  const heute = heuteWien(jetzt);
  if (w.eintritt) {
    const frueh = fruehesterDienstantritt(jetzt, regeln);
    if (w.eintritt < heute) f.eintritt = "Der Dienstantritt kann nicht in der Vergangenheit liegen.";
    else if (w.eintritt > tageVersetzt(heute, 365)) f.eintritt = "Liegt mehr als 1 Jahr in der Zukunft.";
    else if (w.eintritt < frueh && !w.dringend) f.eintritt = fristMeldung(frueh);
  }
  if (w.dringend && !saeubern(w.dringendGrund)) {
    f.dringend_grund = "Bitte den Grund für die dringende Anmeldung angeben.";
  }
  if (w.geburtsdatum && w.geburtsdatum > heute) f.geburtsdatum = GEBURT_ZUKUNFT;
  else if (w.geburtsdatum && w.eintritt) {
    const alter = alterAm(w.geburtsdatum, w.eintritt);
    if (alter < 15) f.geburtsdatum = `Zum Dienstantritt erst ${alter} Jahre alt.`;
    else if (alter > 80) f.geburtsdatum = "Bitte prüfen, das Alter wäre über 80.";
  }

  // Name, Kontakt und Adresse (leere Felder sind oben schon gemeldet)
  for (const feld of ["plz", ...Object.keys(LAENGEN)]) {
    const m = saeubern(w[feld]) ? stammdatenFeldPruefen(feld, w[feld]) : null;
    if (m) f[feld] = m;
  }

  if (w.leiterzulage !== "" && w.leiterzulage !== null && Number(w.leiterzulage) <= 0) {
    f.leiterzulage = "Größer als 0 oder leer lassen.";
  }

  // Lohnverrechnung
  if (!w.svNachreichen && w.svNummer) {
    const m = stammdatenFeldPruefen("sv_nummer", w.svNummer);
    if (m) f.sv_nummer = m;
  }
  if (w.iban) {
    const m = stammdatenFeldPruefen("iban", w.iban);
    if (m) f.iban = m;
  }

  return f;
}

const datumText = (iso) => iso.split("-").reverse().join(".");

// Stundenanpassung: gleiche Regeln wie beim Dienstzettel, dazu die Datumsgrenzen.
// w = { gueltig_ab, beschaeftigungsart, wochenstunden, arbeitstage, netto }
// kontext = { eintritt, letzterStand, austritt } als ISO-Datum (austritt darf null sein)
export function stundenanpassungPruefen(w, regeln, { eintritt, letzterStand, austritt }) {
  const f = arbeitszeitPruefen(w, regeln);
  const g = w.gueltig_ab;
  if (!g) f.gueltig_ab = "Bitte angeben, ab wann die Anpassung gilt.";
  else if (g < eintritt) f.gueltig_ab = `Kann nicht vor dem Dienstantritt (${datumText(eintritt)}) gelten.`;
  else if (g > tageVersetzt(heuteIso(), 365)) f.gueltig_ab = "Liegt mehr als 1 Jahr in der Zukunft.";
  else if (austritt && g > austritt) f.gueltig_ab = `Liegt nach dem Austritt (${datumText(austritt)}).`;
  else if (letzterStand && g === letzterStand) f.gueltig_ab = `Für den ${datumText(g)} gibt es schon einen Stand.`;
  else if (letzterStand && g < letzterStand) {
    f.gueltig_ab = `Es gibt schon einen späteren Stand (ab ${datumText(letzterStand)}). Bitte zuerst diesen stornieren.`;
  }
  return f;
}

// Gleiche Schreibweise wie in der Datenbank (für den Vergleich alt/neu und zum Senden)
export function normalisiert(feld, wert) {
  const w = saeubern(wert);
  if (feld === "iban" || feld === "bic") return w.replace(/\s+/g, "").toUpperCase();
  if (feld === "sv_nummer") return w.replace(/\s+/g, "");
  if (feld === "email") return w.toLowerCase();
  return w;
}

// Ein einzelnes Stammdaten-Feld prüfen (Dienstzettel und „Änderung eintragen“). Meldung oder null.
export function stammdatenFeldPruefen(feld, wert) {
  const v = normalisiert(feld, wert);
  if (v === "") return feld === "bic" ? null : "Darf nicht leer sein.";
  if (feld in LAENGEN && !druckbar(v)) {
    return feld === "email" ? "Bitte eine gültige E-Mail-Adresse." : "Bitte in lateinischen Buchstaben schreiben, wie im Reisepass.";
  }
  if (v.length > LAENGEN[feld]) return `Höchstens ${LAENGEN[feld]} Zeichen.`;
  if (feld === "plz" && !/^\d{4,5}$/.test(v)) return "4 oder 5 Ziffern.";
  if (feld === "telefon" && !/^\+?[0-9 /()-]{6,}$/.test(v)) return "Nur Ziffern, Leerzeichen und +.";
  if (feld === "email" && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)) return "Bitte eine gültige E-Mail-Adresse.";
  if (feld === "geburtsdatum" && v > heuteWien()) return GEBURT_ZUKUNFT;
  if (feld === "sv_nummer" && !svNummerGueltig(v)) return "Ungültig: Die Prüfziffer stimmt nicht. Bitte jede Ziffer vergleichen.";
  if (feld === "iban" && !ibanGueltig(v)) return "Ungültig: Bitte jede Stelle vergleichen.";
  return null;
}
