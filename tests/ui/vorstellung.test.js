// Browser-Test der öffentlichen Startseite (index.html) und des Demo-Zugangs, mit simulierten Antworten.
// Aufruf: NODE_PATH=$(npm root -g) node tests/ui/vorstellung.test.js app /tmp/ui
const { chromium, demoDaten, starteServer, neueSeite, anmelden, pruefer, ADRESSE, WURZEL } = require("./mock.js");

const [APP = "app", OUT = "/tmp/ui"] = process.argv.slice(2);
const { pruefe, ende } = pruefer();

async function teilStartseite(browser) {
  for (const [name, groesse] of [["buero", { width: 1280, height: 860 }], ["handy", { width: 390, height: 844 }]]) {
    const p = await neueSeite(browser, demoDaten(), { groesse, handy: name === "handy" });
    await p.goto(WURZEL);
    pruefe((await p.textContent("h1")).includes("Ohne Zettelchaos"), `${name}: Überschrift`);
    pruefe(await p.isVisible(".v-leiste a.v-anmelden"), `${name}: „Anmelden“ oben sichtbar`);
    pruefe(await p.isVisible(".v-leiste [data-demo]"), `${name}: „Kostenlos testen“ oben sichtbar`);
    pruefe((await p.getAttribute(".v-leiste a.v-anmelden", "href")) === "app.html", `${name}: Anmelden führt zur Anmeldeseite`);
    const breit = await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    pruefe(!breit, `${name}: kein seitliches Scrollen`);
    const klein = await p.$$eval(".v-leiste .knopf, .v-held-knoepfe .knopf", (k) => k.filter((e) => e.getBoundingClientRect().height < 44).length);
    pruefe(klein === 0, `${name}: Knöpfe mindestens 44 px hoch`);
    const leiste = await p.$$eval(".v-leiste .knopf", (k) => k.filter((e) => e.getBoundingClientRect().height < 47.5).length);
    pruefe(leiste === 0, `${name}: obere Knöpfe mindestens 48 px hoch`);
    const fuss = await p.$$eval(".v-fuss nav a", (k) => k.filter((e) => e.getBoundingClientRect().height < 43.5).length);
    pruefe(fuss === 0, `${name}: Fußlinks mindestens 44 px hoch`);
    const namen = await p.$$eval("[data-demo]", (k) => [...new Set(k.filter((e) => e.offsetParent).map((e) => e.innerText.trim()))]);
    pruefe(namen.every((t) => /kostenlos testen/i.test(t)), `${name}: alle Demo-Knöpfe heißen gleich (${namen.join(" | ")})`);
    const bilder = await p.$$eval("img", (i) => i.filter((e) => e.complete && e.naturalWidth === 0 && e.loading !== "lazy").length);
    pruefe(bilder === 0, `${name}: Bilder geladen`);
    await p.screenshot({ path: `${OUT}/vorstellung-${name}.png`, fullPage: true });
    pruefe(p.jsFehler.length === 0, `${name}: keine JS-Fehler (${p.jsFehler.join("; ")})`);
    await p.close();
  }

  // Alte Links ins Programm (/#akte/…) landen weiter im Programm
  const q = await neueSeite(browser, demoDaten());
  await q.goto(`${WURZEL}#mitarbeiter`);
  await q.waitForURL(/app\.html#mitarbeiter$/);
  pruefe(true, "alter Link /#mitarbeiter → app.html#mitarbeiter");
  await q.close();

  // Impressum und Datenschutz: erreichbar von Startseite, Anmeldung und Demo-Formular; nichts von fremden Servern
  const r = await neueSeite(browser, demoDaten());
  const fremd = [];
  r.on("request", (a) => { const u = new URL(a.url()); if (u.hostname !== "localhost" && !a.url().includes(".supabase.co")) fremd.push(a.url()); });
  await r.goto(WURZEL);
  const fuss = await r.$$eval(".v-fuss a", (a) => a.map((e) => e.getAttribute("href")));
  pruefe(fuss.includes("impressum.html") && fuss.includes("datenschutz.html"), "Startseite: Impressum und Datenschutz unten verlinkt");
  pruefe((await r.getAttribute("#demo-dialog .v-datenschutz a", "href")).startsWith("datenschutz.html"), "Demo-Formular verweist auf den Datenschutz");
  for (const [seite, titel] of [["impressum.html", "Impressum"], ["datenschutz.html", "Datenschutzerklärung"]]) {
    await r.goto(`${WURZEL}${seite}`);
    pruefe((await r.textContent("h1")).trim() === titel, `${titel}: Seite lädt`);
    pruefe(await r.evaluate(() => document.fonts.check('700 16px "Plus Jakarta Sans"')), `${titel}: eigene Schrift geladen`);
  }
  await r.goto(ADRESSE);
  pruefe(await r.isVisible(".anmelde-recht a[href='impressum.html']") && await r.isVisible(".anmelde-recht a[href='datenschutz.html']"), "Anmeldung: Impressum und Datenschutz verlinkt");
  pruefe(fremd.length === 0, `keine Anfragen an fremde Server (${fremd.join(", ")})`);
  pruefe(r.jsFehler.length === 0, `Rechtsseiten: keine JS-Fehler (${r.jsFehler.join("; ")})`);
  await r.close();
}

async function teilDemo(browser) {
  const gesendet = [];
  let antwort = { status: 400, body: { meldung: "Für diese E-Mail gibt es schon einen Zugang. Bitte melde dich mit „Anmelden“ an." } };
  const p = await neueSeite(browser, demoDaten(), { funktionen: { demo: (b) => { gesendet.push(b); return antwort; } } });
  await p.goto(WURZEL);
  await p.click(".v-held [data-demo]");
  await p.waitForSelector("#demo-dialog[open]");
  pruefe(await p.evaluate(() => document.activeElement?.name === "vorname"), "Dialog offen, Vorname hat den Fokus");

  await p.click("#demo-formular button[type=submit]");
  pruefe((await p.textContent("#demo-fehler-vorname")).includes("Vornamen"), "leer → Hinweis auf Vornamen direkt unter dem Feld");
  pruefe(await p.$eval("#demo-formular [name=vorname]", (e) => e.getAttribute("aria-invalid") === "true"
    && e.getAttribute("aria-describedby") === "demo-fehler-vorname"), "Feld als fehlerhaft markiert und mit der Meldung verknüpft");
  pruefe((await p.locator("#demo-dialog").getByRole("textbox", { name: "Vorname", exact: true }).count()) === 1,
    "Vorleseprogramm: Feldname ist nur „Vorname“ (Meldung nicht doppelt im Namen)");
  pruefe(await p.$eval("#demo-formular [name=vorname]", (e) => document.getElementById(e.getAttribute("aria-describedby"))?.textContent.includes("Vornamen")),
    "Vorleseprogramm: Meldung kommt über die Beschreibung");
  pruefe((await p.textContent("#demo-titel")).trim() === "7 Tage kostenlos testen", "Überschrift des Demo-Dialogs");
  await p.fill("#demo-formular [name=vorname]", "Mia");
  await p.fill("#demo-formular [name=email]", "mia@example.com");
  await p.fill("#demo-formular [name=passwort]", "kurz");
  await p.click("#demo-formular button[type=submit]");
  pruefe((await p.textContent("#demo-fehler-passwort")).includes("8 bis 72 Zeichen"), "kurzes Passwort → Hinweis");
  pruefe((await p.textContent("#demo-fehler-vorname")) === "" && !(await p.$eval("#demo-formular [name=vorname]", (e) => e.hasAttribute("aria-invalid"))),
    "korrigiertes Feld ohne Meldung");
  await p.fill("#demo-formular [name=passwort]", "geheim123");
  await p.click("#demo-formular button[type=submit]");
  pruefe((await p.textContent("#demo-fehler-einverstanden")).includes("bestätige"), "ohne Häkchen → Hinweis");
  pruefe(gesendet.length === 0, "nichts gesendet, solange etwas fehlt");

  await p.check("#demo-formular [name=einverstanden]");
  await p.click("#demo-formular button[type=submit]");
  await p.waitForFunction(() => !document.querySelector("#demo-fehler").hidden && document.querySelector("#demo-fehler").textContent.includes("schon einen Zugang"));
  pruefe(true, "Meldung der Funktion wird angezeigt");
  pruefe(gesendet[0]?.email === "mia@example.com" && !("einverstanden" in gesendet[0]) && gesendet[0].website === "", "Formular richtig gesendet");
  pruefe(!(await p.isDisabled("#demo-formular button[type=submit]")), "Knopf wieder bereit");
  const { aufgabePruefen } = await import("../../supabase/functions/demo/ablauf.js");
  const sha = async (b) => require("crypto").createHash("sha256").update(b).digest("hex");
  pruefe(await aufgabePruefen("mia@example.com", gesendet[0]?.aufgabe, sha), "Rechenaufgabe im Browser gelöst, Funktion erkennt sie an");

  // Erfolg: anmelden und ins Programm
  antwort = { body: { ok: true, organisation_id: "o" } };
  await p.click("#demo-formular button[type=submit]");
  await p.waitForURL(/app\.html#start$/);
  await p.waitForSelector("#ansicht-programm:not([hidden])");
  pruefe(p.anfragen.some((a) => a.pfad === "/auth/v1/token" && a.body?.email === "mia@example.com"), "danach normal angemeldet");
  pruefe(p.jsFehler.length === 0, `Demo: keine JS-Fehler (${p.jsFehler.join("; ")})`);
  await p.close();

  // Direkter Link /#demo öffnet den Dialog
  const q = await neueSeite(browser, demoDaten());
  await q.goto(`${WURZEL}#demo`);
  await q.waitForSelector("#demo-dialog[open]");
  pruefe(true, "/#demo öffnet den Demo-Dialog");
  await q.keyboard.press("Escape");
  pruefe(!(await q.$("#demo-dialog[open]")), "Escape schließt den Dialog");
  await q.close();
}

async function teilProgramm(browser) {
  // Laufende Demo: Hinweis in der Seitenleiste
  const bis = new Date(Date.now() + 5 * 86400000 + 3600000).toISOString();
  const p = await neueSeite(browser, demoDaten(), { demoBis: bis });
  await anmelden(p, "admin@demo.invalid");
  pruefe((await p.textContent("#demo-hinweis")).includes("noch 6 Tage"), `Hinweis „Demo bis …“ (${await p.textContent("#demo-hinweis")})`);
  pruefe(await p.isVisible("#demo-hinweis"), "Hinweis sichtbar");
  await p.close();

  // Echter Zugang: kein Hinweis
  const e = await neueSeite(browser, demoDaten());
  await anmelden(e, "hr@demo.invalid");
  pruefe(await e.isHidden("#demo-hinweis"), "echter Zugang: kein Demo-Hinweis");
  pruefe((await e.getAttribute(".anmelde-zurueck", "href")) === "index.html", "Logo der Anmeldung führt zur Startseite");
  await e.close();

  // Abgelaufene Demo: Anmeldung erklärt es, Programm bleibt zu
  const a = await neueSeite(browser, demoDaten(), { demoBis: new Date(Date.now() - 3600000).toISOString() });
  await a.goto(ADRESSE);
  await a.fill('#anmelde-formular input[name="email"]', "mia@example.com");
  await a.fill('#anmelde-formular input[name="passwort"]', "x");
  await a.click("#anmelde-formular button[type=submit]");
  await a.waitForFunction(() => !document.querySelector("#anmelde-fehler").hidden);
  pruefe((await a.textContent("#anmelde-fehler")).includes("Demo ist am"), "abgelaufen: Meldung bei der Anmeldung");
  pruefe(await a.isHidden("#ansicht-programm"), "abgelaufen: Programm bleibt zu");
  await a.close();
}

(async () => {
  const server = await starteServer(APP);
  const browser = await chromium.launch();
  try {
    for (const teil of [teilStartseite, teilDemo, teilProgramm]) await teil(browser);
  } catch (e) {
    pruefe(false, `Abbruch: ${e.message.split("\n").slice(0, 3).join(" | ")}`);
  } finally {
    await browser.close();
    server.close();
  }
  ende("Startseiten-Tests bestanden");
})();
