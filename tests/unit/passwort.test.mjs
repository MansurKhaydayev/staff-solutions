// Passwort-Regeln: Browser (app/passwort.js) und Edge Function (demo/ablauf.js) müssen immer dasselbe sagen.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as browser from "../../app/passwort.js";
import * as server from "../../supabase/functions/demo/ablauf.js";

const P = { email: "mia.huber@example.com", vorname: "Mia-Sophie" };
// [Passwort, erfüllt?, Grund (id der verletzten Regel)]
const BEISPIELE = [
  ["", false, "laenge"],
  ["kurz1", false, "laenge"],
  ["neunzeic1", false, "laenge"],
  ["zehnzeich1", true],
  ["Blaue Lampe 47 im Flur", true],
  ["nurbuchstabenhier", false, "zeichen"],
  ["8302957164", false, "zeichen"],
  ["äöüäöüßäöü7", false, "zeichen"],            // Supabase zählt nur a bis z als Buchstaben
  ["passwort123", false, "haeufig"],
  ["Passwort2026!", false, "haeufig"],
  ["P4ssw0rt123", false, "haeufig"],
  ["123passwort", false, "haeufig"],
  ["Password12345", false, "haeufig"],
  ["Willkommen1", false, "haeufig"],
  ["geheim1234567", false, "haeufig"],
  ["qwertz123456", false, "haeufig"],
  ["1q2w3e4r5t", false, "haeufig"],
  ["abcdefghi1", false, "haeufig"],
  ["staffsolutions1", false, "haeufig"],
  ["aaaaaaaaaaa1", false, "haeufig"],
  ["abc123abc123", false, "haeufig"],
  ["a1a1a1a1a1", false, "haeufig"],
  ["a1234567890", false, "haeufig"],
  ["passwortpasswort1", false, "haeufig"],
  ["Mia.Huber2026", false, "haeufig"],
  ["miahuber1990", false, "haeufig"],
  ["mia.huber@example.com1", false, "haeufig"],
  ["MiaSophie1990", false, "haeufig"],
  ["Mias Lieblingstee 7", true],
  ["passwortloserTag88x", true],
  ["7kx2pq9vmt", true],
  ["x".repeat(35) + "7" + "y".repeat(36), true],  // 72 Bytes
  ["x".repeat(36) + "7" + "y".repeat(36), false, "maximum"],
  ["ab7" + "ä".repeat(35), false, "maximum"],      // 38 Zeichen, 73 Bytes
  // „ä“ aus zwei Zeichen (a und Punkte) zählt wie ein gewöhnliches „ä“
  ["ab7" + "a\u0308".repeat(5), false, "laenge"],
  ["ab7" + "a\u0308".repeat(34), true],
];

test("Browser und Server sagen zu jedem Beispiel dasselbe", () => {
  for (const [passwort, ok, grund] of BEISPIELE) {
    for (const person of [P, {}, { email: "x@y.at", vorname: "Al" }, { email: null, vorname: undefined }]) {
      assert.deepEqual(browser.passwortRegeln(passwort, person), server.passwortRegeln(passwort, person), passwort);
      assert.equal(browser.passwortProblem(passwort, person), server.passwortProblem(passwort, person), passwort);
    }
    const verletzt = browser.passwortRegeln(passwort, P).filter((r) => !r.ok).map((r) => r.id);
    assert.equal(verletzt.length === 0, ok, `${passwort}: ${verletzt}`);
    if (grund) assert.ok(verletzt.includes(grund), `${passwort}: erwartet ${grund}, bekommen ${verletzt}`);
    assert.equal(browser.passwortProblem(passwort, P) === null, ok, passwort);
  }
});

test("Ohne Angaben zur Person wird nur das Passwort selbst geprüft", () => {
  assert.equal(browser.passwortProblem("Mia.Huber2026"), null);
  assert.match(browser.passwortProblem("kurz1"), /10 Zeichen/);
  assert.match(browser.passwortProblem("nurbuchstabenhier"), /Buchstaben und Ziffern/);
});
