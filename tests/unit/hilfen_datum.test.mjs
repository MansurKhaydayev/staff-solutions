// Anzeige von Datumswerten: Zeitstempel zählen mit dem Tag in Wien, reine Datumswerte bleiben, wie sie sind.
import { test } from "node:test";
import assert from "node:assert/strict";
import { datum, einmal } from "../../app/hilfen.js";

test("Zeitstempel: Tag in Wien, im Winter und im Sommer", () => {
  assert.equal(datum("2026-12-25T23:30:00+00:00"), "26.12.2026");
  assert.equal(datum("2026-12-25T22:30:00Z"), "25.12.2026");
  assert.equal(datum("2026-07-01T22:30:00.123456+00:00"), "02.07.2026");
  assert.equal(datum("2026-12-31T23:59:59+00"), "01.01.2027");
});

test("reines Datum und leere Werte bleiben unverändert", () => {
  assert.equal(datum("2026-12-26"), "26.12.2026");
  assert.equal(datum("2026-12-26T23:30:00"), "26.12.2026");
  assert.equal(datum(null), "–");
  assert.equal(datum(""), "–");
});

test("einmal(): solange die Arbeit läuft, startet sie nicht noch einmal", async () => {
  const knopf = { disabled: false };
  let zahl = 0, frei;
  const arbeit = () => { zahl++; return new Promise((r) => { frei = r; }); };
  const lauf = einmal(knopf, arbeit);
  await einmal(knopf, arbeit);
  assert.equal(zahl, 1);
  frei();
  await lauf;
  assert.equal(knopf.disabled, false);
  await assert.rejects(einmal(knopf, async () => { throw new Error("x"); }));
  assert.equal(knopf.disabled, false);
});
