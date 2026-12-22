// Kleine Bedienhilfen: Reiter mit Randverlauf, Sprungleiste und große Kästchen in den Einstellungen,
// Geldbetrag mit Komma, Knopf „Neuer Mitarbeiter“ in der Liste. Nur erfundene Demo-Daten.
// Aufruf: NODE_PATH=$(npm root -g) node tests/ui/bedienung.test.js app /tmp/ui
const { chromium, starteServer, neueSeite, anmelden, pruefer } = require("./mock.js");
const { daten, rpcFuer } = require("./akte.test.js");

const [APP = "app"] = process.argv.slice(2);
const { pruefe, ende } = pruefer();

(async () => {
  const server = await starteServer(APP);
  const browser = await chromium.launch();
  try {
    // Akte am Handy: nicht alle Reiter passen, rechts ein Verlauf; aktiver Reiter sichtbar
    const d = daten();
    const p = await neueSeite(browser, d, { rpc: rpcFuer(d), groesse: { width: 390, height: 844 }, handy: true });
    await anmelden(p, "hr@demo.invalid");
    await p.evaluate(() => { location.hash = "#akte/d1/uebersicht"; });
    await p.waitForSelector("#akte-reiter a[aria-current]");
    await p.waitForTimeout(200);
    pruefe(await p.$eval("#akte-reiter", (e) => e.classList.contains("mehr-rechts") && !e.classList.contains("mehr-links")),
      "Handy: Reiter rechts mit Verlauf, solange weitere folgen");
    await p.evaluate(() => { location.hash = "#akte/d1/protokoll"; });
    await p.waitForSelector('#akte-reiter a[aria-current][href$="/protokoll"]');
    await p.waitForTimeout(200);
    const sicht = await p.$eval("#akte-reiter", (l) => {
      const a = l.querySelector("[aria-current]").getBoundingClientRect(), r = l.getBoundingClientRect();
      return a.left >= r.left - 1 && a.right <= r.right + 1 && l.classList.contains("mehr-links") && !l.classList.contains("mehr-rechts");
    });
    pruefe(sicht, "Handy: letzter Reiter wird beim Öffnen ganz sichtbar, Verlauf wechselt nach links");
    pruefe((await p.$("#liste-neu")) && !(await p.$eval("#liste-neu", (e) => e.hidden)), "Personalbüro: Knopf „Neuer Mitarbeiter“ über der Liste");
    pruefe(p.jsFehler.length === 0, `keine JS-Fehler (${p.jsFehler.join("; ")})`);
    await p.close();

    // Rolle ohne Anlegen-Recht sieht den Knopf nicht
    const v = daten();
    const pv = await neueSeite(browser, v, { rpc: rpcFuer(v) });
    await anmelden(pv, "verw@demo.invalid");
    pruefe(await pv.$eval("#liste-neu", (e) => e.hidden), "Verwaltung (darf nicht anlegen): kein Knopf „Neuer Mitarbeiter“");
    await pv.close();

    // Einstellungen am iPad hoch
    const e = daten();
    const a = await neueSeite(browser, e, { rpc: rpcFuer(e), groesse: { width: 820, height: 1180 }, handy: true });
    await anmelden(a, "admin@demo.invalid");
    await a.evaluate(() => { location.hash = "#einstellungen"; });
    await a.waitForSelector("#rechte input");
    await a.waitForTimeout(200);
    const sprung = await a.$$eval("#einstellungen-sprung a", (l) => l.map((x) => x.textContent));
    pruefe(!(await a.$eval("#einstellungen-sprung", (x) => x.hidden)) && sprung.includes("Wer sieht was") && sprung.includes("Regeln"),
      `Sprungleiste mit den Bereichen (${sprung.join(", ")})`);
    await a.click('#einstellungen-sprung a[data-ziel="einstellung-regeln"]');
    await a.waitForTimeout(800);
    pruefe(await a.evaluate(() => location.hash === "#einstellungen" && Math.abs(document.querySelector("#einstellung-regeln").getBoundingClientRect().top) < 80),
      "Sprung zu „Regeln“, Adresse bleibt");
    const zellen = await a.$$eval("#rechte .haken-zelle", (l) => l.map((x) => x.getBoundingClientRect()).filter((r) => r.width < 44 || r.height < 44).length);
    pruefe(zellen === 0, "Kästchen: ganze Zelle mindestens 44 × 44 px");
    const vorher = await a.$eval('#rechte [data-rolle="hr"][data-feld="sieht_kontakt"]', (x) => x.checked);
    const zelle = await a.$('#rechte [data-rolle="hr"][data-feld="sieht_kontakt"]');
    await zelle.scrollIntoViewIfNeeded();
    const box = await (await zelle.evaluateHandle((x) => x.closest(".haken-zelle"))).boundingBox();
    await a.mouse.click(box.x + 4, box.y + 4);   // Rand der Zelle, nicht das Kästchen selbst
    await a.waitForTimeout(400);
    const patch = a.anfragen.find((x) => x.methode === "PATCH" && x.pfad === "/rest/v1/rollen_recht");
    pruefe(patch && patch.body.sieht_kontakt === !vorher, "Klick auf den Zellenrand setzt das Häkchen und speichert");
    const fest = await a.evaluate(async () => {
      const r = document.querySelector("#einstellung-rechte .tabelle-rahmen");
      r.scrollLeft = 300; await new Promise((x) => setTimeout(x, 50));
      const th = document.querySelector('#rechte th[scope="row"]').getBoundingClientRect();
      return r.scrollLeft > 0 ? Math.abs(th.left - r.getBoundingClientRect().left) < 3 : null;
    });
    pruefe(fest !== false, `Rechte-Tabelle: erste Spalte bleibt beim seitlichen Wischen stehen${fest === null ? " (Tabelle passt ganz)" : ""}`);
    const rand = await a.evaluate(async () => {
      const r = document.querySelector("#einstellung-rechte .tabelle-rahmen");
      const th = document.querySelector('#rechte th[scope="row"]');
      const gewischt = { klasse: r.classList.contains("mehr-links"), farbe: getComputedStyle(th).backgroundColor };
      r.scrollLeft = 0; await new Promise((x) => setTimeout(x, 50));
      return { gewischt, links: r.classList.contains("mehr-links"), rechts: r.classList.contains("mehr-rechts"),
        passt: r.scrollWidth <= r.clientWidth + 2, farbe: getComputedStyle(th).backgroundColor };
    });
    pruefe(rand.passt || (rand.rechts && !rand.links), "Breite Tabelle: Verlauf rechts, solange Spalten folgen");
    pruefe(rand.passt || (rand.gewischt.klasse && rand.gewischt.farbe !== "rgba(0, 0, 0, 0)" && rand.farbe === "rgba(0, 0, 0, 0)"),
      `Feste Spalte erst nach dem Wischen deckend (${rand.gewischt.farbe} / ${rand.farbe})`);
    pruefe(await a.$eval("#einstellungen-status", (x) => { x.textContent = ""; return x.getBoundingClientRect().height === 0; }),
      "Kein leerer Platz unter der Sprungleiste");
    const pfeil = await a.$eval('#rechte select', (x) => parseFloat(getComputedStyle(x).paddingRight));
    pruefe(pfeil >= 32, `Auswahl in der Tabelle: Platz für den Pfeil (${pfeil} px)`);
    pruefe(await a.$$eval("#seite-einstellungen section.einstellung:not([hidden]) > .nach-oben a", (l) => l.length) >= 3,
      "Jeder Bereich endet mit „Nach oben zur Übersicht“");
    await a.click("#einstellung-rechte .nach-oben a");
    await a.waitForTimeout(800);
    pruefe(await a.evaluate(() => document.activeElement?.dataset.ziel === "einstellung-rechte"
      && document.querySelector("#einstellungen-sprung").getBoundingClientRect().top >= 0),
      "„Nach oben“ springt zur Sprungleiste, Fokus auf dem Bereich");
    pruefe(await a.$eval('#regeln [name="geringfuegig_grenze"]', (x) => x.value) === "551,10", "Geringfügigkeitsgrenze als 551,10 angezeigt");
    await a.fill('#regeln [name="tage_dazwischen_vor"]', "0");   // in den Testdaten leer, sonst sperrt der Browser das Speichern
    await a.fill('#regeln [name="tage_dazwischen_nach"]', "1");
    await a.fill('#regeln [name="geringfuegig_grenze"]', "560.5");
    await a.click('#regeln button[type="submit"]');
    await a.waitForTimeout(400);
    const regel = a.anfragen.filter((x) => x.methode === "PATCH" && x.pfad === "/rest/v1/organisation").pop();
    pruefe(regel && regel.body.geringfuegig_grenze === 560.5, "Eingabe mit Punkt wird als 560,50 gespeichert");
    await a.fill('#regeln [name="geringfuegig_grenze"]', "561,25");
    await a.click('#regeln button[type="submit"]');
    await a.waitForTimeout(400);
    const regel2 = a.anfragen.filter((x) => x.methode === "PATCH" && x.pfad === "/rest/v1/organisation").pop();
    pruefe(regel2 && regel2.body.geringfuegig_grenze === 561.25, "Eingabe mit Komma wird gespeichert");
    const anzahl = a.anfragen.filter((x) => x.methode === "PATCH" && x.pfad === "/rest/v1/organisation").length;
    await a.fill('#regeln [name="geringfuegig_grenze"]', "viel");
    await a.click('#regeln button[type="submit"]');
    await a.waitForTimeout(300);
    pruefe(a.anfragen.filter((x) => x.methode === "PATCH" && x.pfad === "/rest/v1/organisation").length === anzahl
      && (await a.textContent("#einstellungen-status")).includes("551,10"), "unlesbarer Betrag: nichts gespeichert, klarer Hinweis");
    pruefe(a.jsFehler.length === 0, `keine JS-Fehler (${a.jsFehler.join("; ")})`);
    await a.close();
  } finally {
    await browser.close();
    server.close();
  }
  ende("Bedienhilfen in Ordnung");
})();
