// Erzeugt die Bilder für die öffentliche Startseite (app/bilder/*.jpg) aus erfundenen Demo-Daten, hell und dunkel.
// Aufruf: NODE_PATH=$(npm root -g) node tests/ui/demo_vorstellung.js app app/bilder
const { chromium, starteServer, neueSeite, anmelden, demoDaten: testDaten, ADRESSE } = require("./mock.js");
const { daten, rpcFuer } = require("./akte.test.js");
const { startDaten, startRpc } = require("./demo_startseite.js");
const { mappeStand } = require("./mappe.test.js");
const fs = require("fs");
process.env.LANGUAGE = "de";   // Datumsfelder im Bild auf Deutsch (tt.mm.jjjj)
const { execFileSync } = require("child_process");

const [APP = "app", OUT = "app/bilder"] = process.argv.slice(2);
const SKALA = 1.5;
const jpg = (p, name, farbe) => p.screenshot({ path: `${OUT}/${name}-${farbe === "light" ? "hell" : "dunkel"}.jpg`, type: "jpeg", quality: 78 });

// Branchenneutrale Namen nur für die Bilder (Entscheidung 22.12.2026). Die Testdaten in mock.js bleiben, wie sie sind.
const NEUTRAL = [
  [/DemoFit (Holding|Steiermark|Wien) GmbH/g, "Muster $1 GmbH"], [/DemoFit /g, "Filiale "], [/@demo\.invalid/g, ".berger@muster.example"],
  [/Studioleitung/g, "Filialleitung"], [/Studios/g, "Filialen"], [/Studio/g, "Filiale"], [/Servicekraft/g, "Kundenservice"],
  [/Einverständnis Stundenaufzeichnung/g, "Kenntnisnahme Arbeitszeitaufzeichnung"], [/^Demo$/, "Muster Gruppe"],
];
function neutral(w) {
  if (typeof w === "string") return NEUTRAL.reduce((t, [alt, neu]) => t.replace(alt, neu), w);
  if (Array.isArray(w)) return w.map(neutral);
  if (w && typeof w === "object") return Object.fromEntries(Object.entries(w).map(([k, v]) => [k, neutral(v)]));
  return w;
}

// Ausschnitt für die Karten unter „Funktionen“: Der Bereich füllt das Bild bis zum Rand (keine runden Ecken im Bild)
async function ausschnitt(p, sel, name, farbe, { breite, hoehe, weg }) {
  await p.$$eval(weg, (e) => e.forEach((x) => { x.style.visibility = "hidden"; }));   // Nachbarn, die ins Bild ragen würden
  const kiste = await p.locator(sel).first().evaluate((el, w) => {
    el.style.cssText += `;border:0;border-radius:0;box-shadow:none;width:${w}px;max-width:none`;
    el.scrollIntoView({ block: "start", behavior: "instant" });
    const r = el.getBoundingClientRect();
    return { x: r.x, y: r.y };
  }, breite);
  await p.mouse.move(0, 0);
  await p.waitForTimeout(300);
  await p.screenshot({ path: `${OUT}/${name}-${farbe === "light" ? "hell" : "dunkel"}.jpg`, type: "jpeg", quality: 82,
    clip: { x: kiste.x, y: kiste.y, width: breite, height: hoehe } });
}

const demoDaten = () => neutral(testDaten());
// Auch die simulierten Antworten der Datenbank neutral ausgeben
const neutralRpc = (rpc) => Object.fromEntries(Object.entries(rpc).map(([k, f]) => [k, async (...a) => neutral(await f(...a))]));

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

// Unten in der Seitenleiste steht sonst die Test-Adresse (admin@demo.invalid): ein erfundener Name wirkt echter
async function vorzeigeName(p, name) {
  await p.evaluate((n) => { const w = document.querySelector("#wer"); w.textContent = w.textContent.replace(/^[^,]+/, n); }, name);
}

// Zusätzlich als WebP (kleiner); die Startseite nimmt WebP und fällt sonst auf JPG zurück. Braucht python3 mit Pillow.
function alsWebp() {
  const jpgs = fs.readdirSync(OUT).filter((f) => f.endsWith(".jpg")).map((f) => `${OUT}/${f}`);
  try {
    execFileSync("python3", ["-I", "-c",
      "import sys\nfrom PIL import Image\nfor p in sys.argv[1:]: Image.open(p).save(p[:-4] + '.webp', 'WEBP', quality=80, method=6)", ...jpgs]);
    console.log("WebP erzeugt");
  } catch (e) {
    console.log("WebP nicht erzeugt (python3 mit Pillow fehlt):", e.message.split("\n")[0]);
  }
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const server = await starteServer(APP);
  const browser = await chromium.launch();
  try {
    for (const farbe of ["light", "dark"]) {
      // Startseite mit Kennzahlen und Mitarbeiterliste (Admin)
      const d = startDaten(demoDaten);
      // Für die Bilder die echten Rollennamen (Admin, Personalbüro …) statt der Schlüssel
      const namen = Object.fromEntries(demoDaten().rollen_recht.map((r) => [r.rolle, r.bezeichnung]));
      d.rollen_recht.forEach((r) => { r.bezeichnung = namen[r.rolle] || r.bezeichnung; });
      // Glaubwürdige, erfundene Kontakte (Domain .example ist für Beispiele reserviert)
      const klein = (t) => String(t).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/ı/g, "i").replace(/[^a-z]/g, "");
      d.belegschaft.forEach((z, i) => {
        z.email = `${klein(z.vorname)}.${klein(z.nachname)}@muster.example`;
        z.telefon = `+43 6${60 + (i % 9)} ${String(1000000 + ((i * 7919) % 8999999)).replace(/(\d{3})(\d{4})/, "$1 $2")}`;
      });
      const p = await neueSeite(browser, d, { rpc: neutralRpc(startRpc(d)), groesse: { width: 1280, height: 820 }, skala: SKALA });
      await p.emulateMedia({ colorScheme: farbe });
      await anmelden(p, "admin@demo.invalid");
      await vorzeigeName(p, "Petra Lang");
      // Für das Bild oben: die Auswertung mit Kennzahlen und Diagrammen
      await p.evaluate(() => { location.hash = "#auswertung"; });
      await p.waitForTimeout(1200);
      await jpg(p, "start", farbe);
      await p.setViewportSize({ width: 1440, height: 900 });   // Büro-Breite: Filter und Kontakte haben Platz
      await p.evaluate(() => { location.hash = "#mitarbeiter"; });
      await p.waitForSelector("#liste tr");
      await p.selectOption('#filter [name="sortierung"]', "befristung");   // zeigt oben die Verträge, die bald auslaufen
      await p.waitForTimeout(1000);
      await jpg(p, "team", farbe);
      await p.close();

      // Karte „Fristen und offene Punkte“ (eigene Seite, damit der kleine Ausschnitt scharf ist)
      const s = await neueSeite(browser, d, { rpc: neutralRpc(startRpc(d)), groesse: { width: 1280, height: 820 }, skala: 3 });
      await s.emulateMedia({ colorScheme: farbe });
      await anmelden(s, "admin@demo.invalid");
      await s.evaluate(() => { location.hash = "#start"; });
      await s.waitForSelector(".achtung-raster .achtung");
      await s.waitForTimeout(500);
      await ausschnitt(s, ".achtung-raster .achtung:has(h3:text('Noch nicht angemeldet'))", "fristen", farbe,
        { breite: 330, hoehe: 194, weg: ".achtung-raster .achtung ~ .achtung" });
      await s.close();

      // Personalakte (Personalbüro)
      const a = neutral(daten());
      const q = await neueSeite(browser, a, { rpc: neutralRpc(rpcFuer(a)), groesse: { width: 1180, height: 820 }, skala: SKALA });
      await q.emulateMedia({ colorScheme: farbe });
      await anmelden(q, "hr@demo.invalid");
      await vorzeigeName(q, "Sabine Gruber");
      await q.evaluate(() => { location.hash = "#akte/d1/uebersicht"; });
      await q.waitForTimeout(1000);
      await jpg(q, "akte", farbe);
      // Karte „Dienstzettel in Minuten“: Formular mit erfundenen Angaben
      await q.setViewportSize({ width: 1180, height: 1300 });
      await q.evaluate(() => { location.hash = "#erfassen"; });
      await q.waitForSelector("#dienstzettel fieldset");
      await q.selectOption('[name="funktion"]', { index: 2 });
      await q.selectOption('#dienstzettel [name="standort"]', { index: 1 });
      const beginn = new Date(Date.now() + 14 * 864e5).toISOString().slice(0, 10);
      for (const [n, w] of [["eintritt", beginn], ["wochenstunden", "25"], ["arbeitstage", "5"], ["vorname", "Lena"], ["nachname", "Hofer"],
        ["geburtsdatum", "1998-05-14"], ["strasse", "Hauptplatz 7"], ["plz", "8700"], ["ort", "Leoben"]]) await q.fill(`#dienstzettel [name="${n}"]`, w);
      await q.selectOption('[name="beschaeftigungsart"]', "teilzeit");
      await q.fill('#dienstzettel [name="wochenstunden"]', "25");
      await q.selectOption('[name="anrede"]', { index: 1 });
      await q.evaluate(() => {
        document.activeElement.blur();
        // Abschnitte ohne Lücke und Rahmen, damit der Ausschnitt wie ein durchgehendes Formular aussieht
        document.querySelector("#dienstzettel .formular").style.gap = "0";
        document.querySelectorAll("#dienstzettel fieldset").forEach((f) => { f.style.cssText += ";border:0;border-radius:0;box-shadow:none"; });
      });
      await ausschnitt(q, "#dienstzettel fieldset", "dienstzettel", farbe, { breite: 572, hoehe: 660, weg: "#dienstzettel .ableitung" });
      await q.close();

      // Unterschriftsmappe am Handy
      // Zweimal: ganzer Bildschirm für die Bühne, dann schärfer nur das Unterschriftsfeld für die Karte „Unterschreiben am iPad“
      for (const [name, skala] of [["mappe", SKALA], ["unterschrift", 2.5]]) {
        const m = mappeStand();
        const h = await neueSeite(browser, demoDaten(), { rpc: neutralRpc({ mappe_inhalt: () => m.mappe(), mitarbeiter_verzeichnis: () => [] }),
          groesse: { width: 390, height: 844 }, skala, handy: true });
        await h.emulateMedia({ colorScheme: farbe });
        await anmelden(h, "sl@demo.invalid");
        await h.goto(`${ADRESSE}#mappe/d1`);
        await h.waitForSelector("#mappe-blatt h2");
        await h.check("#mappe-gelesen");
        await h.$eval("#unterschrift-feld", (el) => el.scrollIntoView({ block: "center" }));
        await h.evaluate(() => { document.body.style.paddingBottom = "120px"; scrollBy({ top: 48, behavior: "instant" }); });   // oben am Handy keine halbe Zeile zeigen
        await h.waitForTimeout(300);
        await unterschreiben(h);
        if (name === "mappe") { await jpg(h, name, farbe); await h.close(); continue; }
        const feld = await h.$eval("#unterschrift-feld canvas", (c) => c.getBoundingClientRect().y);
        await h.screenshot({ path: `${OUT}/unterschrift-${farbe === "light" ? "hell" : "dunkel"}.jpg`, type: "jpeg", quality: 82,
          clip: { x: 0, y: feld - 40, width: 390, height: 300 } });
        await h.close();
      }
    }
  } finally {
    await browser.close();
    server.close();
  }
  alsWebp();
  console.log("Bilder in", OUT);
})();
