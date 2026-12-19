import { test } from "node:test";
import assert from "node:assert/strict";
import { csvZelle, csvAus, exportDateiname } from "../../app/export.js";

test("Formelschutz: führendes = + - @ Tab CR bekommt ein Hochkomma", () => {
  assert.equal(csvZelle("=HYPERLINK(\"x\")"), "\"'=HYPERLINK(\"\"x\"\")\"");
  assert.equal(csvZelle("=SUMME(A1)"), "'=SUMME(A1)");
  assert.equal(csvZelle("-5"), "'-5");
  assert.equal(csvZelle("+43 660"), "'+43 660");
  assert.equal(csvZelle("@x"), "'@x");
  assert.equal(csvZelle("\tx"), "'\tx");
});

test("Trenner, Anführungszeichen und Zeilenumbruch werden eingefasst", () => {
  assert.equal(csvZelle('a;b"c'), '"a;b""c"');
  assert.equal(csvZelle("a\nb"), '"a\nb"');
  assert.equal(csvZelle("Müller"), "Müller");
});

test("leer und Zahlen", () => {
  assert.equal(csvZelle(null), "");
  assert.equal(csvZelle(undefined), "");
  assert.equal(csvZelle(20), "20");
});

test("csvAus: UTF-8-Kennung, Kopfzeile, Semikolon, Windows-Zeilenende", () => {
  const csv = csvAus([{ titel: "Name", wert: (z) => z.n }, { titel: "Arbeitsort", wert: (z) => z.o }],
    [{ n: "Müller Jörg", o: "Leoben" }, { n: "=Moser", o: null }]);
  assert.ok(csv.startsWith("\uFEFFName;Arbeitsort\r\n"));
  assert.equal(csv, "\uFEFFName;Arbeitsort\r\nMüller Jörg;Leoben\r\n'=Moser;\r\n");
});

test("Dateiname mit Datum", () => {
  assert.equal(exportDateiname("2026-12-19"), "mitarbeiter_2026-12-19.csv");
});
