// Browser-Test der öffentlichen Startseite (index.html) und des Demo-Zugangs, mit simulierten Antworten.
// Aufruf: NODE_PATH=$(npm root -g) node tests/ui/vorstellung.test.js app /tmp/ui
const path = require("path");
const { chromium, demoDaten, starteServer, neueSeite, anmelden, pruefer, plus, ADRESSE, WURZEL } = require("./mock.js");
const { startDaten, startRpc } = require("./demo_startseite.js");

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
    const klein = await p.$$eval(".v-leiste .knopf, .v-held-knoepfe .knopf", (k) => k.filter((e) => e.offsetParent && e.getBoundingClientRect().height < 44).length);
    pruefe(klein === 0, `${name}: Knöpfe mindestens 44 px hoch`);
    const leiste = await p.$$eval(".v-leiste .knopf", (k) => k.filter((e) => e.getBoundingClientRect().height < 47.5).length);
    pruefe(leiste === 0, `${name}: obere Knöpfe mindestens 48 px hoch`);
    const fuss = await p.$$eval(".v-fuss nav a", (k) => k.filter((e) => e.getBoundingClientRect().height < 43.5).length);
    pruefe(fuss === 0, `${name}: Fußlinks mindestens 44 px hoch`);
    const namen = await p.$$eval("[data-demo]", (k) => [...new Set(k.filter((e) => e.offsetParent).map((e) => e.innerText.trim()))]);
    pruefe(namen.every((t) => /kostenlos testen/i.test(t)), `${name}: alle Demo-Knöpfe heißen gleich (${namen.join(" | ")})`);
    const bilder = await p.$$eval("img", (i) => i.filter((e) => e.complete && e.naturalWidth === 0 && e.loading !== "lazy").length);
    pruefe(bilder === 0, `${name}: Bilder geladen`);
    // Kein Baukasten-Look (Entscheidung 30.12.2026): drei Karten mit echtem Bild, der Rest als Liste
    pruefe((await p.$$("#funktionen .v-karte")).length === 3 && (await p.$$("#funktionen .v-karte img")).length === 3
      && (await p.$$("#funktionen .v-liste li")).length === 5, `${name}: drei Hauptfunktionen mit Bild, fünf als Liste`);
    pruefe((await p.$$(".v-abschnitt .v-zeile, .v-symbol, .v-band")).length === 0, `${name}: keine Kleinzeilen, Symbol-Kacheln oder Häkchen-Leiste`);
    for (const b of await p.$$("#funktionen .v-karte img")) await b.scrollIntoViewIfNeeded();
    pruefe(await p.waitForFunction(() => [...document.querySelectorAll("#funktionen .v-karte img")].every((e) => e.complete && e.naturalWidth > 0), null, { timeout: 5000 })
      .then(() => true, () => false), `${name}: Bilder der Hauptfunktionen geladen`);
    await p.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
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
  pruefe(await p.evaluate(() => document.activeElement?.name === "code"), "Dialog offen, Zugangscode hat den Fokus");

  await p.click("#demo-formular button[type=submit]");
  pruefe((await p.textContent("#demo-fehler-code")).includes("Zugangscode"), "ohne Code → Hinweis unter dem Feld");
  pruefe((await p.getAttribute("#demo-code", "aria-describedby")) === "demo-fehler-code demo-code-hilfe", "Code: Meldung und Hinweis verknüpft");
  await p.fill("#demo-code", "MUSTER-2345");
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
  pruefe((await p.textContent("#demo-fehler-passwort")).includes("mindestens 10 Zeichen"), "kurzes Passwort → Hinweis");
  pruefe((await p.getAttribute("#demo-passwort", "aria-describedby")) === "demo-fehler-passwort demo-regeln", "Passwort: Meldung und Regeln verknüpft");
  pruefe((await p.textContent("#demo-fehler-vorname")) === "" && !(await p.$eval("#demo-formular [name=vorname]", (e) => e.hasAttribute("aria-invalid"))),
    "korrigiertes Feld ohne Meldung");
  await p.fill("#demo-formular [name=passwort]", "passwort123");
  await p.click("#demo-formular button[type=submit]");
  pruefe((await p.textContent("#demo-fehler-passwort")).includes("leicht zu erraten"), "häufiges Passwort → Hinweis");
  await p.fill("#demo-formular [name=passwort]", "Blaue-Lampe-47");
  await p.click("#demo-formular button[type=submit]");
  pruefe((await p.textContent("#demo-fehler-einverstanden")).includes("bestätige"), "ohne Häkchen → Hinweis");
  pruefe(gesendet.length === 0, "nichts gesendet, solange etwas fehlt");

  await p.check("#demo-formular [name=einverstanden]");
  await p.click("#demo-formular button[type=submit]");
  await p.waitForFunction(() => !document.querySelector("#demo-fehler").hidden && document.querySelector("#demo-fehler").textContent.includes("schon einen Zugang"));
  pruefe(true, "Meldung der Funktion wird angezeigt");
  pruefe(gesendet[0]?.email === "mia@example.com" && gesendet[0].code === "MUSTER-2345" && !("einverstanden" in gesendet[0]) && gesendet[0].website === "", "Formular richtig gesendet");
  pruefe(!(await p.isDisabled("#demo-formular button[type=submit]")), "Knopf wieder bereit");
  const { aufgabePruefen } = await import("../../supabase/functions/demo/ablauf.js");
  const sha = async (b) => require("crypto").createHash("sha256").update(b).digest("hex");
  pruefe(await aufgabePruefen("mia@example.com", gesendet[0]?.aufgabe, sha), "Rechenaufgabe im Browser gelöst, Funktion erkennt sie an");

  // Meldung mit Feld (z. B. Domain ohne Mail-Empfang) steht direkt unter dem Feld
  antwort = { status: 400, body: { meldung: "An diese E-Mail-Adresse kann man keine Mails schicken.", feld: "email" } };
  await p.click("#demo-formular button[type=submit]");
  await p.waitForFunction(() => document.querySelector("#demo-fehler-email").textContent.includes("keine Mails"));
  pruefe(await p.evaluate(() => document.activeElement.name === "email") && await p.isHidden("#demo-fehler"), "Meldung des Servers unter dem Feld E-Mail, Fokus dort");

  antwort = { status: 400, body: { meldung: "Dieser Zugangscode stimmt nicht.", feld: "code" } };
  await p.click("#demo-formular button[type=submit]");
  await p.waitForFunction(() => document.querySelector("#demo-fehler-code").textContent.includes("stimmt nicht"));
  pruefe(await p.evaluate(() => document.activeElement.name === "code"), "falscher Code: Meldung unter dem Feld, Fokus dort");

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
  await q.goto("about:blank");
  await q.goto(`${WURZEL}#demo=MUSTER%202345.`);
  await q.waitForSelector("#demo-dialog[open]");
  pruefe((await q.inputValue("#demo-code")) === "MUSTER 2345", "Link mit Leerzeichen und Punkt am Ende geht auch");
  await q.goto("about:blank");
  await q.goto(`${WURZEL}#demo=MUSTER-2345`);
  await q.waitForSelector("#demo-dialog[open]");
  pruefe((await q.inputValue("#demo-code")) === "MUSTER-2345" && await q.evaluate(() => document.activeElement.name === "vorname"),
    "/#demo=CODE: Code ist ausgefüllt, Fokus auf Vorname");
  await q.keyboard.press("Escape");
  await q.waitForFunction(() => location.hash === "", null, { timeout: 3000 }).catch(() => {});
  pruefe(await q.evaluate(() => location.hash === ""), "Fenster zu: Code nicht mehr in der Adresszeile");
  await q.close();
}

// Das Fenster schließt nur mit X, „Abbrechen“ und Esc; Eingaben bleiben stehen
async function teilFenster(browser) {
  const p = await neueSeite(browser, demoDaten());
  await p.goto(`${WURZEL}#demo`);
  await p.waitForSelector("#demo-dialog[open]");
  const offen = () => p.$eval("#demo-dialog", (d) => d.open);
  await p.fill("#demo-vorname", "Mia");
  await p.fill("#demo-email", "mia@example.com");
  const feld = await p.locator("#demo-vorname").boundingBox();
  const fenster = await p.locator("#demo-dialog").boundingBox();

  await p.mouse.move(feld.x + feld.width / 2, feld.y + feld.height / 2);
  await p.mouse.down();
  await p.mouse.move(fenster.x - 60, feld.y + feld.height / 2, { steps: 5 });
  await p.mouse.up();
  pruefe(await offen(), "Markieren mit der Maus bis außerhalb: Fenster bleibt offen");
  await p.mouse.click(fenster.x - 60, 40);
  pruefe(await offen(), "Klick auf den Hintergrund: Fenster bleibt offen");

  for (const [name, schliessen] of [["Esc", () => p.keyboard.press("Escape")],
    ["„Abbrechen“", () => p.click("#demo-formular >> text=Abbrechen")], ["X", () => p.click("#demo-formular .v-schliessen")]]) {
    await schliessen();
    pruefe(!(await offen()), `${name} schließt das Fenster`);
    await p.click(".v-held [data-demo]");
    pruefe((await p.inputValue("#demo-vorname")) === "Mia" && (await p.inputValue("#demo-email")) === "mia@example.com", `${name}: Eingaben sind noch da`);
  }

  // Auge und Regeln
  await p.fill("#demo-passwort", "Blaue");
  const regel = (id) => p.$eval(`#demo-regeln [data-regel="${id}"]`, (e) => e.classList.contains("erfuellt"));
  pruefe(!(await regel("laenge")) && !(await regel("zeichen")), "Regeln: noch offen");
  await p.fill("#demo-passwort", "Blaue-Lampe-47");
  pruefe(await regel("laenge") && await regel("zeichen") && await regel("haeufig"), "Regeln: beim Tippen erfüllt");
  pruefe((await p.textContent('#demo-regeln [data-regel="laenge"]')).includes("Erfüllt: "), "Regeln: Stand auch als Text für Vorleser");
  await p.fill("#demo-passwort", "blaulampe1234");
  await p.fill("#demo-vorname", "Blaulampe");
  pruefe(!(await regel("haeufig")), "Regeln: ändert sich der Vorname, wird neu geprüft");
  const auge = p.locator("#demo-formular .auge");
  pruefe((await auge.getAttribute("aria-label")) === "Passwort anzeigen" && (await auge.getAttribute("type")) === "button", "Auge: Beschriftung und Art");
  await auge.click();
  pruefe((await p.getAttribute("#demo-passwort", "type")) === "text" && (await auge.getAttribute("aria-label")) === "Passwort verbergen"
    && !(await auge.getAttribute("aria-pressed")), "Auge: Passwort sichtbar, nur die Beschriftung wechselt");
  await p.keyboard.press("Escape");
  await p.waitForFunction(() => document.querySelector("#demo-passwort").type === "password").catch(() => {});
  pruefe((await p.getAttribute("#demo-passwort", "type")) === "password", "Fenster zu: Passwort wieder verdeckt");
  pruefe(p.jsFehler.length === 0, `Fenster: keine JS-Fehler (${p.jsFehler.join("; ")})`);
  await p.close();
}

// Während die Demo angelegt wird: Fenster bleibt offen, alles gesperrt
async function teilAnlegen(browser) {
  const oeffnen = async (optionen) => {
    let frei, da;
    const lauf = { gefragt: new Promise((r) => { da = r; }), frei: (a) => frei(a) };
    const p = await neueSeite(browser, demoDaten(), { ...optionen, funktionen: { demo: () => { da(); return new Promise((r) => { frei = r; }); } } });
    await p.goto(`${WURZEL}#demo`);
    await p.fill("#demo-code", "MUSTER-2345");
    await p.fill("#demo-vorname", "Mia");
    await p.fill("#demo-email", "mia@müller.at");
    await p.fill("#demo-passwort", "Blaue-Lampe-47");
    await p.check("#demo-formular [name=einverstanden]");
    await p.click("#demo-formular .auge");
    await p.click("#demo-formular button[type=submit]");
    await lauf.gefragt;
    return [p, lauf];
  };
  const frei = (p) => p.$$eval("#demo-formular :is(input, button)", (k) => k.filter((e) => !e.disabled).length);
  const offen = (p) => p.$eval("#demo-dialog", (d) => d.open);

  const [p, lauf] = await oeffnen({});
  pruefe((await frei(p)) === 0, "während des Anlegens: Felder, X und Abbrechen gesperrt");
  for (let i = 0; i < 3; i++) await p.keyboard.press("Escape");
  pruefe(await offen(p), "während des Anlegens: auch dreimal Esc schließt nicht");
  pruefe(await p.$eval("#demo-dialog", (d) => !d.dispatchEvent(new Event("cancel", { cancelable: true }))), "während des Anlegens: Schließen (cancel) verhindert");
  lauf.frei({ status: 400, body: { meldung: "Gerade nicht." } });
  await p.waitForSelector("#demo-fehler:not([hidden])");
  pruefe((await p.$$eval("#demo-formular :is(input, button):disabled", (k) => k.length)) === 0
    && (await p.getAttribute("#demo-passwort", "type")) === "password", "nach dem Fehler: alles wieder frei, Passwort verdeckt");
  pruefe(await p.evaluate(() => document.activeElement.type === "submit"), "nach dem Fehler: Fokus wieder auf dem Knopf");
  const { email, aufgabe } = p.anfragen.find((a) => a.pfad.endsWith("/demo")).body;
  const { aufgabePruefen } = await import("../../supabase/functions/demo/ablauf.js");
  pruefe(email === "mia@xn--mller-kva.at" && await aufgabePruefen(email, aufgabe, async (b) => require("crypto").createHash("sha256").update(b).digest("hex")),
    "Umlaut-Domain: umgewandelt gesendet, Rechenaufgabe passt dazu");
  await p.keyboard.press("Escape");
  pruefe(!(await offen(p)), "nach dem Fehler: Esc schließt wieder");
  pruefe(p.jsFehler.length === 0, `Anlegen: keine JS-Fehler (${p.jsFehler.join("; ")})`);
  await p.close();

  // Trotzdem geschlossen (manche Browser erzwingen das): keine Weiterleitung, keine Anmeldung
  const [q, lauf2] = await oeffnen({});
  await q.$eval("#demo-dialog", (d) => d.close());
  lauf2.frei({ body: { ok: true } });
  await q.waitForSelector("#demo-fehler:not([hidden])", { state: "attached" });
  await q.waitForTimeout(200);
  pruefe(q.url().endsWith("/") && await q.evaluate(() => sessionStorage.length === 0) && (await q.textContent("#demo-fehler")).includes("ist angelegt"),
    "Fenster erzwungen geschlossen: bleibt auf der Seite, Meldung im Fenster");
  await q.close();

  // Zurück-Taste nach der Weiterleitung: Seite kommt aus dem Zwischenspeicher
  const [r] = await oeffnen({});
  await r.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })));
  pruefe((await r.$$eval("#demo-formular :is(input, button):disabled", (k) => k.length)) === 0
    && (await r.textContent("#demo-formular button[type=submit]")) === "Demo-Firma anlegen", "Zurück-Taste: Knopf und Felder wieder frei");
  await r.close();
}

// Mail-Versand an: nach dem Anlegen „Schau in dein Postfach“
async function teilPostfach(browser) {
  for (const [geraet, groesse] of [["buero", { width: 1440, height: 900 }], ["handy", { width: 390, height: 844 }], ["ipad", { width: 820, height: 1180 }]]) {
    for (const thema of ["light", "dark"]) {
      const resend = [];
      const p = await neueSeite(browser, demoDaten(), { groesse, handy: geraet !== "buero",
        funktionen: { demo: () => ({ body: { ok: true, bestaetigung: true } }) },
        auth: { resend: (b) => { resend.push(b); return { body: {} }; } } });
      await p.clock.install();
      await p.goto(`${WURZEL}#demo`);
      await p.evaluate((t) => document.documentElement.setAttribute("data-theme", t), thema);
      await p.waitForSelector("#demo-dialog[open]");
      await p.fill("#demo-code", "MUSTER-2345");
      await p.fill("#demo-vorname", "Mia");
      await p.fill("#demo-email", "mia@example.com");
      await p.fill("#demo-passwort", "Blaue-Lampe-47");
      await p.screenshot({ path: `${OUT}/demo-formular-${geraet}-${thema}.png` });
      const klein = await p.$$eval("#demo-formular button, #demo-formular .feld input", (k) => k.map((e) => e.getBoundingClientRect())
        .filter((r) => r.height < 47.5 || r.width < 47.5).length);
      pruefe(klein === 0, `Demo-Formular ${geraet}: Knöpfe und Felder mindestens 48 px`);
      await p.check("#demo-formular [name=einverstanden]");
      await p.click("#demo-formular button[type=submit]");
      await p.waitForSelector("#demo-postfach:not([hidden])");
      await p.screenshot({ path: `${OUT}/demo-postfach-${geraet}-${thema}.png` });
      if (geraet === "buero" && thema === "light") {
        pruefe(await p.isHidden("#demo-formular") && (await p.evaluate(() => document.activeElement.id)) === "demo-postfach-titel", "Postfach: Formular weg, Fokus auf der Überschrift");
        pruefe((await p.textContent("#demo-postfach-email")) === "mia@example.com", "Postfach: Adresse sichtbar");
        pruefe((await p.locator("#demo-dialog").getAttribute("aria-labelledby")) === "demo-postfach-titel", "Postfach: Fenster heißt richtig");
        pruefe(!p.anfragen.some((a) => a.pfad === "/auth/v1/token"), "Postfach: noch keine Anmeldung");
        const knopf = p.locator("#demo-mail-erneut button");
        await knopf.click({ force: true });
        pruefe(resend.length === 0 && /Wieder möglich in \d+ Sekunden/.test(await p.textContent("#demo-mail-erneut .mail-zaehler")), "erneut senden: eine Minute gesperrt, Zähler sichtbar");
        pruefe((await p.locator("#demo-mail-erneut .mail-zaehler").getAttribute("aria-hidden")) === "true", "Zähler wird nicht jede Sekunde vorgelesen");
        await p.clock.runFor(61000);
        await knopf.click();
        await p.waitForFunction(() => document.querySelector("#demo-mail-erneut .mail-ansage").textContent.includes("Erledigt"));
        pruefe(resend.length === 1 && resend[0].type === "signup" && resend[0].email === "mia@example.com", "nach einer Minute: Mail noch einmal angefordert");
        // Feld inzwischen geändert (z. B. vom Browser ausgefüllt): Die Mail geht an die angezeigte Adresse
        await p.$eval("#demo-email", (e) => { e.value = "andere@example.com"; });
        await p.clock.runFor(61000);
        await knopf.click();
        for (let i = 0; i < 40 && resend.length < 2; i++) await new Promise((f) => setTimeout(f, 50));
        pruefe(resend[1]?.email === "mia@example.com", "erneut senden: immer an die angezeigte Adresse");
        pruefe((await p.textContent("#demo-postfach")).includes("sieh im Spam-Ordner nach oder versuche es in einer Stunde noch einmal"), "Postfach: was tun, wenn nichts kommt");
        await p.click("#demo-andere-email");
        pruefe(await p.isVisible("#demo-formular") && (await p.inputValue("#demo-vorname")) === "Mia"
          && await p.evaluate(() => document.activeElement.name === "email"), "andere Adresse: Formular mit allen Angaben, Fokus auf E-Mail");
        await p.goto(`${WURZEL}`);
        await p.goto(`${ADRESSE}#passwort-vergessen`);
        await p.waitForSelector('[data-zugang="vergessen"]:not([hidden])');
        pruefe(true, "Link „Passwort zurücksetzen“ öffnet die richtige Ansicht");
      } else {
        pruefe(!(await p.evaluate(() => document.querySelector("#demo-dialog").scrollWidth > document.querySelector("#demo-dialog").clientWidth + 1)), `Postfach ${geraet} ${thema}: nichts abgeschnitten`);
      }
      pruefe(p.jsFehler.length === 0, `Postfach ${geraet} ${thema}: keine JS-Fehler (${p.jsFehler.join("; ")})`);
      await p.close();
    }
  }
}

async function teilProgramm(browser) {
  // Laufende Demo: Hinweis in der Seitenleiste
  const bis = new Date(Date.now() + 5 * 86400000 + 3600000).toISOString();
  const p = await neueSeite(browser, demoDaten(), { demoBis: bis });
  await anmelden(p, "admin@demo.invalid");
  pruefe((await p.textContent("#demo-hinweis")).includes("noch 6 Tage"), `Hinweis „Demo bis …“ (${await p.textContent("#demo-hinweis")})`);
  pruefe(await p.isVisible("#demo-hinweis"), "Hinweis sichtbar");
  await p.close();

  // Demo-Startseite: Tipp, wo die Mappe noch offen ist. Nur wer die Anmeldefrist einhält (Beginn ab dem frühesten
  // Dienstantritt, hier mit 2 bzw. 3 Tagen dazwischen: heute + 3 oder + 4) und laut offenen Punkten noch keinen
  // Dienstzettel hat. Die künftigen Eintritte der Testdaten liegen bei heute + 4 und + 9.
  const kuenftige = (d) => d.belegschaft.filter((z) => z.eintritt > plus(0) && !z.austritt).sort((x, y) => x.eintritt.localeCompare(y.eintritt));
  const mitOffenerMappe = (d, liste) => {
    const rpc = startRpc(d);
    rpc.offene_punkte = () => liste.map((z) => ({ dienstverhaeltnis_id: z.dienstverhaeltnis_id, vorname: z.vorname, nachname: z.nachname,
      standort_id: z.standort_id, art: "dienstzettel", beschreibung: "Dienstzettel unterschreiben lassen", datum: z.eintritt }));
    return rpc;
  };
  const tippSeite = async (d, rpc, opt = {}) => {
    Object.assign(d.organisation[0], { anmeldung_stichzeit: "12:00:00", tage_dazwischen_vor: 2, tage_dazwischen_nach: 3 });
    const s = await neueSeite(browser, d, { demoBis: bis, rpc, ...opt });
    await anmelden(s, "admin@demo.invalid");
    await s.waitForSelector("#t-kern");
    return s;
  };

  const sd = startDaten(demoDaten);
  const [naechster] = kuenftige(sd);
  const name = `${naechster.nachname} ${naechster.vorname}`;
  for (const [art, groesse, handy] of [["desktop", { width: 1280, height: 860 }, false], ["handy", { width: 390, height: 844 }, true]]) {
    for (const thema of ["hell", "dunkel"]) {
      const t = await tippSeite(sd, mitOffenerMappe(sd, kuenftige(sd)), { groesse, handy });
      if (thema === "dunkel") await t.evaluate(() => document.documentElement.setAttribute("data-theme", "dark"));
      else await t.evaluate(() => document.documentElement.setAttribute("data-theme", "light"));
      if (art === "desktop" && thema === "hell") {
        pruefe(await t.isVisible(".demo-tipp"), "Demo: Tipp zur offenen Mappe sichtbar");
        const satz = (await t.textContent(".demo-tipp p")).replace(/\s+/g, " ");
        pruefe(satz.includes("Zum Ausprobieren") && satz.includes(`Unterschriftsmappe von ${name}`), `Demo: Text mit Name „Nachname Vorname“ (${satz})`);
        pruefe(!satz.includes("Bei allen anderen"), "Demo: kein „Bei allen anderen“ mehr");
        pruefe((await t.getAttribute(".demo-tipp a.knopf.knopf-leise", "href")) === `#mappe/${naechster.dienstverhaeltnis_id}`,
          `Demo: Knopf zur Mappe des nächsten Eintritts (${name})`);
        pruefe((await t.textContent(".demo-tipp a.knopf")).trim() === `Mappe von ${name} öffnen`, "Demo: Knopftext");
        const farbe = await t.$eval(".demo-tipp", (e) => getComputedStyle(e).backgroundColor);
        pruefe(!/rgba?\(255, 214, 102/.test(farbe), `Demo: keine gelbe Warnfarbe (${farbe})`);
      }
      const hoehe = await t.$eval(".demo-tipp a.knopf", (e) => e.getBoundingClientRect().height);
      pruefe(hoehe >= 48, `Demo ${art} ${thema}: Knopf mindestens 48 px hoch (${hoehe})`);
      const breit = await t.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
      pruefe(!breit, `Demo ${art} ${thema}: kein seitliches Scrollen`);
      await t.$eval(".demo-tipp", (e) => e.scrollIntoView({ block: "center" }));
      await t.screenshot({ path: path.join(OUT, `demo-tipp-${art}-${thema}.png`), fullPage: false });
      pruefe(t.jsFehler.length === 0, `Demo ${art} ${thema}: keine JS-Fehler (${t.jsFehler.join("; ")})`);
      await t.close();
    }
  }

  // Beginn zu knapp (übermorgen, vor dem frühesten Dienstantritt): diese Person nicht, sondern die nächste passende
  const knapp = startDaten(demoDaten);
  const [erster, zweiter] = kuenftige(knapp);
  erster.eintritt = plus(2);
  const k1 = await tippSeite(knapp, mitOffenerMappe(knapp, kuenftige(knapp)));
  pruefe((await k1.getAttribute(".demo-tipp a.knopf", "href")) === `#mappe/${zweiter.dienstverhaeltnis_id}`,
    "Demo: Beginn zu knapp → nächste passende Person");
  await k1.close();

  // Mappe schon erledigt (kein offener Dienstzettel): wird übersprungen
  const erledigt = startDaten(demoDaten);
  const [, ohneMappe] = kuenftige(erledigt);
  const k2 = await tippSeite(erledigt, mitOffenerMappe(erledigt, [ohneMappe]));
  pruefe((await k2.getAttribute(".demo-tipp a.knopf", "href")) === `#mappe/${ohneMappe.dienstverhaeltnis_id}`,
    "Demo: Person mit schon erledigter Mappe wird übersprungen");
  await k2.close();

  // Alle zu knapp: kein Tipp
  const alleKnapp = startDaten(demoDaten);
  kuenftige(alleKnapp).forEach((z) => { z.eintritt = plus(2); });
  const k3 = await tippSeite(alleKnapp, mitOffenerMappe(alleKnapp, kuenftige(alleKnapp)));
  pruefe(!(await k3.$(".demo-tipp")), "Demo: alle Eintritte zu knapp → kein Tipp");
  await k3.close();

  // Demo ohne künftige Eintritte: kein Tipp
  const ohne = startDaten(demoDaten);
  ohne.belegschaft = ohne.belegschaft.filter((z) => z.eintritt <= plus(0));
  const o = await tippSeite(ohne, startRpc(ohne));
  pruefe(!(await o.$(".demo-tipp")), "Demo ohne künftige Eintritte: kein Tipp");
  await o.close();

  // Echter Zugang: kein Hinweis
  const e = await neueSeite(browser, demoDaten());
  await anmelden(e, "hr@demo.invalid");
  pruefe(await e.isHidden("#demo-hinweis"), "echter Zugang: kein Demo-Hinweis");
  await e.close();
  const sdEcht = startDaten(demoDaten);
  const ee = await neueSeite(browser, sdEcht, { rpc: startRpc(sdEcht) });
  await anmelden(ee, "admin@demo.invalid");
  await ee.waitForSelector("#t-kern");
  pruefe(!(await ee.$(".demo-tipp")), "echter Zugang: kein Tipp zur Mappe");
  await ee.close();
  const e2 = await neueSeite(browser, demoDaten());
  await e2.goto(ADRESSE);
  pruefe((await e2.getAttribute(".anmelde-zurueck", "href")) === "index.html", "Logo der Anmeldung führt zur Startseite");
  await e2.close();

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
    for (const teil of [teilStartseite, teilDemo, teilFenster, teilAnlegen, teilPostfach, teilProgramm]) await teil(browser);
  } catch (e) {
    pruefe(false, `Abbruch: ${e.message.split("\n").slice(0, 3).join(" | ")}`);
  } finally {
    await browser.close();
    server.close();
  }
  ende("Startseiten-Tests bestanden");
})();
