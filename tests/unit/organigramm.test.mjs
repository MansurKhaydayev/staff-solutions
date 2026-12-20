import { test } from "node:test";
import assert from "node:assert/strict";
import { leitungsEbene, organigrammAufbauen, wechsel, passt } from "../../app/organigramm.js";

const rechte = [
  { rolle: "bereichsleitung", bezeichnung: "Regionalleitung" },
  { rolle: "standortleitung", bezeichnung: "Studioleitung" },
];
const funktionen = [
  { id: "f1", name: "Servicekraft", leiterzulage_moeglich: false },
  { id: "f2", name: "Studioleitung", leiterzulage_moeglich: true },
  { id: "f3", name: "Regionalleitung", leiterzulage_moeglich: true },
  { id: "f4", name: "Verwaltung", leiterzulage_moeglich: false },
  { id: "f5", name: "Büroleitung", leiterzulage_moeglich: false },
];
const standorte = [
  { id: "s1", name: "Leoben", art: "standort", gesellschaft_id: "g2" },
  { id: "s2", name: "Bruck", art: "standort", gesellschaft_id: "g2" },
  { id: "s3", name: "Wien Mitte", art: "standort", gesellschaft_id: "g3" },
  { id: "s4", name: "Büro Graz", art: "zentrale", gesellschaft_id: "g1" },
];
const gesellschaften = new Map([["g1", { name: "Holding" }], ["g2", { name: "Steiermark GmbH" }], ["g3", { name: "Wien GmbH" }]]);
const heute = "2026-12-20";
let n = 0;
const z = (vorname, funktion_id, standort_id, eintritt = "2025-01-01", mehr = {}) =>
  ({ dienstverhaeltnis_id: `dv${++n}`, vorname, nachname: "X", funktion_id, standort_id, eintritt, austritt: null, status: null, ...mehr });

test("Leitungsebene aus Rollen-Bezeichnung, Leiterzulage oder Name", () => {
  assert.equal(leitungsEbene(funktionen[0], rechte), null);
  assert.equal(leitungsEbene(funktionen[1], rechte), "standort");
  assert.equal(leitungsEbene(funktionen[2], rechte), "region");
  assert.equal(leitungsEbene(funktionen[3], rechte), null);
  assert.equal(leitungsEbene(funktionen[4], rechte), "standort");
  // Firma nennt die Rolle anders: Gebietsleitung
  assert.equal(leitungsEbene({ name: "Gebietsleiter" }, []), "region");
  assert.equal(leitungsEbene({ name: "Area Manager" }, [{ rolle: "bereichsleitung", bezeichnung: "Area Manager" }]), "region");
});

test("Wechsel: kommt, neu, geht", () => {
  assert.equal(wechsel({ eintritt: "2027-01-05" }, heute).art, "kommt");
  assert.equal(wechsel({ eintritt: "2026-12-01" }, heute).art, "neu");
  assert.equal(wechsel({ eintritt: "2025-01-01" }, heute), null);
  assert.equal(wechsel({ eintritt: "2025-01-01", austritt: "2027-01-10" }, heute).art, "geht");
  assert.equal(wechsel({ eintritt: "2025-01-01", austritt: heute }, heute).text, "Letzter Tag heute");
});

test("Gruppen je GmbH, Regionalleitung oben, Standorte ohne Leitung bleiben sichtbar", () => {
  const zeilen = [
    z("Rita", "f3", "s1"), z("Sven", "f2", "s1"), z("Sara", "f1", "s1"),
    z("Alt", "f2", "s2", "2020-01-01", { austritt: "2026-11-30" }),          // ausgetreten
    z("Nie", "f2", "s2", "2026-12-01", { status: "nicht_angetreten" }),      // zählt nicht
    z("Wien", "f2", "s3", "2026-12-10"),                                      // neu
    z("Bald", "f2", "s3", "2027-01-15"),                                      // kommt
    z("Weit", "f2", "s3", "2027-06-01"),                                      // zu weit weg
    z("Boss", "f5", "s4"), z("Vera", "f4", "s4"),
  ];
  const o = organigrammAufbauen({ zeilen, funktionen, standorte, gesellschaften, rechte, heute });
  assert.deepEqual(o.gruppen.map((g) => g.name || "zentrale"), ["Steiermark GmbH", "Wien GmbH", "zentrale"]);
  const st = o.gruppen[0];
  assert.deepEqual(st.region.map((p) => p.vorname), ["Rita"]);
  assert.deepEqual(st.standorte.map((s) => [s.name, s.leitung.map((p) => p.vorname)]), [["Bruck", []], ["Leoben", ["Sven"]]]);
  assert.deepEqual(o.gruppen[1].standorte[0].leitung.map((p) => p.vorname), ["Wien", "Bald"]);
  // Zentrale nur mit Leitungen, keine Regionalleitung
  assert.deepEqual(o.gruppen[2].standorte.map((s) => s.leitung.map((p) => p.vorname)), [["Boss"]]);
  assert.equal(o.anzahlStandorte, 3);
  assert.equal(o.ohneLeitung, 1);
  assert.deepEqual(o.wechsel.map((p) => p.vorname), ["Bald", "Wien"]);
});

test("Standort, dessen einzige Leitung erst kommt, zählt als ohne Leitung", () => {
  const o = organigrammAufbauen({ zeilen: [z("Neu", "f2", "s1", "2027-01-02")], funktionen, standorte, gesellschaften, rechte, heute });
  assert.equal(o.ohneLeitung, 3);
});

test("Suche: alle Wörter, ohne Umlaute und Groß/Klein", () => {
  assert.ok(passt("bruck sven", "Sven", "X", "Bruck an der Mur"));
  assert.ok(passt("BURO", "Büro Graz"));
  assert.ok(!passt("wien", "Leoben"));
});
