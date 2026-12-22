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
    const p = await neueSeite(browser, d, { rpc: startRpc(d) });
    let geladen = 0;
    p.on("load", () => { geladen++; });
    await anmelden(p, "admin@demo.invalid");

    await p.evaluate(() => { location.hash = "#auswertung"; });
    await p.waitForSelector(".v-balken span");
    const figuren = await p.evaluate(() => [...document.querySelectorAll(".verteilung")].map((f) => [...f.querySelectorAll("li")].map((li) => ({
      zahl: parseInt(li.querySelector(".v-zahl").textContent, 10),
      anteil: li.querySelector(".v-balken span").getBoundingClientRect().width / li.querySelector(".v-balken").getBoundingClientRect().width,
    }))));
    pruefe(figuren.length === 3 && figuren.some((f) => new Set(f.map((b) => b.zahl)).size > 1), "Auswertung zeigt drei Verteilungen mit verschiedenen Zahlen");
    // Der erste Eintrag füllt den Balken ganz; „Sonstige“ kann größer sein und endet dann am Rand
    const falsch = figuren.flatMap((f) => f.filter((b) => Math.abs(b.anteil - Math.min(1, Math.max(0.02, b.zahl / f[0].zahl))) > 0.01));
    pruefe(falsch.length === 0, `Balken sind so lang wie ihr Anteil ${JSON.stringify(falsch.slice(0, 2))}`);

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
