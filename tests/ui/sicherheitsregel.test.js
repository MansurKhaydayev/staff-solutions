// Prüft zwei Stellen, die die Sicherheitsregel der Website (netlify.toml) früher gesperrt hat:
// 1. Balken in der Auswertung sind so lang wie ihr Anteil.
// 2. Enter in der Organigramm-Suche und in der Auswahl der Auswertung lädt die Seite nicht neu.
// Nur erfundene Demo-Daten. Aufruf: NODE_PATH=$(npm root -g) node tests/ui/sicherheitsregel.test.js app /tmp/ui
const { chromium, demoDaten, starteServer, neueSeite, anmelden, pruefer } = require("./mock.js");
const { startDaten, startRpc } = require("./demo_startseite.js");

const [APP = "app"] = process.argv.slice(2);
const { pruefe, ende } = pruefer();

(async () => {
  const server = await starteServer(APP);
  const browser = await chromium.launch();
  try {
    const d = startDaten(demoDaten);
    // Zwölf Arbeitsorte: Ab dem neunten fasst die Auswertung sie zu „Sonstige“ zusammen
    for (let i = 5; i <= 12; i++) d.standort.push({ ...d.standort[0], id: `s${i}`, name: `Ort ${i}` });
    d.belegschaft.forEach((z, i) => { z.standort_id = `s${(i % 12) + 1}`; });
    const p = await neueSeite(browser, d, { rpc: startRpc(d) });
    let geladen = 0;
    p.on("load", () => { geladen++; });
    await anmelden(p, "admin@demo.invalid");

    await p.evaluate(() => { location.hash = "#auswertung"; });
    await p.waitForSelector(".v-balken span");
    const figuren = await p.evaluate(() => [...document.querySelectorAll(".verteilung")].map((f) => [...f.querySelectorAll("li")].map((li) => ({
      zahl: parseInt(li.querySelector(".v-zahl").textContent, 10),
      name: li.querySelector(".v-name").textContent,
      links: li.querySelector(".v-balken").getBoundingClientRect().left,
      spur: li.querySelector(".v-balken").getBoundingClientRect().width,
      balken: li.querySelector(".v-balken span").getBoundingClientRect().width,
    }))));
    pruefe(figuren.length === 3 && figuren.some((f) => new Set(f.map((b) => b.zahl)).size > 1), "Auswertung zeigt drei Verteilungen mit verschiedenen Zahlen");
    const orte = figuren[0], sonstige = orte.find((b) => b.name === "Sonstige");
    pruefe(sonstige && sonstige.zahl > orte[0].zahl, "Probe enthält „Sonstige“, größer als der größte einzelne Ort");
    const falsch = figuren.flatMap((f) => { const max = Math.max(...f.map((b) => b.zahl));
      return f.filter((b) => Math.abs(b.balken / b.spur - Math.max(0.02, b.zahl / max)) > 0.01); });
    pruefe(falsch.length === 0, `Balken sind so lang wie ihr Anteil ${JSON.stringify(falsch.slice(0, 2))}`);
    const ungleich = figuren.flatMap((f) => f.filter((b) => Math.abs(b.spur - f[0].spur) > 0.5 || Math.abs(b.links - f[0].links) > 0.5));
    pruefe(ungleich.length === 0, `Alle Balken einer Karte beginnen gleich und haben denselben Maßstab ${JSON.stringify(ungleich.slice(0, 1))}`);

    const vorher = geladen;
    await p.evaluate(() => document.querySelector("#aw-steuerung").requestSubmit());
    await p.waitForTimeout(400);
    pruefe(geladen === vorher, "Auswertung: Absenden der Auswahl lädt die Seite nicht neu");

    await p.evaluate(() => { location.hash = "#organigramm"; });
    await p.waitForSelector("#organigramm-suche", { state: "visible" });
    await p.fill("#organigramm-suche", "Leoben");
    await p.press("#organigramm-suche", "Enter");
    await p.waitForTimeout(400);
    pruefe(geladen === vorher, "Organigramm: Enter in der Suche lädt die Seite nicht neu");
    pruefe(await p.inputValue("#organigramm-suche") === "Leoben", "Organigramm: Suchwort bleibt nach Enter stehen");
    pruefe(p.jsFehler.length === 0, `Keine Fehler und nichts gesperrt ${p.jsFehler.slice(0, 2).join(" | ")}`);
  } finally {
    await browser.close();
    server.close();
  }
  ende("Auswertung und Organigramm funktionieren mit der Sicherheitsregel.");
})();
