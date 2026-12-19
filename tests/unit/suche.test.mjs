import { test } from "node:test";
import assert from "node:assert/strict";
import { normalisieren, sucheTreffer } from "../../app/suche.js";

const z = (id, vorname, nachname, aktiv = true) => ({ id, person: { vorname, nachname }, aktiv });
const liste = [
  z("1", "Anna", "Berger"), z("2", "Jörg", "Müller"), z("3", "Renée", "Huber"),
  z("4", "Zoe", "Zach"), z("5", "Alma", "Aigner", false), z("6", "Bernd", "Bauer"),
];
const aktiv = (x) => x.aktiv;

test("normalisieren: klein, ohne Akzente, ß als ss, ohne Ränder", () => {
  assert.equal(normalisieren("  Müller "), "muller");
  assert.equal(normalisieren("Renée"), "renee");
  assert.equal(normalisieren("Straße"), "strasse");
  assert.equal(normalisieren(null), "");
});

test("jedes Wort muss im Namen vorkommen, Reihenfolge egal", () => {
  assert.deepEqual(sucheTreffer(liste, "anna ber", aktiv).map((x) => x.id), ["1"]);
  assert.deepEqual(sucheTreffer(liste, "berger anna", aktiv).map((x) => x.id), ["1"]);
  assert.deepEqual(sucheTreffer(liste, "BERG", aktiv).map((x) => x.id), ["1"]);
});

test("Umlaute und Akzente: muller findet Müller, renee findet Renée", () => {
  assert.deepEqual(sucheTreffer(liste, "muller", aktiv).map((x) => x.id), ["2"]);
  assert.deepEqual(sucheTreffer(liste, "Müll", aktiv).map((x) => x.id), ["2"]);
  assert.deepEqual(sucheTreffer(liste, "renee", aktiv).map((x) => x.id), ["3"]);
});

test("leere Eingabe: keine Treffer", () => {
  assert.deepEqual(sucheTreffer(liste, "", aktiv), []);
  assert.deepEqual(sucheTreffer(liste, "   ", aktiv), []);
});

test("Aktive vor Ausgetretenen, darin nach Nachname", () => {
  assert.deepEqual(sucheTreffer(liste, "a", aktiv).map((x) => x.id), ["6", "1", "4", "5"]);
});

test("höchstens max Treffer", () => {
  assert.equal(sucheTreffer(liste, "a", aktiv, 2).length, 2);
});
