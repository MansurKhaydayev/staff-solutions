// Ablauf der Edge Function „demo“ (ohne Deno, damit er mit Node getestet werden kann).
// Alle Zugriffe nach außen (Auth, Datenbank, Speicher) kommen über „abh“ herein.

export class Meldung extends Error {}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Rechenaufgabe gegen Massen-Anmeldungen (ohne Drittanbieter): Der Browser sucht eine Zahl „nonce“,
// sodass SHA-256 von „E-Mail|Zeitpunkt|nonce“ mit SCHWIERIGKEIT Null-Bits beginnt. Am PC dauert das
// rund eine Sekunde, für tausende Anträge wird es teuer. Gleich in app/willkommen.js.
export const SCHWIERIGKEIT = 16;
const GUELTIG_MS = 10 * 60 * 1000;

export function nullBits(hex) {
  let n = 0;
  for (const z of hex) {
    const w = parseInt(z, 16);
    if (w === 0) { n += 4; continue; }
    return n + Math.clz32(w) - 28;
  }
  return n;
}

export async function aufgabePruefen(email, aufgabe, sha256, jetzt = Date.now()) {
  const zeit = Number(aufgabe?.zeit);
  const nonce = String(aufgabe?.nonce ?? "");
  if (!Number.isFinite(zeit) || Math.abs(jetzt - zeit) > GUELTIG_MS || !/^\d{1,12}$/.test(nonce)) return false;
  const hash = await sha256(new TextEncoder().encode(`${email}|${zeit}|${nonce}`));
  return nullBits(hash) >= SCHWIERIGKEIT;
}

// Prüft die Angaben aus dem Formular der Startseite. Gibt einen Fehlertext oder null zurück.
export function eingabePruefen(d) {
  const vorname = String(d?.vorname ?? "").trim();
  const email = String(d?.email ?? "").trim().toLowerCase();
  const passwort = String(d?.passwort ?? "");
  const firma = String(d?.firma ?? "").trim();
  if (!vorname || vorname.length > 60) return "Bitte gib deinen Vornamen ein.";
  if (!EMAIL.test(email) || email.length > 200) return "Bitte gib eine gültige E-Mail-Adresse ein.";
  // Die Anmeldung begrenzt auf 72 Bytes (ä, ö, ü, ß zählen doppelt)
  if (passwort.length < 8 || new TextEncoder().encode(passwort).length > 72) return "Das Passwort braucht 8 bis 72 Zeichen.";
  if (firma.length > 80) return "Der Firmenname ist zu lang.";
  return null;
}

// PDF-Text: nur ASCII (Standardschrift ohne Umlaute), Klammern und Backslash maskiert
export function pdfText(t) {
  return String(t ?? "")
    .replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/Ä/g, "Ae").replace(/Ö/g, "Oe").replace(/Ü/g, "Ue")
    .replace(/ß/g, "ss").replace(/ı/g, "i").replace(/[–—]/g, "-")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\x20-\x7e]/g, "?").slice(0, 90)
    .replace(/[\\()]/g, (z) => `\\${z}`);
}

export const DEMO_VERMERK = "DEMO, erfunden - keine echten Personen, Unterschriften oder Unterlagen";

// Erfundenes Dokument als kleine PDF (eine Seite, Überschrift und einige Zeilen, als DEMO beschriftet).
// Ohne Angaben: die Anmeldebestätigung der Demo.
export function demoPdf(titel = "Anmeldebestaetigung (DEMO)", zeilen = [
  "Dieses Dokument ist erfunden und gehoert zur Demo-Firma.",
  "In der echten Anwendung liegt hier die Bestaetigung der Sozialversicherung.",
]) {
  const text = [titel, ...zeilen].map(pdfText);
  // Immer genau eine Seite; unten zusätzlich ein fester Vermerk, damit „DEMO, erfunden“ auf jeder Seite steht
  const inhalt = [...text.map((t, i) => `BT /F1 ${i === 0 ? 18 : 11} Tf 60 ${770 - i * 28} Td (${t}) Tj ET`),
    `BT /F1 9 Tf 60 40 Td (${pdfText(DEMO_VERMERK)}) Tj ET`].join("\n");
  const objekte = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${inhalt.length} >>\nstream\n${inhalt}\nendstream`,
  ];
  let pdf = "%PDF-1.4\n";
  const stellen = [];
  objekte.forEach((o, i) => { stellen.push(pdf.length); pdf += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = pdf.length;
  pdf += `xref\n0 ${objekte.length + 1}\n0000000000 65535 f \n`;
  for (const s of stellen) pdf += `${String(s).padStart(10, "0")} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objekte.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new TextEncoder().encode(pdf);
}

const datumText = (iso) => (/^\d{4}-\d{2}-\d{2}/.test(String(iso)) ? String(iso).slice(0, 10).split("-").reverse().join(".") : "");

// PDF für eine Zeile aus demo_akten_plan (Dienstzettel, Dienstvertrag oder Onboarding-Unterlage)
export function aktenPdf(z) {
  const fertig = z.art === "onboarding"
    ? (z.ergebnis === "abgelehnt" ? "Ergebnis: abgelehnt (freiwillige Unterlage)." : "Ergebnis: von der Mitarbeiterin / dem Mitarbeiter unterschrieben.")
    : "Unterschrieben von Mitarbeiter/in und Arbeitgeber.";
  return demoPdf(`${z.titel || "Unterlage"} (DEMO)`, [
    `Mitarbeiter/in: ${z.name || ""}`,
    `Beginn: ${datumText(z.datum)}`,
    fertig,
    "Dieses Dokument ist erfunden und gehoert zur Demo-Firma.",
    "In der echten Anwendung entsteht es in der Unterschriftsmappe.",
  ]);
}

// ------------------------------------------------------------------ Kleines PNG ohne Bibliothek

const CRC_TABELLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(bytes) {
  let c = 0xffffffff;
  for (const b of bytes) c = CRC_TABELLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
const u32 = (n) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
function block(typ, daten) {
  const kopf = [...typ].map((z) => z.charCodeAt(0));
  return [...u32(daten.length), ...kopf, ...daten, ...u32(crc32([...kopf, ...daten]))];
}
// zlib ohne Kompression (gespeicherte Blöcke): einfach und überall lesbar
function zlibRoh(daten) {
  const aus = [0x78, 0x01];
  for (let i = 0; i < daten.length || i === 0; i += 65535) {
    const teil = daten.subarray(i, i + 65535);
    const letzter = i + 65535 >= daten.length ? 1 : 0;
    aus.push(letzter, teil.length & 255, teil.length >> 8, ~teil.length & 255, (~teil.length >> 8) & 255);
    for (const x of teil) aus.push(x);
  }
  let a = 1, b = 0;
  for (const x of daten) { a = (a + x) % 65521; b = (b + a) % 65521; }
  return [...aus, ...u32(((b << 16) | a) >>> 0)];
}

// Erfundene Unterschrift (blaue Linie auf durchsichtigem Grund), je Rolle etwas anders geschwungen.
// Zwei Farben, 1 Bit je Punkt: rund 2,5 KB auch ohne Kompression.
export function demoPng(rolle = "mitarbeiter") {
  const B = 240, H = 80, ZEILE = 1 + B / 8;
  const px = new Uint8Array(H * ZEILE);
  const setzen = (x, y) => {
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const xx = Math.round(x) + dx, yy = Math.round(y) + dy;
      if (xx < 0 || yy < 0 || xx >= B || yy >= H) continue;
      px[yy * ZEILE + 1 + (xx >> 3)] |= 0x80 >> (xx & 7);
    }
  };
  const [f, phase] = rolle === "arbeitgeber" ? [7, 1.3] : [11, 0];
  for (let t = 0; t <= 1; t += 0.0005) {
    const x = 14 + t * 212;
    const huelle = Math.sin(Math.PI * t);
    setzen(x + 6 * Math.cos(t * f * 2 + phase), 42 + 24 * huelle * Math.sin(t * f * Math.PI + phase));
  }
  for (let x = 30; x < 210; x++) setzen(x, 68 + 2 * Math.sin(x / 20)); // Unterstrich
  const kopf = [...u32(B), ...u32(H), 1, 3, 0, 0, 0];   // 1 Bit, Farbtabelle
  return new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, ...block("IHDR", kopf),
    ...block("PLTE", [255, 255, 255, 20, 50, 140]), ...block("tRNS", [0, 255]),
    ...block("IDAT", zlibRoh(px)), ...block("IEND", [])]);
}

// Höchstens „anzahl“ Aufgaben gleichzeitig
async function nebenlaeufig(liste, anzahl, fn) {
  let i = 0;
  const arbeiter = Array.from({ length: Math.min(anzahl, liste.length) }, async () => {
    while (i < liste.length) await fn(liste[i++]);
  });
  await Promise.all(arbeiter);
}

// Fertige Akten für alle, die schon arbeiten (Migration 050): Dateien ablegen, dann eintragen.
// Fehlt die Migration oder klappt etwas nicht, bleibt die Demo trotzdem benutzbar (wie vorher).
export async function aktenFertigstellen(org, abh) {
  let plan;
  try {
    plan = (await abh.rpcAlsDienst("demo_akten_plan", { p_org: org })) || [];
  } catch (e) {
    abh.log?.(`Demo-Akten nicht vorbereitet: ${e.message}`);
    return 0;
  }
  const bilder = { unterschrift_mitarbeiter: demoPng("mitarbeiter"), unterschrift_arbeitgeber: demoPng("arbeitgeber") };
  const hashes = new Map();
  const dateien = [];
  await nebenlaeufig(plan, 8, async (z) => {
    const bild = bilder[z.art];
    const bytes = bild || aktenPdf(z);
    try {
      await abh.hochladen(z.pfad, bytes, bild ? "image/png" : "application/pdf");
      if (!hashes.has(bytes)) hashes.set(bytes, await abh.sha256(bytes));
      dateien.push({ pfad: z.pfad, hash: hashes.get(bytes), groesse: bytes.length });
    } catch (e) {
      abh.log?.(`Demo-Datei nicht abgelegt: ${e.message}`);
    }
  });
  if (!dateien.length) return 0;
  return await abh.rpcAlsDienst("demo_akten_eintragen", { p_org: org, p_dateien: dateien });
}

// Der Speicher löscht höchstens so viele Dateien in einer Anfrage
const DATEIEN_JE_ANFRAGE = 1000;

// Abgelaufene Demos löschen: Dateien, Daten, Zugänge. Fehler bei einer Firma halten die anderen nicht auf
// (die Datenbank setzt eine gescheiterte Firma beim nächsten Mal ans Ende der Liste).
export async function aufraeumen(abh) {
  const liste = (await abh.rpcAlsDienst("demo_abgelaufen", {})) || [];
  let geloescht = 0;
  for (const f of liste) {
    try {
      // Zuerst die Dateien; die Datenbank löscht danach Daten und Zugänge in einem Schritt.
      // Klappt etwas nicht, bleibt die Firma abgelaufen und wird beim nächsten Lauf erneut versucht.
      const dateien = f.dateien || [];
      for (let i = 0; i < dateien.length; i += DATEIEN_JE_ANFRAGE) {
        await abh.dateienLoeschen(dateien.slice(i, i + DATEIEN_JE_ANFRAGE));
      }
      await abh.rpcAlsDienst("demo_loeschen", { p_org: f.organisation_id });
      geloescht++;
    } catch (e) {
      abh.log?.(`Demo ${f.organisation_id} nicht gelöscht: ${e.message}`);
    }
  }
  return geloescht;
}

// Neue Demo anlegen. daten: Formular, ip: Adresse des Anfragenden (nur als Hash gespeichert)
export async function demoAnlegen(daten, ip, abh) {
  if (String(daten?.website ?? "") !== "") throw new Meldung("Die Demo konnte nicht angelegt werden.");
  const fehler = eingabePruefen(daten);
  if (fehler) throw new Meldung(fehler);
  if (!(await aufgabePruefen(String(daten.email).trim().toLowerCase(), daten.aufgabe, abh.sha256))) {
    throw new Meldung("Die Sicherheitsprüfung ist abgelaufen. Bitte noch einmal auf „Demo starten“ tippen.");
  }

  const email = String(daten.email).trim().toLowerCase();
  const vorname = String(daten.vorname).trim();
  const firma = String(daten.firma ?? "").trim();
  // Erst den Platz prüfen und vormerken (Höchstzahlen), dann den Zugang anlegen: Ist das Tageslimit
  // erreicht, entsteht gar kein Zugang. Unbekannte Adresse: nur die Gesamtgrenze zählt.
  await abh.rpcAlsDienst("demo_platz_reservieren", { p_ip_hash: ip ? await abh.ipHash(ip) : null });
  const nutzer = await abh.benutzerAnlegen(email, String(daten.passwort), vorname);
  if (nutzer.vorhanden) throw new Meldung("Für diese E-Mail gibt es schon einen Zugang. Bitte melde dich mit „Anmelden“ an.");

  let demo;
  try {
    const ergebnis = await abh.rpcAlsDienst("demo_firma_anlegen", {
      p_user: nutzer.id, p_firma: firma,
    });
    demo = Array.isArray(ergebnis) ? ergebnis[0] : ergebnis;
  } catch (e) {
    // Schlägt auch das fehl, löscht die Datenbank den Zugang ohne Firma nach einem Tag (demo_reste_loeschen)
    await abh.benutzerLoeschen(nutzer.id).catch((f) => abh.log?.(`Zugang ${nutzer.id} nicht gelöscht: ${f.message}`));
    throw e instanceof Meldung ? e : new Meldung(e.message);
  }

  // Anmeldebestätigungen: dieselbe kleine PDF für alle bereits angemeldeten Demo-Mitarbeiter
  const pdf = demoPdf();
  const hash = await abh.sha256(pdf);
  const abgelegt = [];
  for (const dv of demo.angemeldet || []) {
    try {
      await abh.hochladen(`${demo.organisation_id}/${dv}/anmeldung/anmeldebestaetigung-demo.pdf`, pdf, "application/pdf");
      abgelegt.push(dv);
    } catch (e) {
      abh.log?.(`Demo-PDF nicht abgelegt: ${e.message}`);
    }
  }
  if (abgelegt.length) {
    await abh.rpcAlsDienst("demo_anmeldungen_eintragen", {
      p_org: demo.organisation_id, p_dienstverhaeltnisse: abgelegt, p_dateiname: "anmeldebestaetigung-demo.pdf",
      p_hash: hash, p_groesse: pdf.length,
    });
  }
  // Wer schon arbeitet, bekommt eine fertige Akte (Dienstzettel, Onboarding). Ein Fehler hier hält die Demo nicht auf.
  try {
    await aktenFertigstellen(demo.organisation_id, abh);
  } catch (e) {
    abh.log?.(`Demo-Akten nicht eingetragen: ${e.message}`);
  }
  return { organisation_id: demo.organisation_id };
}

// Einstieg: { status, body }. schluessel: Kopfzeile x-demo-aufraeumen (nur der Zeitplan der Datenbank kennt ihn,
// die Datenbank prüft ihn gegen den Vault: demo_aufraeumen_erlaubt)
export async function bearbeiten({ daten, ip, schluessel }, abh) {
  try {
    if (daten?.aktion === "aufraeumen") {
      // Nur die Form des Werts aus dem Vault (64 Hex-Zeichen) wird überhaupt der Datenbank vorgelegt
      if (!/^[0-9a-f]{64}$/.test(String(schluessel ?? "")) || !(await abh.aufraeumenErlaubt(String(schluessel)))) {
        return { status: 403, body: { meldung: "Nicht erlaubt." } };
      }
      return { status: 200, body: { geloescht: await aufraeumen(abh) } };
    }
    const r = await demoAnlegen(daten, ip, abh);
    return { status: 200, body: { ok: true, ...r } };
  } catch (e) {
    if (e instanceof Meldung) return { status: 400, body: { meldung: e.message } };
    abh.log?.(`Demo: ${e.stack || e.message}`);
    return { status: 500, body: { meldung: "Die Demo konnte gerade nicht angelegt werden. Bitte später noch einmal versuchen." } };
  }
}
