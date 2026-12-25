// Ablauf der Edge Function „demo“ (ohne Deno, damit er mit Node getestet werden kann).
// Alle Zugriffe nach außen (Auth, Datenbank, Speicher) kommen über „abh“ herein.

// Fehler, dessen Text der Besucher sehen darf. feld: Name des Formularfelds, unter dem er stehen soll.
export class Meldung extends Error {
  /** @param {string} text @param {{ status?: number, feld?: string | null }} [angaben] */
  constructor(text, { status = 400, feld = null } = {}) {
    super(text);
    this.status = status;
    this.feld = feld;
  }
}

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

// ------------------------------------------------------------------ E-Mail-Adresse und Domain

// Teil nach dem @, wie ihn das Internet kennt (Umlaut-Domains als xn--…), oder null, wenn die Adresse nicht stimmt.
// Zahlen-Adressen (IP) und Namen ohne Punkt gelten nicht.
export function emailDomain(email) {
  const teile = String(email ?? "").split("@");
  if (teile.length !== 2 || email.length > 200) return null;
  const [lokal, roh] = teile;
  if (lokal.length > 64 || !/^[a-z0-9!#$%&'*+/=?^_`{|}~-]+(\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*$/i.test(lokal)) return null;
  if (!roh || /[\s/:?#\\[\]%]/.test(roh)) return null;
  let domain;
  try { domain = new URL(`http://${roh}`).hostname; } catch { return null; }
  const namen = domain.split(".");
  if (domain.length > 253 || namen.length < 2) return null;
  if (!namen.every((n) => /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/.test(n))) return null;
  if (/^\d+$/.test(namen.at(-1))) return null;   // IP-Adresse
  return domain;
}

// Adresse für Supabase und den Mail-Versand: Umlaut-Domain als xn--…. Gleich wie emailNormal in app/anmeldehilfen.js,
// sonst passt die Adresse bei der Anmeldung nicht. Nur für Adressen, die emailDomain annimmt.
export const emailAscii = (email) => `${email.split("@")[0]}@${emailDomain(email)}`;

export const DNS_A = 1, DNS_MX = 15, DNS_AAAA = 28;

// DNS-Frage im Internet-Format (RFC 1035): Kopf mit „bitte auflösen“, eine Frage
export function dnsFrage(domain, typ) {
  const bytes = [0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0];
  for (const name of domain.split(".")) bytes.push(name.length, ...[...name].map((z) => z.charCodeAt(0)));
  bytes.push(0, typ >> 8, typ & 255, 0, 1);
  return Uint8Array.from(bytes);
}

// DNS-Antwort lesen: { code, eintraege: [{ typ, daten }] }. Wirft bei unvollständigen Antworten.
export function dnsAntwort(bytes) {
  const zahl = (i) => {
    if (i + 1 >= bytes.length) throw new Error("DNS-Antwort unvollständig");
    return bytes[i] * 256 + bytes[i + 1];
  };
  if (bytes.length < 12 || !(bytes[2] & 0x80)) throw new Error("Keine DNS-Antwort");
  // Ein Name endet mit 0 oder mit einem Verweis (zwei Bytes, beginnen mit den Bits 11)
  const nachName = (i) => {
    for (;;) {
      if (i >= bytes.length) throw new Error("DNS-Antwort unvollständig");
      if (bytes[i] === 0) return i + 1;
      if ((bytes[i] & 0xc0) === 0xc0) return i + 2;
      i += bytes[i] + 1;
    }
  };
  let i = 12;
  for (let n = zahl(4); n > 0; n--) i = nachName(i) + 4;
  const eintraege = [];
  for (let n = zahl(6); n > 0; n--) {
    i = nachName(i);
    const typ = zahl(i);
    const laenge = zahl(i + 8);
    const start = i + 10;
    i = start + laenge;
    if (i > bytes.length) throw new Error("DNS-Antwort unvollständig");
    eintraege.push({ typ, daten: bytes.subarray(start, i) });
  }
  return { code: bytes[3] & 15, eintraege };
}

const NICHT_GEFUNDEN = 3;
// „Null-MX“ (RFC 7505): ein einziger Eintrag, Vorrang 0, Ziel leer. Die Domain nimmt ausdrücklich keine Mails an.
const istNullMx = (mx) => mx.length === 1 && mx[0].daten.length === 3 && mx[0].daten.every((b) => b === 0);

// Kann die Domain Mails empfangen? Nein nur, wenn das sicher ist; bei jeder Störung ja.
// fragen(bytes, frist) schickt die Frage an den DNS-Dienst und liefert die Antwort-Bytes; frist bricht nach
// insgesamt 3 Sekunden ab.
export async function domainNimmtMails(domain, fragen) {
  const frist = AbortSignal.timeout(3000);
  const frage = async (typ) => dnsAntwort(await fragen(dnsFrage(domain, typ), frist));
  try {
    const mx = await frage(DNS_MX);
    if (mx.code === NICHT_GEFUNDEN) return false;
    if (mx.code !== 0) return true;
    const ziele = mx.eintraege.filter((e) => e.typ === DNS_MX);
    if (ziele.length) return !istNullMx(ziele);
    // Ohne MX gilt die Adresse der Domain selbst (RFC 5321)
    const adressen = await Promise.all([DNS_A, DNS_AAAA].map(async (typ) => {
      const a = await frage(typ);
      return a.code !== 0 || a.eintraege.some((e) => e.typ === typ);
    }));
    return adressen.some(Boolean);
  } catch {
    return true;
  }
}

// ------------------------------------------------------------------ Passwort-Regeln
// Eigene Kopie von app/passwort.js. tests/unit/passwort.test.mjs vergleicht beide: immer an beiden Stellen ändern.

export const PASSWORT_MIN = 10;
export const PASSWORT_MAX_BYTES = 72;   // so viel wertet die Anmeldung aus (ä, ö, ü, ß zählen doppelt)

// Häufige Passwörter, klein und ohne Akzente. Verglichen wird der Kern: ohne Ziffern und Zeichen am Anfang und Ende.
const HAEUFIG = new Set(("passwort password passwd passwortpasswort kennwort geheim geheimnis secret schatz schatzi hallo hello " +
  "willkommen welcome admin administrator benutzer user login anmelden anmeldung zugang test tester testtest demo gast " +
  "master letmein iloveyou ichliebedich liebe sommer winter fruhling herbst urlaub sonne sonnenschein sunshine princess " +
  "prinzessin dragon monkey football fussball baseball superman batman pokemon computer internet osterreich austria wien " +
  "graz linz salzburg firma arbeit buro chef qwertzuiop qwertyuiop qwert qwertz qwerty asdf asdfgh asdfghjkl yxcvbnm " +
  "zxcvbnm abc abcd abcdef staff staffsolutions solutions personal mitarbeiter").split(" "));
const HAEUFIG_GANZ = new Set(["1q2w3e4r5t", "1q2w3e4r5t6z", "1q2w3e4r5t6y", "q1w2e3r4t5", "q1w2e3r4t5z6", "q1w2e3r4t5y6", "1qaz2wsx3edc",
  "1qay2wsx3edc", "a1b2c3d4e5", "a1b2c3d4e5f6", "123qweasdzxc", "123qweasdyxc"]);
const FOLGEN = ["abcdefghijklmnopqrstuvwxyz", "qwertzuiopasdfghjklyxcvbnm", "qwertyuiopasdfghjklzxcvbnm", "01234567890123456789"]
  .flatMap((f) => [f, [...f].reverse().join("")]);

const schlicht = (t) => String(t ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/ß/g, "ss");
const nurBuchstaben = (t) => schlicht(t).replace(/[^\p{L}]/gu, "");
const wiederholt = (t) => t.length > 1 && (t + t).indexOf(t, 1) < t.length;   // „abcabc“, „aaaa“
const istFolge = (t) => t.length >= 3 && FOLGEN.some((f) => f.includes(t));

function leichtZuErraten(passwort, person) {
  const p = schlicht(passwort);
  if (!p) return true;
  if (HAEUFIG_GANZ.has(p) || wiederholt(p)) return true;
  // Kern: Ziffern und Zeichen an den Enden weg, dann „p4ssw0rt“ wie „passwort“ lesen
  const kern = p.replace(/^[^\p{L}]+|[^\p{L}]+$/gu, "");
  const gelesen = kern.replace(/[0134578@$!]/g, (z) => ({ 0: "o", 1: "i", 3: "e", 4: "a", 5: "s", 7: "t", 8: "b", "@": "a", $: "s", "!": "i" })[z]);
  for (const k of new Set([nurBuchstaben(kern), nurBuchstaben(gelesen)])) {
    if (HAEUFIG.has(k) || wiederholt(k) || istFolge(k)) return true;
    const eigene = [person?.vorname, String(person?.email ?? "").split("@")[0], person?.email].map(nurBuchstaben);
    if (eigene.some((e) => e.length >= 3 && e === k)) return true;
  }
  // Ein, zwei Buchstaben und sonst nur eine Zahlenreihe („a1234567890“)
  const ziffern = p.replace(/\D/g, "");
  return nurBuchstaben(p).length <= 3 && (istFolge(ziffern) || wiederholt(ziffern));
}

// Alle Regeln mit Ergebnis. „maximum“ kommt nur dazu, wenn das Passwort zu lang ist.
export function passwortRegeln(passwort, person = {}) {
  const p = String(passwort ?? "").normalize("NFC");   // so wird es auch gespeichert
  const regeln = [
    { id: "laenge", text: `Mindestens ${PASSWORT_MIN} Zeichen`, ok: [...p].length >= PASSWORT_MIN },
    { id: "zeichen", text: "Buchstaben und Ziffern", ok: /[a-z]/i.test(p) && /[0-9]/.test(p) },
    { id: "haeufig", text: "Kein häufiges Passwort, nicht dein Name oder deine E-Mail", ok: !leichtZuErraten(p, person) },
  ];
  if (new TextEncoder().encode(p).length > PASSWORT_MAX_BYTES) {
    regeln.push({ id: "maximum", text: `Höchstens ${PASSWORT_MAX_BYTES} Zeichen (Umlaute zählen doppelt)`, ok: false });
  }
  return regeln;
}

// Erster Verstoß als Satz für die Meldung unter dem Feld, sonst null
export function passwortProblem(passwort, person = {}) {
  const r = passwortRegeln(passwort, person).find((x) => !x.ok);
  if (!r) return null;
  return {
    laenge: `Das Passwort braucht mindestens ${PASSWORT_MIN} Zeichen.`,
    zeichen: "Das Passwort braucht Buchstaben und Ziffern.",
    haeufig: "Dieses Passwort ist leicht zu erraten. Nimm zum Beispiel mehrere Wörter und eine Zahl.",
    maximum: `Das Passwort ist zu lang (höchstens ${PASSWORT_MAX_BYTES} Zeichen, Umlaute zählen doppelt).`,
  }[r.id];
}

// ------------------------------------------------------------------ Formular

// Prüft die Angaben aus dem Formular der Startseite. Gibt { feld, text } oder null zurück.
export function eingabeProblem(d) {
  const vorname = String(d?.vorname ?? "").trim();
  const email = String(d?.email ?? "").trim().toLowerCase();
  const firma = String(d?.firma ?? "").trim();
  if (!vorname || vorname.length > 60) return { feld: "vorname", text: "Bitte gib deinen Vornamen ein." };
  if (!emailDomain(email)) return { feld: "email", text: "Bitte gib eine gültige E-Mail-Adresse ein." };
  const passwort = passwortProblem(d?.passwort, { email, vorname });
  if (passwort) return { feld: "passwort", text: passwort };
  if (firma.length > 80) return { feld: "firma", text: "Der Firmenname ist zu lang." };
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

// ------------------------------------------------------------------ Zugangscode

// Groß und klein, Leerzeichen und Bindestriche sind egal
export const codeNormal = (code) => String(code ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
export const CODE_MIN = 8;

// Liste aus dem Geheimnis DEMO_ZUGANGSCODE (mehrere mit Komma). Zu kurze Codes gelten nicht, sie wären leicht zu erraten.
export const codesLesen = (text) => String(text ?? "").split(",").map(codeNormal).filter((c) => c.length >= CODE_MIN);

// Kein Code hinterlegt: Es kann niemand eine Demo anlegen. Verglichen werden Prüfwerte, damit die Dauer nichts verrät.
async function codePruefen(eingabe, abh) {
  const codes = abh.zugangscodes || [];
  if (!codes.length) {
    abh.log?.("DEMO_ZUGANGSCODE fehlt oder ist zu kurz: keine Demo möglich");
    throw new Meldung("Im Moment kann keine Demo angelegt werden. Bitte melde dich bei uns.");
  }
  const wert = (c) => abh.sha256(new TextEncoder().encode(c));
  const gesucht = await wert(codeNormal(eingabe));
  if (!(await Promise.all(codes.map(wert))).includes(gesucht)) {
    throw new Meldung("Dieser Zugangscode stimmt nicht. Bitte prüfe ihn noch einmal.", { feld: "code" });
  }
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

const BESTAETIGUNG_NOETIG = { bestaetigung: true };

// Neue Demo anlegen. daten: Formular, ip: Adresse des Anfragenden (nur als Hash gespeichert)
// Mail-Versand an (abh.mailVersand): nur den unbestätigten Zugang anlegen und die Bestätigungs-Mail auslösen;
// die Firma entsteht erst nach der Bestätigung (demoStarten). Aus: sofort alles anlegen.
export async function demoAnlegen(daten, ip, abh) {
  if (String(daten?.website ?? "") !== "") throw new Meldung("Die Demo konnte nicht angelegt werden.");
  if (!codeNormal(daten?.code)) throw new Meldung("Für die Demo brauchst du einen Zugangscode von uns.", { feld: "code" });
  const problem = eingabeProblem(daten);
  if (problem) throw new Meldung(problem.text, { feld: problem.feld });
  const gesendet = String(daten.email).trim().toLowerCase();
  // Die Rechenaufgabe gehört zur Adresse, wie der Browser sie geschickt hat; ab dann gilt die umgewandelte
  if (!(await aufgabePruefen(gesendet, daten.aufgabe, abh.sha256))) {
    throw new Meldung("Die Sicherheitsprüfung ist abgelaufen. Bitte noch einmal auf „Demo-Firma anlegen“ tippen.");
  }
  // Falsche Codes werden nicht gezählt: Der Code muss zufällig sein (Handbuch 11d)
  await codePruefen(daten.code, abh);
  const email = emailAscii(gesendet);
  if (!(await domainNimmtMails(emailDomain(email), abh.dnsFragen))) {
    throw new Meldung("An diese E-Mail-Adresse kann man keine Mails schicken. Bitte prüfe den Teil nach dem @.", { feld: "email" });
  }

  const vorname = String(daten.vorname).trim();
  const firma = String(daten.firma ?? "").trim();
  const mitMail = abh.mailVersand === true;
  // Erst den Platz prüfen und vormerken (Höchstzahlen), dann den Zugang anlegen: Ist das Tageslimit
  // erreicht, entsteht gar kein Zugang. Unbekannte Adresse: nur die Gesamtgrenze zählt.
  await abh.rpcAlsDienst("demo_platz_reservieren", { p_ip_hash: ip ? await abh.ipHash(ip) : null });
  const anlegen = () => abh.benutzerAnlegen({ email, passwort: String(daten.passwort).normalize("NFC"), vorname, firma, bestaetigt: !mitMail });
  let nutzer = await anlegen();
  if (nutzer.vorhanden && await unbestaetigtLoeschen(email, abh)) nutzer = await anlegen();
  if (nutzer.vorhanden) {
    // Mit Mail-Versand verrät die Antwort nicht, dass es die Adresse schon gibt
    if (mitMail) return BESTAETIGUNG_NOETIG;
    throw new Meldung("Für diese E-Mail gibt es schon einen Zugang. Bitte melde dich mit „Anmelden“ an.", { feld: "email" });
  }

  try {
    if (!mitMail) return await firmaEinrichten(nutzer.id, firma, abh);
    await abh.mailSenden(email);
    return BESTAETIGUNG_NOETIG;
  } catch (e) {
    // Schlägt auch das fehl, löscht die Datenbank den Zugang ohne Firma nach einem Tag (demo_reste_loeschen)
    await abh.benutzerLoeschen(nutzer.id).catch((f) => abh.log?.(`Zugang ${nutzer.id} nicht gelöscht: ${f.message}`));
    if (!mitMail) throw e instanceof Meldung ? e : new Meldung(e.message);
    abh.log?.(`Bestätigungs-Mail: ${e.message}`);
    throw new Meldung("Die Bestätigungs-Mail konnte gerade nicht verschickt werden. Bitte prüfe deine E-Mail-Adresse oder versuche es später noch einmal.");
  }
}

// Früherer Versuch mit derselben Adresse, der nie bestätigt wurde: weg damit (Migration 052).
// Echte und bestätigte Zugänge fasst die Datenbank nicht an.
async function unbestaetigtLoeschen(email, abh) {
  try {
    return (await abh.rpcAlsDienst("demo_unbestaetigt_loeschen", { p_email: email })) === true;
  } catch (e) {
    abh.log?.(`Unbestätigter Zugang nicht gelöscht: ${e.message}`);
    return false;
  }
}

// Erste Anmeldung nach der Bestätigung: Demo-Firma für den eigenen Zugang anlegen. Wer fragt, sagt allein das Token.
export async function demoStarten(authorization, abh) {
  const token = /^Bearer ([\w.-]+)$/i.exec(String(authorization ?? ""))?.[1];
  const nutzer = token ? await abh.benutzerVonToken(token) : null;
  if (!nutzer?.id) throw new Meldung("Bitte melde dich noch einmal an.", { status: 401 });
  // app_metadata setzt nur der Server; user_metadata kann der Benutzer selbst ändern und zählt hier nicht
  if (nutzer.app_metadata?.demo !== true) throw new Meldung("Dieser Zugang gehört nicht zu einer Demo.", { status: 403 });
  if (!nutzer.email_confirmed_at) throw new Meldung("Bitte bestätige zuerst deine E-Mail-Adresse.", { status: 403 });
  if (await abh.hatFirma(nutzer.id)) return {};
  // Jeder Zugang bekommt nur eine Demo, auch wenn er sein Profil darin selbst löscht
  if (nutzer.app_metadata.demo_gestartet) throw new Meldung("Deine Demo ist beendet.", { status: 403 });

  const firma = typeof nutzer.user_metadata?.firma === "string"
    ? nutzer.user_metadata.firma.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, 80) : "";
  try {
    const r = await firmaEinrichten(nutzer.id, firma, abh);
    await abh.alsGestartetMerken(nutzer.id).catch((e) => abh.log?.(`Demo-Start nicht vermerkt: ${e.message}`));
    return r;
  } catch (e) {
    // Doppelklick oder zweiter Tab: Der andere Aufruf war schneller, dann ist alles gut.
    // Sonst bleibt der bestätigte Zugang stehen, die nächste Anmeldung versucht es wieder.
    if (await abh.hatFirma(nutzer.id).catch(() => false)) return {};
    abh.log?.(`Demo-Start: ${e.message}`);
    throw new Meldung("Deine Demo konnte gerade nicht vorbereitet werden. Bitte versuche es noch einmal.", { status: 500 });
  }
}

// Firma mit erfundenen Daten, Anmeldebestätigungen und fertigen Akten für einen Zugang ohne Firma
async function firmaEinrichten(userId, firma, abh) {
  const ergebnis = await abh.rpcAlsDienst("demo_firma_anlegen", { p_user: userId, p_firma: firma });
  const demo = Array.isArray(ergebnis) ? ergebnis[0] : ergebnis;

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
    try {
      await abh.rpcAlsDienst("demo_anmeldungen_eintragen", {
        p_org: demo.organisation_id, p_dienstverhaeltnisse: abgelegt, p_dateiname: "anmeldebestaetigung-demo.pdf",
        p_hash: hash, p_groesse: pdf.length,
      });
    } catch (e) {
      // Die Firma steht schon: Die Demo läuft auch ohne diese Einträge
      abh.log?.(`Demo-Anmeldungen nicht eingetragen: ${e.message}`);
    }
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
// authorization: Kopfzeile der angemeldeten Person, nur für „starten“
export async function bearbeiten({ daten, ip, schluessel, authorization }, abh) {
  try {
    if (daten?.aktion === "aufraeumen") {
      // Nur die Form des Werts aus dem Vault (64 Hex-Zeichen) wird überhaupt der Datenbank vorgelegt
      if (!/^[0-9a-f]{64}$/.test(String(schluessel ?? "")) || !(await abh.aufraeumenErlaubt(String(schluessel)))) {
        return { status: 403, body: { meldung: "Nicht erlaubt." } };
      }
      return { status: 200, body: { geloescht: await aufraeumen(abh) } };
    }
    if (daten?.aktion === "status") return { status: 200, body: { mail: abh.mailVersand === true } };
    const r = daten?.aktion === "starten" ? await demoStarten(authorization, abh) : await demoAnlegen(daten, ip, abh);
    return { status: 200, body: { ok: true, ...r } };
  } catch (e) {
    if (e instanceof Meldung) return { status: e.status, body: { meldung: e.message, ...(e.feld ? { feld: e.feld } : {}) } };
    abh.log?.(`Demo: ${e.stack || e.message}`);
    return { status: 500, body: { meldung: "Die Demo konnte gerade nicht angelegt werden. Bitte später noch einmal versuchen." } };
  }
}
