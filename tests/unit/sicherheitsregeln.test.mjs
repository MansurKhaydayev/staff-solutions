// Sicherheits-Einstellungen der Website (netlify.toml). Die Browser-Tests laden dieselbe
// Content-Security-Policy (tests/ui/mock.js) und zeigen, dass die App damit weiter läuft.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const toml = readFileSync(new URL("../../netlify.toml", import.meta.url), "utf8");
const csp = toml.match(/Content-Security-Policy = "([^"]+)"/)[1];
const regeln = Object.fromEntries(csp.split(";").map((r) => r.trim().split(/\s+/)).map(([k, ...w]) => [k, w.join(" ")]));

test("CSP sperrt Plugins, fremde <base> und fremde Formular-Ziele", () => {
  assert.equal(regeln["object-src"], "'none'");
  assert.equal(regeln["base-uri"], "'self'");
  assert.equal(regeln["form-action"], "'self'");
  assert.equal(regeln["frame-ancestors"], "'none'");
  assert.equal(regeln["default-src"], "'self'");
});

test("CSP lässt zu, was die App braucht", () => {
  assert.match(regeln["connect-src"], /https:\/\/dzvalpnptlbrogfkunbr\.supabase\.co/, "Supabase und Edge Functions");
  assert.match(regeln["img-src"], /data:/, "Unterschrift als Bild (data:)");
  assert.equal(regeln["font-src"], "'self'", "Schrift vom eigenen Server");
  assert.ok(!/unsafe-inline|unsafe-eval/.test(csp), "kein unsicheres Inline-Skript");
});

test("Permissions-Policy schaltet Kamera, Mikrofon, Standort und Bezahlen ab", () => {
  const pp = toml.match(/Permissions-Policy = "([^"]+)"/)?.[1] || "";
  for (const f of ["camera", "microphone", "geolocation", "payment"]) assert.match(pp, new RegExp(`${f}=\\(\\)`), f);
});

test("Kein Formular der App sendet an eine fremde Adresse", () => {
  for (const d of ["index.html", "app.html", "impressum.html", "datenschutz.html"]) {
    const html = readFileSync(new URL(`../../app/${d}`, import.meta.url), "utf8");
    assert.ok(!/<form[^>]*\baction=/i.test(html), `${d}: Formular ohne fremdes Ziel`);
  }
});
