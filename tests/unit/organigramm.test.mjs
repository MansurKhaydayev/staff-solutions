import { test } from "node:test";
import assert from "node:assert/strict";
import { leitungsEbene, organigrammAufbauen, wechsel, passt, ausVerzeichnis, meineAnsprechpartner } from "../../app/organigramm.js";

const rechte = [
  { rolle: "bereichsleitung", bezeichnung: "Regionalleitung" },
  { rolle: "standortleitung", bezeichnung: "Studioleitung" },
];
const funktionen = [
  { id: "f1", name: "Servicekraft", bereich: "standort", leiterzulage_moeglich: false },
  { id: "f2", name: "Studioleitung", bereich: "standort", leiterzulage_moeglich: true },
  { id: "f3", name: "Regionalleitung", bereich: "standort", leiterzulage_moeglich: true },
  { id: "f4", name: "Verwaltung", bereich: "zentrale", leiterzulage_moeglich: false },
  { id: "f5", name: "Personalleitung", bereich: "zentrale", leiterzulage_moeglich: false },
  { id: "f6", name: "Geschäftsführer", bereich: "zentrale", leiterzulage_moeglich: false },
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
// Zeile wie public.organigramm
const z = (vorname, funktion_id, ebene, standort_id, eintritt = "2025-01-01", mehr = {}) =>
  ({ dienstverhaeltnis_id: `dv${++n}`, vorname, nachname: "X", funktion_id, ebene, standort_id, eintritt, austritt: null, akte: true, ...mehr });

test("Ebene: eingestellt gilt, sonst Vorschlag aus dem Namen", () => {
  assert.equal(leitungsEbene({ name: "Servicekraft", organigramm: "standort" }), "standort");
  assert.equal(leitungsEbene({ name: "Studioleitung", organigramm: null }), null);
  assert.equal(leitungsEbene(funktionen[0], rechte), null);
  assert.equal(leitungsEbene(funktionen[1], rechte), "standort");
  assert.equal(leitungsEbene(funktionen[2], rechte), "region");
  assert.equal(leitungsEbene(funktionen[3], rechte), null);
  assert.equal(leitungsEbene(funktionen[4], rechte), "abteilung");
  assert.equal(leitungsEbene(funktionen[5], rechte), "geschaeftsfuehrung");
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

test("Aufbau: Geschäftsführung und Büro oben, Regionen je GmbH, Studios ohne Leitung sichtbar", () => {
  const zeilen = [
    z("Gabi", "f6", "geschaeftsfuehrung", "s4"), z("Petra", "f5", "abteilung", "s4"),
    z("Rita", "f3", "region", "s1"), z("Sven", "f2", "standort", "s1"),
    z("Wien", "f2", "standort", "s3", "2026-12-10"), z("Bald", "f2", "standort", "s3", "2027-01-15"),
    z("Max", "f3", "region", "s2", "2024-01-01", { betreut: ["s3"] }),   // Arbeitsort Bruck, zuständig für Wien
  ];
  const o = organigrammAufbauen({ zeilen, funktionen, standorte, gesellschaften, heute });
  assert.deepEqual(o.spitze.map((p) => p.vorname), ["Gabi"]);
  assert.deepEqual(o.abteilungen.map((p) => p.vorname), ["Petra"]);
  assert.deepEqual(o.gruppen.map((g) => g.name), ["Steiermark GmbH", "Wien GmbH"]);
  assert.deepEqual(o.gruppen[0].region.map((p) => p.vorname), ["Rita"]);
  assert.deepEqual(o.gruppen[1].region.map((p) => p.vorname), ["Max"]);
  assert.deepEqual(o.gruppen[0].standorte.map((s) => [s.name, s.leitung.map((p) => p.vorname)]), [["Bruck", []], ["Leoben", ["Sven"]]]);
  assert.deepEqual(o.gruppen[1].standorte[0].leitung.map((p) => p.vorname), ["Wien", "Bald"]);
  assert.equal(o.anzahlStandorte, 3);
  assert.equal(o.ohneLeitung, 1);
  assert.deepEqual(o.wechsel.map((p) => p.vorname), ["Bald", "Wien"]);
});

test("Leitung: nur die zugeordneten Studios", () => {
  const zeilen = [z("Sven", "f2", "standort", "s1"), z("Rita", "f3", "region", "s1")];
  const o = organigrammAufbauen({ zeilen, funktionen, standorte, gesellschaften, heute, nurStandorte: new Set(["s1"]) });
  assert.deepEqual(o.gruppen.map((g) => g.standorte.map((s) => s.name)), [["Leoben"]]);
  assert.equal(o.anzahlStandorte, 1);
});

test("Mitarbeiter: Vorgesetzte von nah nach fern, Akte nur mit Recht", () => {
  const p = meineAnsprechpartner([z("Rita", "f3", "region", "s1", "2020-01-01", { akte: false }),
    z("Sven", "f2", "standort", "s1", "2020-01-01", { akte: false })], funktionen, heute);
  assert.deepEqual(p.map((x) => [x.vorname, x.ebene, x.akte]), [["Sven", "standort", false], ["Rita", "region", false]]);
});

test("Ersatz ohne Migration 047: aus der Mitarbeiterliste", () => {
  const liste = [
    { dienstverhaeltnis_id: "a", funktion_id: "f2", standort_id: "s1", eintritt: "2025-01-01", austritt: null, status: null },
    { dienstverhaeltnis_id: "b", funktion_id: "f1", standort_id: "s1", eintritt: "2025-01-01", austritt: null, status: null },
    { dienstverhaeltnis_id: "c", funktion_id: "f2", standort_id: "s2", eintritt: "2025-01-01", austritt: "2026-11-30", status: null },
    { dienstverhaeltnis_id: "d", funktion_id: "f2", standort_id: "s2", eintritt: "2026-12-01", austritt: null, status: "nicht_angetreten" },
    { dienstverhaeltnis_id: "e", funktion_id: "f2", standort_id: "s3", eintritt: "2027-06-01", austritt: null, status: null },
  ];
  assert.deepEqual(ausVerzeichnis(liste, funktionen, rechte, heute).map((x) => [x.dienstverhaeltnis_id, x.ebene]), [["a", "standort"]]);
});

test("Suche: alle Wörter, ohne Umlaute und Groß/Klein", () => {
  assert.ok(passt("bruck sven", "Sven", "X", "Bruck an der Mur"));
  assert.ok(passt("BURO", "Büro Graz"));
  assert.ok(!passt("wien", "Leoben"));
});
