// Texte säubern, druckbare Zeichen und Längen (app/pruefungen.js), gleich wie in Migration 054.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { saeubern, druckbar, LAENGEN, ZEICHEN, stammdatenFeldPruefen, normalisiert, dienstzettelPruefen, heuteIso } from "../../app/pruefungen.js";
import { heuteWien } from "../../app/frist.js";
import { fontkit } from "./_global.mjs";
import { DEJAVU_NORMAL, DEJAVU_FETT } from "../../supabase/functions/mappe/schrift.js";

const ordner = new URL("../../supabase/migrations/", import.meta.url);
const migration = readFileSync(new URL(readdirSync(ordner).find((f) => f.includes("_054_")), ordner), "utf8");
const REISEPASS = "Bitte in lateinischen Buchstaben schreiben, wie im Reisepass.";
// Dieselben Beispiele prüft supabase/tests/31_dienstzettel_einmal.sql mit der Datenbank
const GUT = ["Nguyễn Thị Hồng", "Łukasz Żółć", "Yılmaz Şahin İğde", "Þórður Æðey", "Ștefan Țurcanu", "O’Brien", "D'Angelo", "Müller-Lüdenscheidt",
  "Đorđević", "Шевченко", "Παπαδόπουλος", "Straße 1/2–3", "„Haus“ …", "Dvořák ẞ", "Məmmədov Əli", "Oʻtkir Gʼulom"];
const SCHLECHT = ["محمد", "张伟", "דוד", "नेहा", "한국", "😀", "a\u200Bb", "a\u00ADb", "\uFEFF", "a\tb", "ﬁ"];

test("säubern: unsichtbare Zeichen weg, ein Leerzeichen, Akzente zusammengesetzt", () => {
  for (const z of ["\u00AD", "\u200B", "\u200D", "\u200F", "\u202A", "\u202E", "\u2060", "\u2069", "\uFEFF"]) {
    assert.equal(saeubern(`${z}A${z}n${z}`), "An");
    assert.equal(saeubern(z.repeat(3)), "");
  }
  assert.equal(saeubern("  Anna\u00A0 \t Maria\u200B "), "Anna Maria");
  assert.equal(saeubern("Mu\u0308ller"), "Müller");
  assert.equal(saeubern(null), "");
  assert.equal(normalisiert("email", " Mia\u200B@Example.com "), "mia@example.com");
  assert.equal(normalisiert("bic", " giba at ww xxx "), "GIBAATWWXXX");
  assert.equal(normalisiert("iban", "AT61\u00A01904\u200B 3002 3457 3201"), "AT611904300234573201");
});

test("druckbar: europäische Namen gehen, andere Schriften und Emoji nicht", () => {
  for (const t of GUT) assert.ok(druckbar(t), t);
  for (const t of SCHLECHT) assert.ok(!druckbar(t), t);
});

test("druckbar: die Schrift im PDF hat jedes erlaubte Zeichen", () => {
  for (const s of [DEJAVU_NORMAL, DEJAVU_FETT]) {
    const f = fontkit.create(Buffer.from(s));
    const fehlt = [];
    for (let c = 0x20; c <= 0xffff; c++) {
      if (c >= 0xd800 && c <= 0xdfff) continue;
      if (druckbar(String.fromCodePoint(c)) && !f.hasGlyphForCodePoint(c)) fehlt.push(c.toString(16));
    }
    assert.deepEqual(fehlt, []);
  }
});

test("Datenbank: dieselben Zeichen und Längen wie die App", () => {
  assert.ok(migration.includes(`!~ '[^${ZEICHEN}]'`), "Zeichenbereiche in Migration 054");
  const sql = Object.fromEntries([...migration.matchAll(/\('mitarbeiter(?:_sensibel)?', '(\w+)', '[^']+', (\d+)\)/g)].map((m) => [m[1], Number(m[2])]));
  assert.deepEqual(sql, LAENGEN);
});

test("Meldungen: Länge und Schrift je Feld", () => {
  for (const [feld, n] of Object.entries(LAENGEN)) {
    if (["telefon", "email"].includes(feld)) continue;
    assert.equal(stammdatenFeldPruefen(feld, "x".repeat(n)), null, feld);
    assert.equal(stammdatenFeldPruefen(feld, "x".repeat(n + 1)), `Höchstens ${n} Zeichen.`, feld);
    assert.equal(stammdatenFeldPruefen(feld, "张伟"), REISEPASS, feld);
  }
  assert.equal(stammdatenFeldPruefen("telefon", "1".repeat(31)), "Höchstens 30 Zeichen.");
  assert.equal(stammdatenFeldPruefen("telefon", "+43\u00A0660 1234567"), null);
  assert.equal(stammdatenFeldPruefen("email", `${"x".repeat(250)}@a.at`), "Höchstens 254 Zeichen.");
  assert.equal(stammdatenFeldPruefen("email", "👻@example.com"), "Bitte eine gültige E-Mail-Adresse.");
  assert.equal(stammdatenFeldPruefen("vorname", "\u200B"), "Darf nicht leer sein.");
  assert.equal(stammdatenFeldPruefen("bic", ""), null);
});

test("Dienstzettel: unsichtbar ist leer, falsche Schrift und zu lang werden gemeldet", () => {
  const f = dienstzettelPruefen({ vorname: "\u200B", nachname: "😀", strasse: "x".repeat(121), ort: "\u00A0", staatsangehoerigkeit: "x".repeat(61), bic: "x".repeat(12),
    telefon: "", email: "", wochenstunden: "", arbeitstage: "", netto: "", leiterzulage: "" }, { max_stunden_tag: 10 }, {});
  assert.deepEqual([f.vorname, f.nachname, f.strasse, f.ort, f.staatsangehoerigkeit, f.bic],
    ["Vorname fehlt.", REISEPASS, "Höchstens 120 Zeichen.", "Ort fehlt.", "Höchstens 60 Zeichen.", "Höchstens 11 Zeichen."]);
});

test("heuteIso ist der Tag in Wien, egal welche Zeitzone das Gerät hat", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-11-27T23:30:00Z") });
  const vorher = process.env.TZ;
  for (const tz of ["UTC", "America/Los_Angeles", "Pacific/Kiritimati"]) {
    process.env.TZ = tz;
    assert.equal(heuteIso(), "2026-11-28", tz);
    assert.equal(heuteIso(), heuteWien());
  }
  if (vorher === undefined) delete process.env.TZ; else process.env.TZ = vorher;
});
