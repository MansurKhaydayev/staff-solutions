// Dienstzettel: Eine Fehlermeldung unter einem Feld darf nichts verschieben (Fund von Mansur: Namen eingeben,
// wieder löschen, Meldung erscheint, und fast die ganze Seite rutscht nach unten). Außerdem: Bei vielen
// und langen Meldungen bleiben die Felder jeder Zeile bündig, und keine Meldung liegt über einem anderen Element.
// Aufruf: NODE_PATH=$(npm root -g) node tests/ui/dienstzettel_meldungen.test.js app /tmp/ui
const { chromium, demoDaten, starteServer, neueSeite, anmelden, pruefer, ADRESSE } = require("./mock.js");

const [APP = "app"] = process.argv.slice(2);
const { pruefe, ende } = pruefer();
const GROESSEN = { buero: [1280, 860], "ipad-hoch": [820, 1100], "ipad-quer": [1180, 820], handy: [390, 844] };

// Lage aller sichtbaren Eingabefelder auf der Seite (auf ganze Pixel; die rechte Spalte klebt beim Scrollen und zählt nicht)
const lage = (page) => page.evaluate(() => {
  const o = {};
  document.querySelectorAll("#dienstzettel input, #dienstzettel select").forEach((e, i) => {
    if (!e.offsetParent) return;
    const r = e.getBoundingClientRect();
    o[e.name || e.className || i] = `${Math.round(r.left)},${Math.round(r.top + scrollY)}`;
  });
  return o;
});

(async () => {
  const server = await starteServer(APP);
  const browser = await chromium.launch();
  try {
    for (const [name, [w, h]] of Object.entries(GROESSEN)) {
      const page = await neueSeite(browser, demoDaten(), { groesse: { width: w, height: h } });
      await anmelden(page, "hr@demo.invalid");
      await page.goto(`${ADRESSE}#erfassen`);
      await page.waitForSelector("#seite-erfassen:not([hidden])");

      for (const feld of ["vorname", "nachname", "plz"]) {
        const vorher = await lage(page);
        await page.fill(`[name="${feld}"]`, "Anna");
        await page.fill(`[name="${feld}"]`, "");
        await page.locator(`[name="${feld}"]`).blur();
        await page.waitForTimeout(50);
        const meldung = await page.textContent(`#fehler-${feld}`);
        const nachher = await lage(page);
        const verschoben = Object.keys(vorher).filter((k) => vorher[k] !== nachher[k]);
        pruefe(meldung.trim().length > 0, `${name}: Meldung bei leerem Feld ${feld} sichtbar`);
        pruefe(!verschoben.length, `${name}: Meldung bei ${feld} verschiebt nichts${verschoben.length ? ` (${verschoben.join(", ")})` : ""}`);
      }
      if (name === "buero") {
        // Vorleseprogramm: Feldname nur „Vorname“, die Meldung kommt einmal über die Beschreibung (nicht doppelt)
        pruefe((await page.getByRole("textbox", { name: "Vorname", exact: true }).count()) === 1, "Feldname bleibt „Vorname“ trotz Meldung im label");
        pruefe(await page.$eval('[name="vorname"]', (e) => e.getAttribute("aria-invalid") === "true"
          && document.getElementById(e.getAttribute("aria-describedby"))?.id === "fehler-vorname"), "Meldung über aria-describedby verknüpft");
      }

      // Alle Meldungen auf einmal, dazu zwei lange
      await page.selectOption('[name="beschaeftigungsart"]', "vollzeit");
      await page.fill('[name="wochenstunden"]', "20");
      await page.fill('[name="arbeitstage"]', "9");
      await page.click("#speichern");
      await page.waitForTimeout(100);
      const v = await page.evaluate(() => {
        const fehler = [];
        for (const reihe of document.querySelectorAll("#dienstzettel .reihe")) {
          const zeilen = {};
          for (const e of reihe.querySelectorAll("input, select")) {
            if (!e.offsetParent) continue;
            const r = e.getBoundingClientRect();
            (zeilen[Math.round(r.top / 30)] ||= []).push(r.bottom);
          }
          for (const l of Object.values(zeilen)) if (Math.max(...l) - Math.min(...l) > 1) fehler.push("Felder einer Zeile nicht bündig");
        }
        const andere = [...document.querySelectorAll("#dienstzettel :is(input, select, .feld > span, .ankreuzen, .einleitung, legend, .rechnung)")]
          .filter((e) => e.offsetParent);
        for (const m of document.querySelectorAll("#dienstzettel .feld-fehler")) {
          if (!m.textContent) continue;
          const a = m.getBoundingClientRect();
          for (const o of andere) {
            const b = o.getBoundingClientRect();
            if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) {
              fehler.push(`${m.id} liegt über ${o.name || o.textContent.trim().slice(0, 25)}`);
            }
          }
          if (a.bottom > m.closest("fieldset").getBoundingClientRect().bottom) fehler.push(`${m.id} ragt aus der Karte`);
        }
        return fehler;
      });
      pruefe(!v.length, `${name}: alle Meldungen ohne Überlappung, Zeilen bündig${v.length ? ` (${v.join("; ")})` : ""}`);
      pruefe(!page.jsFehler.length, `${name}: keine JS-Fehler ${page.jsFehler.join(" ")}`);
      await page.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
  ende("Dienstzettel-Meldungen verschieben nichts.");
})();
