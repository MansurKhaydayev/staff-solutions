// Gemeinsame Hilfen gibt es nur einmal: text() in app/hilfen.js, heuteIso() in app/pruefungen.js.
// Doppelte Fassungen laufen sonst mit der Zeit auseinander (z. B. beim Schutz vor eingeschleustem HTML).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { text } from "../../app/hilfen.js";
import { heuteIso } from "../../app/pruefungen.js";

const ordner = new URL("../../app/", import.meta.url);
const dateien = readdirSync(ordner).filter((d) => d.endsWith(".js"));
const quelle = (d) => readFileSync(new URL(d, ordner), "utf8");
// nur Fassungen auf oberster Ebene (lokale Variablen wie „const text = await antwort.text()“ zählen nicht)
const eigeneFassung = (name) => new RegExp(`(^|\\n)(export\\s+)?(function\\s+${name}\\s*\\(|const\\s+${name}\\s*=)`);

test("text() steht nur in app/hilfen.js", () => {
  const treffer = dateien.filter((d) => eigeneFassung("text").test(quelle(d)));
  assert.deepEqual(treffer, ["hilfen.js"]);
});

test("heuteIso() steht nur in app/pruefungen.js", () => {
  const treffer = dateien.filter((d) => eigeneFassung("heuteIso").test(quelle(d)));
  assert.deepEqual(treffer, ["pruefungen.js"]);
});

test("Dateien, die text() oder heuteIso() nutzen, importieren sie", () => {
  for (const d of dateien) {
    const q = quelle(d);
    if (d !== "hilfen.js" && /[^.\w]text\(/.test(q.replace(/\.text\(/g, ""))) {
      assert.match(q, /import\s*\{[^}]*\btext\b[^}]*\}\s*from\s*"\.\/hilfen\.js"/, `${d} importiert text`);
    }
    if (d !== "pruefungen.js" && /\bheuteIso\(/.test(q)) {
      assert.match(q, /import\s*\{[^}]*\bheuteIso\b[^}]*\}\s*from\s*"\.\/pruefungen\.js"/, `${d} importiert heuteIso`);
    }
  }
});

test("text() schützt vor HTML, heuteIso() liefert das Datum JJJJ-MM-TT", () => {
  assert.equal(text(`<a href="x">'&'</a>`), "&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;");
  assert.equal(text(null), "");
  assert.equal(text(0), "0");
  assert.match(heuteIso(), /^\d{4}-\d{2}-\d{2}$/);
});
