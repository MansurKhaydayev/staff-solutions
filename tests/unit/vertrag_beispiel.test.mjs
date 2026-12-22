import { test } from "node:test";
import assert from "node:assert/strict";
import { BEISPIEL, PLATZHALTER, ersetzen } from "../../app/vertrag.js";

// Die Vertragsvorschau in den Einstellungen zeigt eine erfundene Person der branchenneutralen
// Demo-Firma (Entscheidung 22.12.2026), keine Fitnesskette.
test("Beispielwerte der Vertragsvorschau sind branchenneutral und vollständig", () => {
  const alles = Object.values(BEISPIEL).join(" ");
  assert.doesNotMatch(alles, /fitness|demofit|studio|mitglied|training/i);
  assert.equal(BEISPIEL.arbeitgeber, "Muster Steiermark GmbH");
  for (const name of Object.keys(PLATZHALTER)) assert.ok(name in BEISPIEL, `Beispielwert für ${name}`);
  assert.equal(ersetzen("{{arbeitsort}}"), "Muster Leoben");
});
