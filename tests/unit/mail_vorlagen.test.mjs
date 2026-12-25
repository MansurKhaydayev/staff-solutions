// Mail-Vorlagen für Supabase Auth: Link passt zur App, keine Angaben aus dem Formular, nichts Fremdes.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

for (const [datei, anker] of [["bestaetigung", "bestaetigen"], ["passwort", "passwort"]]) {
  test(`Vorlage ${datei}`, () => {
    const html = readFileSync(new URL(`../../supabase/templates/${datei}.html`, import.meta.url), "utf8");
    const link = `{{ .SiteURL }}/app.html#${anker}={{ .TokenHash }}`;
    assert.equal(html.split(`href="${link}"`).length - 1, 2, "Knopf und Link als Text führen zur App");
    assert.ok(html.includes(`>${link}</a>`), "Link ist auch zu lesen");
    assert.deepEqual([...new Set(html.match(/{{[^}]*}}/g))].sort(), ["{{ .SiteURL }}", "{{ .TokenHash }}"],
      "keine Angaben aus dem Formular (sonst könnte man fremde Texte an Dritte schicken)");
    assert.ok(!/<script|<img|<link|https?:|@import/i.test(html), "nichts von fremden Servern, keine Zählpixel");
    for (const t of ["1 Stunde", "Du bekommst diese E-Mail, weil", "/impressum.html", "/datenschutz.html", "nichts tun"]) assert.ok(html.includes(t), t);
    assert.match(readFileSync(new URL("../../app/zugang.js", import.meta.url), "utf8"), new RegExp(`#\\([^)]*${anker}`), "App kennt den Link");
  });
}
