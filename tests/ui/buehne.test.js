// Browser-Test der 3D-Bühne und der Effekte auf der öffentlichen Startseite.
// Aufruf: NODE_PATH=$(npm root -g) node tests/ui/buehne.test.js app /tmp/ui
const fs = require("fs");
const { chromium, demoDaten, starteServer, neueSeite, pruefer, WURZEL } = require("./mock.js");

const [APP = "app", OUT = "/tmp/ui"] = process.argv.slice(2);
const { pruefe, ende } = pruefer();
fs.mkdirSync(OUT, { recursive: true });

const NAMEN = ["start", "akte", "mappe", "team"];
const BUERO = { width: 1440, height: 900 };
const GROESSEN = { handy: { width: 390, height: 844 }, "iPad hoch": { width: 820, height: 1180 }, "iPad quer": { width: 1180, height: 820 }, buero: BUERO };

const oeffnen = async (browser, optionen = {}, medien = {}) => {
  const p = await neueSeite(browser, demoDaten(), { groesse: BUERO, ...optionen });
  p.setDefaultTimeout(15000);
  await p.emulateMedia(medien);
  await p.goto(WURZEL);
  await p.waitForSelector(".v-wand", { state: "attached" });
  return p;
};
// Warten, bis die Bühne ruht: genau eine Ansicht da, und das Gerät bewegt sich nicht mehr
const ruhe = async (p, name) => {
  await p.evaluate(() => { window.pruefLage = { lage: "", seit: 0 }; });   // neu messen, nicht den Stand von vorhin nehmen
  await p.waitForFunction((n) => {
    const da = [...document.querySelectorAll(".v-ansicht:not([hidden])")];
    const lage = da.map((a) => a.querySelector(".v-dreh").style.transform + a.querySelector(".v-flug").style.transform + a.style.transform).join();
    const w = window.pruefLage;
    if (w.lage !== lage) { w.lage = lage; w.seit = performance.now(); return false; }
    return da.length === 1 && (!n || da[0].dataset.ansicht === n) && performance.now() - w.seit > 400;
  }, name, { timeout: 20000 });
};
const stand = (p) => p.evaluate(() => ({
  gewaehlt: [...document.querySelectorAll('.v-wahl[aria-selected="true"]')].map((t) => t.id.replace("wahl-", "")).join(),
  da: [...document.querySelectorAll(".v-ansicht:not([hidden])")].map((a) => a.dataset.ansicht).join(),
  tab: [...document.querySelectorAll('.v-wahl[tabindex="0"], .v-wahl:not([tabindex])')].length,
}));
const gier = (p) => p.$eval(".v-ansicht:not([hidden]) .v-dreh", (e) => parseFloat(e.style.transform.match(/rotateY\(([-\d.]+)/)[1]));

async function teilWechsel(browser) {
  console.log("\n# Ansichten wechseln");
  const p = await oeffnen(browser);
  await ruhe(p, "start");
  pruefe(await p.$$eval(".v-ansicht[hidden] .v-schirm img", (b) => b.length === 3 && b.every((i) => i.loading === "lazy" && !i.complete)), "nur das erste Bild wird sofort geladen");
  for (const n of ["akte", "mappe", "team", "start"]) {
    await p.click(`#wahl-${n}`);
    await ruhe(p, n);
    const s = await stand(p);
    pruefe(s.gewaehlt === n && s.da === n && s.tab === 1, `Klick auf „${n}“: Ansicht und Auswahl stimmen (${JSON.stringify(s)})`);
    pruefe(await p.$eval(`#ansicht-${n} .v-schirm img`, (i) => i.naturalWidth > 0), `„${n}“: Bild geladen`);
  }
  await p.click("#ansicht-weiter"); await ruhe(p, "akte");
  await p.click("#ansicht-zurueck"); await ruhe(p, "start");
  await p.click("#ansicht-zurueck"); await ruhe(p, "team");
  pruefe((await stand(p)).gewaehlt === "team", "Pfeile: weiter, zurück und vom ersten zum letzten");
  await p.focus("#wahl-team");
  await p.keyboard.press("ArrowRight"); await ruhe(p, "start");
  await p.keyboard.press("End"); await ruhe(p, "team");
  await p.keyboard.press("ArrowLeft"); await ruhe(p, "mappe");
  pruefe(await p.evaluate(() => document.activeElement.id) === "wahl-mappe", "Tastatur: Pfeiltasten und Ende, Fokus wandert mit");
  // schnelle Klicks mitten in der Bewegung
  await p.evaluate(async () => {
    const warte = (ms) => new Promise((r) => setTimeout(r, ms));
    for (const [id, ms] of [["wahl-start", 60], ["wahl-team", 90], ["ansicht-weiter", 40], ["ansicht-weiter", 0], ["wahl-mappe", 150], ["wahl-start", 30], ["wahl-akte", 0]]) {
      document.getElementById(id).click(); await warte(ms);
    }
  });
  await ruhe(p, "akte");
  const s = await stand(p);
  pruefe(s.gewaehlt === "akte" && s.da === "akte", `schnelle Klicks enden bei der letzten Wahl (${JSON.stringify(s)})`);
  pruefe(await p.$eval("#ansicht-akte", (e) => !e.inert && e.style.opacity === "1"), "Ansicht nach schnellen Klicks voll sichtbar und bedienbar");
  // ruht die Bühne, läuft keine Bildschleife weiter
  const bilder = await p.evaluate(async () => {
    let n = 0; const alt = window.requestAnimationFrame;
    window.requestAnimationFrame = (f) => { n++; return alt(f); };
    await new Promise((r) => setTimeout(r, 600));
    window.requestAnimationFrame = alt; return n;
  });
  pruefe(bilder === 0, `in Ruhe läuft keine Bildschleife (${bilder})`);
  pruefe(p.jsFehler.length === 0, `keine JS-Fehler (${p.jsFehler.join("; ")})`);
  await p.close();

  // Ein Bild, das nicht lädt, hält den Wechsel nicht auf
  const q = await neueSeite(browser, demoDaten(), { groesse: BUERO });
  await q.route("**/bilder/team-*", () => {});     // nie eine Antwort
  await q.goto(WURZEL);
  await q.waitForSelector(".v-wand", { state: "attached" });
  await q.click("#wahl-team");
  await ruhe(q, "team");
  pruefe((await stand(q)).da === "team", "Bild lädt nicht: Wechsel klappt trotzdem");
  await q.close();
}

async function teilDrehen(browser) {
  console.log("\n# Drehen und 3D-Ansicht");
  const p = await oeffnen(browser, {}, { colorScheme: "light" });
  await ruhe(p, "start");
  const b = await p.$eval(".v-szene", (e) => { const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
  await p.mouse.move(b.x, b.y);
  await ruhe(p);
  const vorher = await gier(p);
  await p.mouse.down();
  await p.mouse.move(b.x + 200, b.y, { steps: 8 });
  await p.waitForTimeout(200);
  await p.mouse.up();
  await ruhe(p);
  pruefe((await gier(p)) - vorher > 50, `Ziehen mit der Maus dreht das Gerät (${vorher} → ${await gier(p)})`);
  pruefe(await p.$eval(".v-szene", (e) => getComputedStyle(e).touchAction === "pan-y pinch-zoom"), "am Handy bleibt senkrechtes Wischen das Scrollen");

  await p.focus("#drei-d-oeffnen");
  await p.keyboard.press("Enter");
  await p.waitForSelector(".v-steuerung:not([hidden])");
  await ruhe(p);
  pruefe(await p.evaluate(() => document.activeElement.id) === "drei-d-schliessen", "3D-Ansicht: Fokus auf „Schließen“");
  pruefe(await p.$eval(".v-held-text", (e) => e.inert) && await p.$eval(".v-auswahl", (e) => e.inert), "3D-Ansicht: ausgeblendete Teile sind nicht erreichbar");
  const g = await p.$$eval("#ansicht-start .v-platte > .v-vorne", (t) => {   // Deckel und Unterteil zusammen
    const r = t.map((e) => e.getBoundingClientRect());
    return (Math.min(...r.map((x) => x.left)) + Math.max(...r.map((x) => x.right))) / 2;
  });
  pruefe(Math.abs(g - 720) < 130, `3D-Ansicht: Gerät in der Mitte (${Math.round(g)} von 720)`);
  const a = await gier(p);
  await p.click("#drehen-rechts"); await ruhe(p);
  const c = await gier(p);
  await p.click("#drehen-links"); await p.click("#drehen-links"); await ruhe(p);
  const d = await gier(p);
  pruefe(c - a > 35 && c - d > 80, `Knöpfe drehen nach rechts und links (${a}, ${c}, ${d})`);

  const quelle = () => p.$eval("#ansicht-start .v-schirm img", (i) => i.currentSrc.split("/").pop());
  const hell = await quelle();
  await p.click("#schirm-farbe");
  await p.waitForFunction(() => document.querySelector("#ansicht-start .v-schirm img").currentSrc.includes("dunkel"));
  pruefe(hell.includes("hell") && (await p.textContent("#schirm-farbe")).includes("Bildschirm hell"), "Bildschirm auf dunkel umgeschaltet, Knopf bietet jetzt hell an");
  await p.click("#schirm-farbe");
  await p.waitForFunction(() => document.querySelector("#ansicht-start .v-schirm img").currentSrc.includes("hell"));
  pruefe(true, "und wieder auf hell");

  // Esc schließt zuerst das Demo-Fenster, erst danach die 3D-Ansicht
  await p.click(".v-leiste [data-demo]");
  await p.waitForSelector("#demo-dialog[open]");
  await p.keyboard.press("Escape");
  pruefe(!(await p.$("#demo-dialog[open]")) && await p.isVisible(".v-steuerung"), "Esc im Demo-Fenster lässt die 3D-Ansicht offen");
  await p.keyboard.press("Escape");
  await ruhe(p);
  pruefe(!(await p.isVisible(".v-steuerung")) && await p.evaluate(() => document.activeElement.id) === "drei-d-oeffnen", "Esc schließt, Fokus zurück auf „In 3D ansehen“");
  pruefe(!(await p.$eval(".v-held-text", (e) => e.inert)) && !(await p.$eval("#ansicht-start", (e) => e.style.getPropertyValue("--gross"))), "danach alles wie vorher");
  // Wechsel, während das Gerät noch aus der 3D-Ansicht zurückkommt
  await p.evaluate(() => { document.querySelector("#wahl-akte").click(); document.querySelector("#drei-d-oeffnen").click(); });
  await p.waitForSelector(".v-steuerung:not([hidden])");
  await p.evaluate(() => { document.querySelector("#drei-d-schliessen").click(); document.querySelector("#wahl-mappe").click(); });
  await ruhe(p, "mappe");
  pruefe(await p.$eval("#ansicht-akte", (e) => !e.style.getPropertyValue("--gross")) && await p.isVisible(".v-auswahl"), "3D und Wechsel durcheinander: endet sauber");
  pruefe(p.jsFehler.length === 0, `keine JS-Fehler (${p.jsFehler.join("; ")})`);
  await p.close();
}

// 3D-Ansicht auf kleinen, niedrigen und gedrehten Bildschirmen, dazu alles, was sie wieder verlässt
async function teilDreiD(browser) {
  console.log("\n# 3D-Ansicht: Platz, Drehen des Geräts, Verlassen");
  const lage = (p) => p.evaluate(() => {
    const plan = [...document.querySelectorAll(".v-ansicht:not([hidden]) .v-platte > .v-vorne")].map((e) => e.getBoundingClientRect());
    const knoepfe = [...document.querySelectorAll(".v-steuerung button")].map((e) => e.getBoundingClientRect());
    return { oben: Math.min(...plan.map((r) => r.top)), unten: Math.max(...plan.map((r) => r.bottom)),
      leiste: document.querySelector(".v-leiste").getBoundingClientRect().bottom,
      kOben: Math.min(...knoepfe.map((r) => r.top)), kUnten: Math.max(...knoepfe.map((r) => r.bottom)), hoehe: innerHeight };
  });
  const passt = (l) => l.oben > l.leiste - 12 && l.unten < l.kOben + 12 && l.kUnten <= l.hoehe;
  const auf = async (p) => { await p.locator("#drei-d-oeffnen").scrollIntoViewIfNeeded(); await p.click("#drei-d-oeffnen"); await p.waitForSelector(".v-steuerung:not([hidden])"); await ruhe(p); };
  for (const [wo, groesse] of [["Handy", { width: 390, height: 844 }], ["kleines Handy", { width: 375, height: 600 }], ["Handy quer", { width: 844, height: 390 }],
    ["Zoom 200 %", { width: 720, height: 450 }], ["großer Schirm", { width: 1920, height: 1300 }]]) {
    const p = await oeffnen(browser, { groesse, handy: groesse.width < 850 }, { reducedMotion: "reduce" });
    for (const n of NAMEN) {
      await p.evaluate((x) => document.querySelector(`#wahl-${x}`).click(), n);
      await ruhe(p, n);
      await auf(p);
      const l = await lage(p);
      pruefe(passt(l), `${wo}, ${n}: Gerät zwischen Leiste und Knöpfen (${JSON.stringify(l, (k, v) => (typeof v === "number" ? Math.round(v) : v))})`);
      if (n === "start") {
        await p.setViewportSize({ width: groesse.height, height: groesse.width });
        await ruhe(p);
        pruefe(passt(await lage(p)), `${wo}: passt auch nach dem Drehen des Bildschirms`);
        await p.setViewportSize(groesse);
        await ruhe(p);
      }
      await p.screenshot({ path: `${OUT}/buehne-3d-${wo.replace(/\W/g, "")}-${n}.png` });
      await p.keyboard.press("Escape");
      await ruhe(p);
    }
    pruefe(p.jsFehler.length === 0, `${wo}: keine JS-Fehler (${p.jsFehler.join("; ")})`);
    await p.close();
  }

  const p = await oeffnen(browser, { groesse: { width: 390, height: 844 }, handy: true });
  await ruhe(p, "start");
  await auf(p);
  await p.evaluate(() => document.querySelector(".v-leiste .v-marke").click());
  await p.waitForFunction(() => scrollY === 0 && !document.body.classList.contains("v-fest"));
  pruefe(await p.isVisible("h1") && !(await p.isVisible(".v-steuerung")), "Logo oben verlässt die 3D-Ansicht, Überschrift wieder da");
  await p.close();

  const q = await oeffnen(browser);
  await ruhe(q, "start");
  // Während das Bild noch lädt: erst 3D, dann noch eine andere Karte
  await q.evaluate(() => { document.querySelector("#wahl-akte").click(); document.querySelector("#drei-d-oeffnen").click(); document.querySelector("#wahl-mappe").click(); });
  await q.waitForSelector(".v-steuerung:not([hidden])");
  await ruhe(q, "mappe");
  pruefe(await q.$eval("#ansicht-mappe", (e) => e.style.getPropertyValue("--gross") !== ""), "Kartenwechsel beim Öffnen: das richtige Gerät steht groß in der Mitte");
  const vor = await gier(q);
  await q.keyboard.press("ArrowRight"); await ruhe(q);
  pruefe((await gier(q)) - vor > 10, "Pfeiltaste dreht das Gerät");
  await q.keyboard.press("Escape"); await ruhe(q);
  pruefe((await q.$$(".v-ansicht-text[inert]")).length === 0, "danach nichts mehr gesperrt");
  // Verdreht losgelassen: kommt von selbst zurück
  const start = await gier(q);
  const m = await q.$eval(".v-szene", (e) => { const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
  await q.mouse.move(m.x, m.y); await q.mouse.down(); await q.mouse.move(m.x + 220, m.y, { steps: 6 }); await q.mouse.up();
  await q.waitForTimeout(300); await q.mouse.down(); await q.mouse.up();   // ein bloßes Antippen danach darf das nicht verhindern
  await q.waitForTimeout(4500); await ruhe(q);
  pruefe(Math.abs(((await gier(q)) - start) % 360) < 12, `nach dem Ziehen zurück in die Ruhelage (${start} → ${await gier(q)})`);
  await q.close();

  // Bild lädt noch: Esc oder ein Link oben bricht das vorgemerkte Öffnen ab
  for (const abbruch of ["Esc", "Fragen"]) {
    const l = await neueSeite(browser, demoDaten(), { groesse: BUERO });
    await l.route("**/bilder/team-*", () => {});
    await l.goto(WURZEL);
    await l.waitForSelector(".v-wand", { state: "attached" });
    await l.click("#wahl-team"); await l.click("#drei-d-oeffnen");
    if (abbruch === "Esc") await l.keyboard.press("Escape"); else await l.click('.v-leiste a[href="#fragen"]');
    await l.waitForTimeout(2500);
    pruefe(!(await l.isVisible(".v-steuerung")) && !(await l.$(".v-fest")), `${abbruch} bricht das vorgemerkte Öffnen der 3D-Ansicht ab`);
    await l.close();
  }
}

async function teilGroessen(browser) {
  console.log("\n# Größen, hell und dunkel");
  for (const [name, groesse] of Object.entries(GROESSEN)) {
    for (const farbe of ["light", "dark"]) {
      const p = await oeffnen(browser, { groesse, handy: name !== "buero" }, { colorScheme: farbe, reducedMotion: "reduce" });
      const wo = `${name} ${farbe === "light" ? "hell" : "dunkel"}`;
      const breit = [];
      const klein = new Set();
      const messen = async (was) => {
        if (await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1 || window.scrollX !== 0)) breit.push(was);
        (await p.$$eval(".v-held button, .v-held a.knopf", (k) => k.filter((e) => e.offsetParent).map((e) => [e.id || e.textContent.trim(), e.getBoundingClientRect()])
          .filter(([, r]) => r.height < 47.9 || r.width < 47.9).map(([t]) => t))).forEach((t) => klein.add(t));
      };
      const unten = (sel) => p.$eval(sel, (e) => e.getBoundingClientRect().bottom);
      const hoehe = groesse.height;
      if (name === "buero" || name === "iPad quer") {
        pruefe(await unten("h1") < hoehe && await unten(".v-held-knoepfe") < hoehe && await unten(".v-auswahl") <= hoehe, `${wo}: Überschrift, Knöpfe und Auswahl ohne Scrollen sichtbar`);
      } else pruefe(await unten(".v-held .knopf-haupt") < hoehe, `${wo}: Überschrift und Haupt-Knopf ohne Scrollen sichtbar`);
      for (const n of NAMEN) { await p.evaluate((x) => document.querySelector(`#wahl-${x}`).click(), n); await ruhe(p, n); await messen(n); }
      await p.evaluate(() => document.querySelector("#drei-d-oeffnen").click());
      await p.waitForSelector(".v-steuerung:not([hidden])");
      await messen("3D");
      pruefe(breit.length === 0, `${wo}: kein seitliches Scrollen (${breit.join()})`);
      pruefe(klein.size === 0, `${wo}: Knöpfe mindestens 48 px (${[...klein].join()})`);
      pruefe(p.jsFehler.length === 0, `${wo}: keine JS-Fehler (${p.jsFehler.join("; ")})`);
      await p.close();
    }
  }
}

// Mit einem Satz ganz nach unten (Taste „Ende“, wiederhergestellte Stelle): Übersprungenes darf nicht unsichtbar bleiben
async function teilSprung(browser) {
  console.log("\n# Direkter Sprung nach unten");
  for (const [wo, groesse] of [["Büro", BUERO], ["Handy", GROESSEN.handy]]) {
    const p = await oeffnen(browser, { groesse });
    const vorher = (await p.$$(".v-kommt")).length;
    await p.evaluate(() => scrollTo({ top: document.body.scrollHeight, behavior: "instant" }));
    await p.waitForFunction(() => !document.querySelector(".v-kommt"), null, { timeout: 4000 }).catch(() => {});
    const rest = (await p.$$(".v-kommt")).length;
    pruefe(vorher > 5 && rest === 0, `${wo}: nach dem Sprung ist alles eingeblendet (${vorher} warteten, ${rest} noch versteckt)`);
    await p.close();
  }
}

async function teilRuhig(browser) {
  console.log("\n# Ruhiger Modus, ohne Skript, Scrollen");
  const p = await oeffnen(browser, {}, { reducedMotion: "reduce" });
  pruefe(await p.evaluate(() => document.getAnimations().length === 0), "ruhiger Modus: keine Animation, Deckel steht offen");
  pruefe((await p.$$(".v-kommt")).length === 0, "ruhiger Modus: beim Scrollen ist nichts versteckt");
  const vorher = await gier(p);
  await p.mouse.move(1300, 300); await p.waitForTimeout(200);
  pruefe((await gier(p)) === vorher, "ruhiger Modus: keine Neigung zur Maus");
  await p.click("#wahl-akte");
  await p.waitForFunction(() => document.querySelectorAll(".v-ansicht:not([hidden])").length === 1 && !document.querySelector("#ansicht-akte").hidden);
  pruefe(/translate3d\(0(\.0)?px, 0(px)?, 0(\.0)?px\)/.test(await p.$eval("#ansicht-akte .v-flug", (e) => e.style.transform)), "ruhiger Modus: Wechsel ist ein sofortiger Tausch");
  await p.click("#drei-d-oeffnen");
  await p.waitForSelector(".v-steuerung:not([hidden])");
  const a = await gier(p);
  await p.click("#drehen-rechts");
  await p.waitForTimeout(100);
  pruefe(Math.abs((await gier(p)) - a - 45) < 0.1, "ruhiger Modus: Drehen per Knopf geht, sofort");
  await p.close();

  const kontext = await browser.newContext({ javaScriptEnabled: false, viewport: BUERO });
  const o = await kontext.newPage();
  await o.goto(WURZEL);
  const zu = await o.$$eval(".v-abschnitt, .v-karte, .v-held-text, .v-liste li, .v-zeigen-bild, .v-schritte li", (t) => t.filter((e) => getComputedStyle(e).opacity !== "1" || !e.getBoundingClientRect().height).length);
  pruefe(zu === 0 && await o.isVisible("#ansicht-start .v-schirm img") && await o.isVisible("h1"), `ohne JavaScript ist alles sichtbar, die erste Ansicht steht da (${zu})`);
  pruefe(!(await o.isVisible(".v-auswahl")), "ohne JavaScript keine Knöpfe, die nichts tun");
  await o.screenshot({ path: `${OUT}/buehne-ohne-js.png` });
  await kontext.close();

  // Sprung zu einem Abschnitt und Drucken: nichts bleibt versteckt
  const s = await oeffnen(browser);
  pruefe((await s.$$(".v-kommt")).length > 5, "Abschnitte weiter unten warten auf das Hereinscrollen");
  await s.emulateMedia({ media: "print" });
  pruefe(await s.$$eval(".v-kommt", (t) => t.every((e) => getComputedStyle(e).opacity === "1")), "beim Drucken ist alles sichtbar");
  await s.emulateMedia({ media: "screen" });
  await s.click('.v-abschnitte a[href="#fragen"]');
  await s.waitForFunction(() => !document.querySelector("#fragen .v-kommt, #fragen.v-kommt"));
  await s.waitForFunction(() => getComputedStyle(document.querySelector("#fragen-titel")).opacity === "1");
  await s.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
  await s.evaluate(() => scrollTo({ top: document.body.scrollHeight, behavior: "instant" }));
  await s.waitForFunction(() => !document.querySelector(".v-kommt"));
  pruefe(true, "nach einem Sprung ist alles sichtbar, auch das Übersprungene");
  const anker = await s.$$eval('a[href^="#"]', (l) => [...new Set(l.map((x) => x.getAttribute("href")))]);
  pruefe(anker.every((x) => ["#inhalt", "#oben", "#funktionen", "#ablauf", "#sicherheit", "#fragen", "#demo"].includes(x)), `keine neuen Anker (${anker.join()})`);
  pruefe((await s.$$eval("img:not([src])", (l) => l.length)) === 0 && (await s.$$eval("body > dialog [style], header [style]", (l) => l.length)) === 0, "kein Bild ohne Quelle");
  pruefe(s.jsFehler.length === 0, `keine JS-Fehler (${s.jsFehler.join("; ")})`);
  await s.close();
}

(async () => {
  const server = await starteServer(APP);
  const browser = await chromium.launch();
  try {
    for (const teil of [teilWechsel, teilDrehen, teilDreiD, teilGroessen, teilSprung, teilRuhig]) await teil(browser);
  } catch (e) {
    pruefe(false, `Abbruch: ${e.message.split("\n").slice(0, 3).join(" | ")}`);
  } finally {
    await browser.close();
    server.close();
  }
  ende("Tests der 3D-Bühne bestanden");
})();
