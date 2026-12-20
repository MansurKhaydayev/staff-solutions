// Erzeugt die Bilder für die öffentliche Startseite (app/bilder/*.jpg) aus erfundenen Demo-Daten, hell und dunkel.
// Aufruf: NODE_PATH=$(npm root -g) node tests/ui/demo_vorstellung.js app app/bilder
const { chromium, starteServer, neueSeite, anmelden, demoDaten, demoDaten: _d, ADRESSE } = require("./mock.js");
const { daten, rpcFuer } = require("./akte.test.js");
const { startDaten, startRpc } = require("./demo_startseite.js");
const { mappeStand } = require("./mappe.test.js");
const fs = require("fs");

const [APP = "app", OUT = "app/bilder"] = process.argv.slice(2);
const SKALA = 1.5;
const jpg = (p, name, farbe) => p.screenshot({ path: `${OUT}/${name}-${farbe === "light" ? "hell" : "dunkel"}.jpg`, type: "jpeg", quality: 78 });

// Eine erfundene, handschriftlich wirkende Unterschrift ins Feld zeichnen
async function unterschreiben(p) {
  const b = await p.$eval("#unterschrift-feld canvas", (c) => { const r = c.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
  const zug = async (punkte) => {
    await p.mouse.move(b.x + punkte[0][0] * b.w, b.y + punkte[0][1] * b.h);
    await p.mouse.down();
    for (const [x, y] of punkte.slice(1)) await p.mouse.move(b.x + x * b.w, b.y + y * b.h, { steps: 4 });
    await p.mouse.up();
  };
  // „A“ mit Schwung, dann „Berger“ als Schleifenlinie
  await zug([[.1, .75], [.16, .3], [.2, .2], [.24, .4], [.28, .72], [.2, .55], [.13, .55], [.3, .5]]);
  const linie = [];
  for (let i = 0; i <= 70; i++) {
    const t = i / 70;
    linie.push([.34 + t * .56 + Math.sin(t * 28) * .018, .58 - Math.abs(Math.sin(t * 14)) * .22 * (1 - t * .5) + t * .04]);
  }
  await zug(linie);
  await zug([[.3, .82], [.6, .78], [.9, .8]]);
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const server = await starteServer(APP);
  const browser = await chromium.launch();
  try {
    for (const farbe of ["light", "dark"]) {
      // Startseite mit Kennzahlen und Mitarbeiterliste (Admin)
      const d = startDaten(demoDaten);
      const p = await neueSeite(browser, d, { rpc: startRpc(d), groesse: { width: 1280, height: 820 }, skala: SKALA });
      await p.emulateMedia({ colorScheme: farbe });
      await anmelden(p, "admin@demo.invalid");
      await p.evaluate(() => { location.hash = "#start"; });
      await p.waitForTimeout(1000);
      // Für das Bild oben: die Kennzahlen zuerst (der Teil „Was ansteht“ kommt im Bild der Liste vor)
      await p.addStyleTag({ content: "#start-inhalt > section:first-child { display: none !important; }" });
      await p.waitForTimeout(200);
      await jpg(p, "start", farbe);
      await p.setViewportSize({ width: 1180, height: 820 });
      await p.evaluate(() => { location.hash = "#mitarbeiter"; });
      await p.waitForTimeout(1000);
      await jpg(p, "team", farbe);
      await p.close();

      // Personalakte (Personalbüro)
      const a = daten();
      const q = await neueSeite(browser, a, { rpc: rpcFuer(a), groesse: { width: 1180, height: 820 }, skala: SKALA });
      await q.emulateMedia({ colorScheme: farbe });
      await anmelden(q, "hr@demo.invalid");
      await q.evaluate(() => { location.hash = "#akte/d1/uebersicht"; });
      await q.waitForTimeout(1000);
      await jpg(q, "akte", farbe);
      await q.close();

      // Unterschriftsmappe am Handy
      const m = mappeStand();
      const h = await neueSeite(browser, demoDaten(), { rpc: { mappe_inhalt: () => m.mappe(), mitarbeiter_verzeichnis: () => [] },
        groesse: { width: 390, height: 844 }, skala: SKALA, handy: true });
      await h.emulateMedia({ colorScheme: farbe });
      await anmelden(h, "sl@demo.invalid");
      await h.goto(`${ADRESSE}#mappe/d1`);
      await h.waitForSelector("#mappe-blatt h2");
      await h.check("#mappe-gelesen");
      await h.$eval("#unterschrift-feld", (el) => el.scrollIntoView({ block: "center" }));
      await h.waitForTimeout(300);
      await unterschreiben(h);
      await jpg(h, "mappe", farbe);
      await h.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
  console.log("Bilder in", OUT);
})();
