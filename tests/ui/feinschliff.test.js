// Feinschliff der Oberfläche: Seitentitel, Fokus nach dem Seitenwechsel, Sprunglink, schmale Bildschirme, Kontrast,
// Randhinweis in „Anstellung & Verlauf“, freiwillige Unterlagen in der Mappe. Nur erfundene Demo-Daten.
// Aufruf: NODE_PATH=$(npm root -g) node tests/ui/feinschliff.test.js app /tmp/ui
const fs = require("fs");
const path = require("path");
const { chromium, demoDaten, starteServer, neueSeite, anmelden, pruefer, ADRESSE, WURZEL } = require("./mock.js");
const { daten, rpcFuer, kopfFuer } = require("./akte.test.js");
const { mappeStand } = require("./mappe.test.js");
const { startDaten, startRpc } = require("./demo_startseite.js");

const [APP = "app"] = process.argv.slice(2);
const { pruefe, ende } = pruefer();
const gehe = (p, adresse) => p.evaluate((a) => { location.hash = a; }, adresse);
const fokus = (p) => p.evaluate(() => { const e = document.activeElement; return `${e.tagName}:${e.tagName === "BODY" ? "" : e.textContent.trim()}`; });
const breite = (p) => p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
const alleEinstellungen = { analyse_rechte: () => [], offene_punkte: () => [], organigramm: () => [] };

async function teilSeitenwechsel(browser) {
  console.log("\n# Seitenwechsel: Titel, Fokus, Sprunglink");
  const d = daten();
  const p = await neueSeite(browser, d, { rpc: rpcFuer(d, { ...alleEinstellungen, mappe_inhalt: () => mappeStand().mappe() }) });
  await anmelden(p, "admin@demo.invalid");
  await p.waitForTimeout(300);
  pruefe(await p.title() === "Startseite · Staff-Solutions", "Startseite hat einen Titel");
  pruefe(!(await fokus(p)).startsWith("H1"), "beim ersten Laden wird kein Fokus gesetzt");

  for (const [adresse, titel, h1] of [["#mitarbeiter", "Mitarbeiter", "Mitarbeiter"], ["#erfassen", "Dienstzettel erfassen", "Dienstzettel erfassen"],
    ["#offen", "Offene Punkte", "Offene Punkte"], ["#organigramm", "Organigramm", "Organigramm"], ["#auswertung", "Auswertung", "Auswertung"],
    ["#einstellungen", "Einstellungen", "Einstellungen"], ["#akte/d1/uebersicht", "Personalakte", "Berger Anna"],
    ["#mappe/d1", "Unterschriftsmappe", "Unterschriftsmappe: Anna Berger"]]) {
    await gehe(p, adresse);
    await p.waitForFunction((t) => document.activeElement.tagName === "H1" && document.activeElement.textContent.trim() === t, h1).catch(() => {});
    pruefe(await p.title() === `${titel} · Staff-Solutions` && await fokus(p) === `H1:${h1}`,
      `${adresse}: Titel „${await p.title()}“ ohne Personennamen, Fokus auf „${await fokus(p)}“`);
  }
  const rahmen = await p.evaluate(() => { const c = getComputedStyle(document.activeElement); return `${c.outlineStyle} ${c.boxShadow}`; });
  pruefe(rahmen === "none none", `Überschrift ohne sichtbaren Rahmen (${rahmen})`);

  // Reiterwechsel in derselben Akte: Fokus bleibt, wo er ist, und springt nicht zur Überschrift
  await gehe(p, "#akte/d1/uebersicht");
  await p.waitForFunction(() => document.activeElement.tagName === "H1");
  await p.click('#akte-reiter a[href$="/verlauf"]');
  await p.waitForSelector("#verlauf-tabelle");
  await p.waitForTimeout(200);
  pruefe(!(await fokus(p)).startsWith("H1"), "Reiterwechsel in der Akte: kein Sprung zur Überschrift");

  // Beim Laden des nächsten Reiters springt die Seite nicht nach oben
  await p.setViewportSize({ width: 390, height: 700 });
  const langsam = async (r) => { await new Promise((w) => setTimeout(w, 500)); await r.fallback(); };
  await gehe(p, "#akte/d1/uebersicht");
  await p.waitForSelector("#akte-inhalt .akte-raster");
  const oben = () => p.$eval("#akte-reiter", (e) => Math.round(e.getBoundingClientRect().top));
  await p.evaluate(() => scrollBy(0, document.querySelector("#akte-reiter").getBoundingClientRect().top - 20));
  const vorher = await oben();
  await p.route("**/rest/v1/**", langsam);
  await p.click('#akte-reiter a[href$="/verlauf"]');
  await p.waitForSelector("#akte-inhalt .wartet", { state: "attached" });
  await p.waitForTimeout(100);
  pruefe(vorher < 200 && Math.abs(await oben() - vorher) <= 2, `Reiterwechsel bei langsamem Netz: Seite springt nicht (${vorher} → ${await oben()})`);
  await p.waitForSelector("#verlauf-tabelle");
  await p.waitForFunction(() => !document.querySelector("#akte-inhalt").style.minHeight);
  await p.unroute("**/rest/v1/**", langsam);
  await p.setViewportSize({ width: 1280, height: 900 });

  // Wer inzwischen in ein Feld getippt hat, verliert den Fokus nicht
  await gehe(p, "#start");
  await p.waitForSelector("#seite-start:not([hidden])");
  await p.evaluate(() => { location.hash = "#akte/d1/uebersicht"; document.querySelector("#schnellsuche").focus(); addEventListener("hashchange", () => document.querySelector("#abmelden").focus(), { once: true }); });
  await p.waitForSelector("#seite-akte:not([hidden]) .akte-raster");
  await p.waitForTimeout(200);
  pruefe(await p.evaluate(() => document.activeElement.id) === "abmelden", "inzwischen gewähltes Element behält den Fokus");

  // Sprunglink: erstes Element mit der Tabulatortaste, wechselt die Seite nicht
  await gehe(p, "#mitarbeiter");
  await p.waitForSelector("#liste tr");
  await p.evaluate(() => { document.activeElement.blur(); document.querySelector("#sprung-inhalt").focus(); });
  pruefe(await p.$eval("#sprung-inhalt", (e) => e.getBoundingClientRect().left >= 0), "Sprunglink erscheint beim Fokus");
  await p.keyboard.press("Enter");
  pruefe(await p.evaluate(() => location.hash) === "#mitarbeiter" && !(await p.$eval("#seite-mitarbeiter", (e) => e.hidden))
    && await fokus(p) === "H1:Mitarbeiter", "Sprunglink führt zum Inhalt, die Seite bleibt");
  pruefe(p.jsFehler.length === 0, `keine JS-Fehler (${p.jsFehler.join("; ")})`);
  await p.close();
}

async function teilSchmal(browser) {
  console.log("\n# Schmale Bildschirme");
  const s = startDaten(demoDaten);
  const a = await neueSeite(browser, s, { rpc: startRpc(s), groesse: { width: 320, height: 640 } });
  await anmelden(a, "admin@demo.invalid");
  await gehe(a, "#auswertung");
  await a.waitForSelector("#t-jahr");
  pruefe(await breite(a) <= 0, `Auswertung bei 320 px nicht seitlich schiebbar (${await breite(a)} px zu breit)`);
  const zuBreit = await a.$$eval(".kachel-wert", (l) => l.filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent));
  pruefe(zuBreit.length === 0, `Zahlen bleiben in ihrer Kachel (${zuBreit.join(", ")})`);
  await a.close();

  const d = daten();
  const lang = "Wolfeschlegelsteinhausenbergerdorff";
  const p = await neueSeite(browser, d, { groesse: { width: 320, height: 640 }, rpc: rpcFuer(d, { mappe_inhalt: () => mappeStand().mappe(),
    akte_kopf: (b, x) => ({ ...kopfFuer(d, x.rolle), nachname: lang }) }) });
  await anmelden(p, "hr@demo.invalid");
  await gehe(p, "#mappe/d1");
  await p.waitForSelector("#mappe-blatt");
  pruefe(await breite(p) <= 0, `Mappe bei 320 px nicht seitlich schiebbar (${await breite(p)} px zu breit)`);
  await p.setViewportSize({ width: 390, height: 844 });
  await gehe(p, "#akte/d1/verlauf");
  await p.waitForSelector("#verlauf-tabelle");
  const name = await p.$eval("#akte-kopf h1", (e) => {
    const g = document.createRange(); g.selectNodeContents(e);
    return { text: g.getBoundingClientRect().right, kopf: e.closest(".akte-kopf").getBoundingClientRect().right };
  });
  pruefe(name.text <= name.kopf, `langer Nachname bricht um statt abgeschnitten zu werden (${Math.round(name.text)} von ${Math.round(name.kopf)})`);

  // Knöpfe rechts in der Tabelle: weicher Rand, solange noch Spalten folgen
  const rand = async () => p.$eval("#seite-akte .tabelle-rahmen", (e) => ({ da: e.classList.contains("mehr-rechts"), deckkraft: getComputedStyle(e, "::after").opacity }));
  await p.waitForTimeout(400);
  const vorher = await rand();
  await p.$eval("#seite-akte .tabelle-rahmen", (e) => { e.scrollLeft = 9999; });
  await p.waitForTimeout(400);
  const nachher = await rand();
  pruefe(vorher.da && Number(vorher.deckkraft) > 0.8 && !nachher.da && nachher.deckkraft === "0",
    `Verlauf: Rand zeigt weitere Spalten an und verschwindet am Ende (${JSON.stringify([vorher, nachher])})`);
  pruefe(await p.isVisible("[data-storno]"), "Verlauf: Knopf „Stornieren“ ist nach dem Wischen da");
  await p.close();
}

async function teilFarben(browser) {
  console.log("\n# Farben");
  for (const farbe of ["light", "dark"]) {
    const d = daten();
    const p = await neueSeite(browser, d, { rpc: rpcFuer(d, alleEinstellungen) });
    await p.emulateMedia({ colorScheme: farbe });
    await anmelden(p, "admin@demo.invalid");
    pruefe(await p.evaluate(() => getComputedStyle(document.querySelector('#dienstzettel [name="eintritt"]')).colorScheme) === farbe,
      `${farbe}: Kalendersymbol und Auswahllisten passen zur Palette`);
    await gehe(p, "#organigramm");
    await p.waitForSelector(".org-kopf .org-leer");
    const kontrast = await p.evaluate(() => {
      const hell = (c) => { const f = c.map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2]; };
      const zahlen = (s) => s.match(/[\d.]+/g).map(Number);
      const werte = [];
      for (const el of document.querySelectorAll(".org-kopf .org-ebene, .org-kopf .org-leer")) {
        const stufen = getComputedStyle(el.closest(".org-kopf")).backgroundImage.match(/rgba?\([^)]+\)/g).map(zahlen);
        const [r, g, b, a = 1] = zahlen(getComputedStyle(el).color);
        for (const s of stufen) {
          const vorn = hell([r, g, b].map((x, i) => x * a + s[i] * (1 - a))), hinten = hell(s.slice(0, 3));
          werte.push((Math.max(vorn, hinten) + 0.05) / (Math.min(vorn, hinten) + 0.05));
        }
      }
      return Math.min(...werte);
    });
    pruefe(kontrast >= 4.5, `${farbe}: Organigramm-Kopf mindestens 4,5 : 1 (${kontrast.toFixed(2)})`);
    await p.close();
  }
}

async function teilFreiwillig(browser) {
  console.log("\n# Mappe: freiwillige Unterlagen");
  // status je Unterlage; pflicht: true, false oder unbekannt
  const mappe = (teile) => { const m = mappeStand().mappe(); m.schritte = [{ ...m.schritte[0], status: "abgeschlossen" }, ...teile.map((t, i) => ({ ...m.schritte[i + 1], ...t }))]; return m; };
  const oeffnen = async (m) => {
    const p = await neueSeite(browser, demoDaten(), { rpc: { mappe_inhalt: () => m, mitarbeiter_verzeichnis: () => [] } });
    await anmelden(p, "sl@demo.invalid");
    await gehe(p, "#mappe/d1");
    await p.waitForSelector("#mappe-inhalt h1");
    const t = (await p.textContent("#mappe-inhalt")).replace(/\s+/g, " ");
    await p.close();
    return t;
  };
  pruefe((await oeffnen(mappe([{ pflicht: false }, {}]))).includes("Diese Unterlage ist freiwillig."), "freiwillige Unterlage ist gekennzeichnet");
  pruefe(!(await oeffnen(mappe([{ pflicht: true }, {}]))).includes("freiwillig"), "Pflichtunterlage nicht");
  const FREI = "Freiwillige Unterlagen sind damit erledigt.", PFLICHT = "Abgelehnte Pflichtunterlagen klärt das Personalbüro mit der Geschäftsführung.";
  for (const [was, pflicht, frei, klaert] of [["nur freiwillig", false, true, false], ["nur Pflicht", true, false, true], ["unbekannt", undefined, true, true]]) {
    const t = await oeffnen(mappe([{ status: "abgelehnt", pflicht }, { status: "abgeschlossen" }]));
    pruefe(t.includes(FREI) === frei && t.includes(PFLICHT) === klaert, `abgelehnt, ${was}: der passende Satz steht da`);
  }
}

async function teilRegeln(browser) {
  console.log("\n# Einstellungen: gesetzliche Grenzen");
  const d = daten();
  Object.assign(d.organisation[0], { tage_dazwischen_vor: 0, tage_dazwischen_nach: 1 });
  const p = await neueSeite(browser, d, { rpc: rpcFuer(d, alleEinstellungen) });
  await anmelden(p, "admin@demo.invalid");
  await gehe(p, "#einstellungen");
  await p.waitForSelector("#rechte input");
  const speichern = async (wert) => {
    const vorher = p.anfragen.length;
    await p.fill('#regeln [name="probezeit_monate"]', wert);
    await p.click('#regeln button[type="submit"]');
    await p.waitForTimeout(300);
    return p.anfragen.slice(vorher).some((x) => x.methode === "PATCH" && x.pfad === "/rest/v1/organisation");
  };
  pruefe(!(await speichern("2")), "Probezeit über 1 Monat wird nicht gespeichert");
  pruefe(await speichern("1"), "Probezeit 1 Monat wird gespeichert");
  pruefe((await p.textContent("#regeln")).includes("höchstens 1 Monat") && (await p.textContent("#einstellung-austritt")).includes("höchstens 7 Tage"), "kurze Erklärung steht dabei");
  await p.close();
}

async function teilDateien(browser) {
  console.log("\n# Symbol für den Startbildschirm, Texte");
  const p = await browser.newPage();
  for (const seite of [WURZEL, ADRESSE]) {
    await p.goto(seite);
    const bild = await p.evaluate(async () => {
      const i = new Image(); i.src = document.querySelector('link[rel="apple-touch-icon"]').href;
      await i.decode(); return `${i.naturalWidth}×${i.naturalHeight}`;
    }).catch(() => "fehlt");
    pruefe(bild === "180×180", `${new URL(seite).pathname}: Symbol für iPhone und iPad (${bild})`);
  }
  await p.close();
  const lies = (f) => fs.readFileSync(path.join(APP, f), "utf8");
  const start = lies("index.html");
  pruefe(["jeder Download", "zwischen Bewerbung und Austritt", "Lückenlos", "Verlauf, Stunden, Lohn"].every((t) => !start.includes(t)), "Startseite verspricht nichts, was es nicht gibt");
  pruefe(!lies("app.html").includes("in der Akte „angemeldet“") && !lies("app.html").includes("Was rechts"), "Dienstzettel: Hinweise nennen, was es wirklich gibt");
}

(async () => {
  const server = await starteServer(APP);
  const browser = await chromium.launch();
  try {
    for (const teil of [teilSeitenwechsel, teilSchmal, teilFarben, teilFreiwillig, teilRegeln, teilDateien]) {
      await teil(browser).catch((e) => pruefe(false, `${teil.name}, Abbruch: ${e.message.split("\n").slice(0, 3).join(" | ")}`));
    }
  } finally {
    await browser.close();
    server.close();
  }
  ende("Feinschliff-Tests bestanden");
})();
