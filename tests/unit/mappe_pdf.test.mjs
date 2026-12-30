import { test } from "node:test";
import assert from "node:assert/strict";
import { execSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { pdfLib, pdfText, pdfZeilen, MINI_PNG, schriftLaden } from "./_global.mjs";
import { pdfErstellen } from "../../supabase/functions/mappe/pdf.js";

const schrift = await schriftLaden();

export const demoDienstzettel = () => ({
  art: "dienstzettel", dokument_nr: "1a2b3c4d-0000", inhalt_hash: "abcdef1234567890",
  kopf: { firma: "DemoFit Steiermark GmbH", adresse: "Musterstraße 1, 8010 Graz" },
  titel: "DIENSTZETTEL", untertitel: "gemäß § 2 AVRAG",
  felder: [["Arbeitnehmer/in", "Frau Anna Berger, geb. 14.03.1995"], ["Entgelt", "€ 1.300,00 brutto monatlich"]],
  abschnitte: [{ titel: "Urlaub", text: "Die Größe des Urlaubsanspruchs richtet sich nach dem Urlaubsgesetz." }],
  unterschrift_zeilen: [{ rolle: "mitarbeiter", beschriftung: "Arbeitnehmer/in" }, { rolle: "arbeitgeber", beschriftung: "Arbeitgeber" }],
});

test("Dienstzettel: Inhalt, Umlaute, Fußzeile", async () => {
  const pdf = await pdfErstellen(pdfLib, demoDienstzettel(), {}, schrift);
  assert.equal(Buffer.from(pdf.slice(0, 4)).toString(), "%PDF");
  const t = (await pdfText(pdf)).join(" ");
  for (const s of ["DIENSTZETTEL", "Frau Anna Berger", "€ 1.300,00", "Größe", "Dokument-Nr. 1a2b3c4d", "Seite 1 von"]) {
    assert.ok(t.includes(s), `fehlt: ${s}`);
  }
  assert.ok(t.includes("noch nicht unterschrieben"), "Arbeitgeber noch offen");
});

test("Langer Text: mehrere Seiten, jede mit Fußzeile", async () => {
  const i = demoDienstzettel();
  i.abschnitte = Array.from({ length: 40 }, (_, n) => ({ titel: `Punkt ${n + 1}`, text: "Ein längerer Absatz mit Text. ".repeat(8) }));
  const seiten = await pdfText(await pdfErstellen(pdfLib, i, {}, schrift));
  assert.ok(seiten.length > 1);
  seiten.forEach((s, n) => assert.ok(s.includes(`Seite ${n + 1} von ${seiten.length}`), `Fußzeile Seite ${n + 1}`));
});

test("Mitarbeiter-Unterschrift mit Ort und Datum", async () => {
  const pdf = await pdfErstellen(pdfLib, demoDienstzettel(), { mitarbeiter: { png: MINI_PNG, ort: "Leoben", datum: "24.11.2026" } }, schrift);
  const t = (await pdfText(pdf)).join(" ");
  assert.ok(t.includes("Leoben, 24.11.2026"));
});

test("Onboarding: nur eine Unterschriftszeile", async () => {
  const i = { ...demoDienstzettel(), art: "onboarding", titel: "Bildaufnahme", untertitel: null,
    unterschrift_zeilen: [{ rolle: "mitarbeiter", beschriftung: "Mitarbeiter/in" }] };
  const t = (await pdfText(await pdfErstellen(pdfLib, i, {}, schrift))).join(" ");
  assert.ok(!t.includes("Arbeitgeber ") || !t.includes("noch nicht unterschrieben"));
  assert.ok(t.includes("Mitarbeiter/in"));
});

test("Abgelehnt: Vermerk statt Unterschrift", async () => {
  const i = { ...demoDienstzettel(), art: "onboarding", unterschrift_zeilen: [{ rolle: "mitarbeiter", beschriftung: "Mitarbeiter/in" }] };
  const t = (await pdfText(await pdfErstellen(pdfLib, i, { abgelehnt: { ort: "Leoben", datum: "24.11.2026" } }, schrift))).join(" ");
  assert.ok(t.includes("Abgelehnt am 24.11.2026"));
});

test("Namen mit Š, ž, Œ erscheinen richtig im PDF", async () => {
  const i = demoDienstzettel();
  i.felder = [["Arbeitnehmer/in", "Frau Šárka Žižková, Œuvre"]];
  const t = (await pdfText(await pdfErstellen(pdfLib, i, {}, schrift))).join(" ");
  assert.ok(t.includes("Šárka Žižková, Œuvre"), t);
});

const textVon = async (inhalt, u = {}) => (await pdfText(await pdfErstellen(pdfLib, inhalt, u, schrift))).join(" ");
const mitFeld = (wert) => ({ ...demoDienstzettel(), felder: [["Arbeitnehmer/in", wert]] });

test("Namen mit ć č đ ş ı ğ erscheinen richtig", async () => {
  const t = await textVon(mitFeld("Frau Ivana Ćirić, Đurđević, Şahin Işık Doğan"));
  assert.ok(t.includes("Frau Ivana Ćirić, Đurđević, Şahin Işık Doğan"), t);
});

test("Kyrillisch und Griechisch", async () => {
  const t = await textVon(mitFeld("Олена Шевченко, Αλέξανδρος"));
  assert.ok(t.includes("Олена Шевченко, Αλέξανδρος"), t);
});

test("Zerlegte Akzente werden zusammengesetzt", async () => {
  const t = await textVon(mitFeld("Ciric".replace("C", "C\u0301")));
  assert.ok(t.includes("Ćiric"), t);
});

test("Unbekannte Zeichen werden zu ?", async () => {
  const t = await textVon(mitFeld("Anna 😀 王"));
  assert.ok(t.includes("Anna ? ?"), t);
});

test("Ort mit Sonderzeichen bei der Unterschrift", async () => {
  const t = await textVon(demoDienstzettel(), { mitarbeiter: { png: MINI_PNG, ort: "Čakovec", datum: "24.11.2026" } });
  assert.ok(t.includes("Čakovec, 24.11.2026"), t);
});

test("Leerer Feldwert", async () => {
  const i = { ...demoDienstzettel(), felder: [["Notiz", ""], ["Titel", null]] };
  assert.ok((await textVon(i)).includes("Notiz"));
});

test("Ohne Schrift: Fehler", async () => {
  await assert.rejects(pdfErstellen(pdfLib, demoDienstzettel(), {}), /Schrift fehlt/);
});

const RECHTS = 595.28 - 56;
const LANG = "Arbeitnehmerüberlassungsvertragsbestandteilsergänzungsvereinbarungsdokumentationsablage".repeat(2);
async function imRand(inhalt) {
  const zeilen = await pdfZeilen(await pdfErstellen(pdfLib, inhalt, {}, schrift));
  for (const z of zeilen) assert.ok(z.x + z.breite <= RECHTS + 0.5, `über dem Rand: ${z.str} (${z.x + z.breite})`);
  return zeilen.map((z) => z.str.replace(/-$/, "")).join("");
}

test("Langes Wort im Abschnitt bleibt im Rand", async () => {
  const t = await imRand({ ...demoDienstzettel(), abschnitte: [{ titel: "Notiz", text: `Vorher ${LANG} nachher` }] });
  for (const s of [LANG, "Vorher", "nachher"]) assert.ok(t.includes(s), `fehlt: ${s}`);
});

test("Langes Wort im Feldwert bleibt im Rand", async () => {
  const t = await imRand({ ...demoDienstzettel(), felder: [["E-Mail", LANG]] });
  assert.ok(t.includes(LANG));
});

test("Langes Wort im Titel bleibt im Rand", async () => {
  const t = await imRand({ ...demoDienstzettel(), titel: LANG });
  assert.ok(t.includes(LANG));
});

test("Normaler Text bricht wie bisher um", async () => {
  const zeilen = await pdfZeilen(await pdfErstellen(pdfLib,
    { ...demoDienstzettel(), abschnitte: [{ titel: "", text: "Ein längerer Absatz mit Text. ".repeat(8) }] }, {}, schrift));
  assert.ok(zeilen.every((z) => !z.str.endsWith("-")));
});

test("Sehr langes Wort ohne Leerzeichen ist schnell fertig", async () => {
  const start = performance.now();
  await pdfErstellen(pdfLib, { ...demoDienstzettel(), felder: [["Link", "a1B2".repeat(5000)]] }, {}, schrift);
  assert.ok(performance.now() - start < 3000, // vorher rund 15 s; Spielraum, weil die Tests parallel laufen
    `zu langsam: ${Math.round(performance.now() - start)} ms`);
});

test("Zeilenende CRLF wird nicht zu ?", async () => {
  const t = await textVon({ ...demoDienstzettel(), abschnitte: [{ titel: "", text: "Zeile eins\r\nZeile zwei\rZeile drei" }] });
  assert.ok(!t.includes("?"), t);
  for (const s of ["Zeile eins", "Zeile zwei", "Zeile drei"]) assert.ok(t.includes(s));
});

// ---------- Unterschriftszeile und sehr lange Felder (Belastungstest 30.12.2026) ----------
const mitName = (name) => ({ ...demoDienstzettel(), unterschrift_zeilen: [
  { rolle: "mitarbeiter", beschriftung: `Arbeitnehmer/in: ${name}` }, { rolle: "arbeitgeber", beschriftung: "Arbeitgeber: DemoFit Steiermark GmbH" }] });
// Wie pdfZeilen, dazu die Höhe auf der Seite (y, gemessen vom unteren Rand)
async function zeilenVon(inhalt) {
  const wurzel = process.env.NODE_PATH || execSync("npm root -g").toString().trim();
  const pdfjs = await import(pathToFileURL(`${wurzel}/pdfjs-dist/legacy/build/pdf.mjs`).href);
  const dok = await pdfjs.getDocument({ data: new Uint8Array(await pdfErstellen(pdfLib, inhalt, {}, schrift)), disableFontFace: true, verbosity: 0 }).promise;
  const zeilen = [];
  for (let seite = 1; seite <= dok.numPages; seite++) {
    for (const x of (await (await dok.getPage(seite)).getTextContent()).items) {
      if (x.str.trim()) zeilen.push({ seite, str: x.str, x: x.transform[4], y: x.transform[5], breite: x.width });
    }
  }
  return zeilen;
}
const ZWEITE_SPALTE = 56 + (595.28 - 112) / 2;

test("Langer Name in der Unterschriftszeile bleibt in seiner Spalte", async () => {
  for (const name of ["Alexandra-Maximiliana Hohenlohe-Langenburg", "Wolfeschlegelsteinhausenbergerdorffwelchevoralternwarengewissenhaft".repeat(2)]) {
    const zeilen = await zeilenVon(mitName(name));
    const ab = zeilen.findIndex((z) => z.str.startsWith("Arbeitnehmer/in:"));
    const bis = zeilen.findIndex((z) => z.str.startsWith("Arbeitgeber: DemoFit"));
    assert.ok(ab > 0 && bis > ab + 1, "Name steht auf mehreren Zeilen");
    const links = zeilen.slice(ab, bis).filter((z) => z.x < ZWEITE_SPALTE - 1);
    for (const z of links) assert.ok(z.x + z.breite <= ZWEITE_SPALTE - 5, `läuft in die Nachbarspalte: ${z.str}`);
    const ganz = links.map((z) => z.str.trim()).join("").replace(/[\s-]/g, "");
    assert.ok(ganz.includes(name.replace(/[\s-]/g, "")), `Name ist vollständig: ${ganz}`);
  }
});

test("Umgebrochener Name am Seitenende: Unterschriften bleiben über der Fußzeile und auf einer Seite", async () => {
  for (let n = 20; n < 60; n += 1) {
    const i = { ...mitName("Alexandra-Maximiliana Hohenlohe-Langenburg ".repeat(4)), abschnitte: [{ titel: "", text: "Zeile\n".repeat(n) }] };
    const zeilen = await zeilenVon(i);
    const block = zeilen.filter((z) => /Arbeitnehmer\/in:|Arbeitgeber: DemoFit|noch nicht unterschrieben|Hohenlohe/.test(z.str));
    assert.equal(new Set(block.map((z) => z.seite)).size, 1, `${n} Zeilen davor: Unterschriften auf einer Seite`);
    assert.ok(block.every((z) => z.y > 50), `${n} Zeilen davor: über der Fußzeile`);
  }
});

test("Kurze Namen: Unterschriftszeile steht an derselben Stelle wie immer", async () => {
  const zeilen = await zeilenVon(mitName("Anna Berger"));
  const finde = (s) => zeilen.find((z) => z.str === s);
  const name = finde("Arbeitnehmer/in: Anna Berger");
  const chef = finde("Arbeitgeber: DemoFit Steiermark GmbH");
  assert.ok(name && chef, "beide in einer Zeile");
  assert.equal(name.y, chef.y);
  assert.ok(Math.abs(finde("noch nicht unterschrieben").y - name.y - 32) < 0.01);
});

test("Ein Feld, das länger als eine Seite ist, läuft auf der nächsten Seite weiter", async () => {
  const wert = Array.from({ length: 160 }, (_, n) => `Punkt ${n + 1}`).join("\n");
  const zeilen = await zeilenVon({ ...demoDienstzettel(), felder: [["Name", "Anna"], ["Tätigkeit", wert], ["Entgelt", "€ 1.300,00"]] });
  const punkte = zeilen.filter((z) => /^Punkt \d+$/.test(z.str));
  assert.equal(punkte.length, 160);
  assert.ok(punkte.every((z) => z.y > 90), "nichts in der Fußzeile oder unter dem Blatt");
  assert.ok(new Set(punkte.map((z) => z.seite)).size >= 3);
  assert.ok(zeilen.find((z) => z.str === "€ 1.300,00").y > 90);
});

test("Ein Feld, das auf eine Seite passt, bleibt zusammen", async () => {
  const wert = Array.from({ length: 40 }, (_, n) => `Punkt ${n + 1}`).join("\n");
  const zeilen = await zeilenVon({ ...demoDienstzettel(), felder: [["A", "x\n".repeat(15)], ["Tätigkeit", wert]] });
  assert.equal(new Set(zeilen.filter((z) => /^Punkt \d+$/.test(z.str)).map((z) => z.seite)).size, 1);
});
