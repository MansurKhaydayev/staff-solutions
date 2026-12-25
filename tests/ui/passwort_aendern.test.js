// Browser-Test: Passwort im Programm ändern (Knopf in der Seitenleiste, Fenster, Ablauf, Aussehen).
// Aufruf: NODE_PATH=$(npm root -g) node tests/ui/passwort_aendern.test.js app /tmp/ui
const fs = require("fs");
const { chromium, demoDaten, starteServer, neueSeite, anmelden, pruefer } = require("./mock.js");

const [APP = "app", OUT = "/tmp/ui"] = process.argv.slice(2);
fs.mkdirSync(OUT, { recursive: true });
const { pruefe, ende } = pruefer();
const ALT = "Alte-Lampe-46", GUT = "Blaue-Lampe-47";
const ERFOLG = "Dein Passwort ist geändert. Auf anderen Geräten wurdest du abgemeldet.";
const FALSCH = { status: 400, body: { error_code: "invalid_credentials", msg: "Invalid login credentials" } };

const neu = (browser, optionen = {}) => {
  const daten = demoDaten();
  daten.dienstverhaeltnis = []; daten.mitarbeiter = [];
  return neueSeite(browser, daten, { rpc: { mitarbeiter_verzeichnis: () => [], offene_punkte: () => [] }, ...optionen });
};
const offen = (p) => p.$eval("#passwort-dialog", (d) => d.open);
const zu = async (p) => {
  await p.waitForFunction(() => !document.querySelector("#passwort-dialog").open);
  await p.waitForTimeout(50);   // der Browser meldet „close“ kurz danach
};
const fokus = (p) => p.evaluate(() => document.activeElement.id);
const status = (p) => p.textContent("#passwort-status");
const token = (p) => p.evaluate(() => JSON.parse(sessionStorage.getItem("staff-solutions-sitzung"))?.access_token);
const auth = (p) => p.anfragen.filter((a) => a.pfad.startsWith("/auth/v1/")).map((a) => a.pfad.slice(9) + a.suche);
const sauber = (p, was) => pruefe(p.jsFehler.length === 0, `${was}: keine JS-Fehler (${p.jsFehler.join("; ")})`);
const oeffnen = async (p) => {
  if (await p.isVisible("#menue-knopf") && !(await p.isVisible("#passwort-aendern"))) await p.click("#menue-knopf");
  await p.click("#passwort-aendern");
  await p.waitForSelector("#passwort-dialog[open]");
};
const ausfuellen = async (p, alt, neues) => { await p.fill("#pw-aktuell", alt); await p.fill("#pw-neu", neues); };
const speichern = (p) => p.click("#passwort-formular button[type=submit]");

// Simulierte Anmeldung: Das Programm startet mit Sitzung „alt“, danach gelten die Antworten aus a
async function angemeldet(browser, a = {}, optionen = {}, email = "hr@demo.invalid") {
  const p = await neu(browser, { ...optionen, auth: {
    token: (b) => (p.drin ? a.token?.(b, p) : null) || (b.password === "x" || b.password === ALT
      ? { body: { access_token: p.drin ? "frisch" : "alt", user: { id: "u1", email: b.email, user_metadata: { vorname: "Magdalena" } } } } : FALSCH),
    user: (b) => a.user?.(b, p) || { body: { id: "u1" } },
    logout: (_b, _s, url) => a.logout?.(url) || { body: {} },
  } });
  const rolle = { "hr@demo.invalid": "hr", "ma@demo.invalid": "mitarbeiter", "sl@demo.invalid": "standortleitung" }[email];
  p.rolle = rolle;
  await anmelden(p, email);
  p.drin = true;
  p.anfragen.length = 0;
  return p;
}

async function teilFenster(browser) {
  const p = await angemeldet(browser);
  await oeffnen(p);
  pruefe((await fokus(p)) === "pw-aktuell", "offen: Fokus auf „Aktuelles Passwort“");
  const felder = await p.$$eval("#passwort-formular input", (a) => a.map((e) => [e.autocomplete, e.value, e.hidden]));
  pruefe(JSON.stringify(felder) === JSON.stringify([["username", "hr@demo.invalid", true], ["current-password", "", false], ["new-password", "", false]]),
    `Passwort-Manager: Felder richtig ausgezeichnet (${JSON.stringify(felder)})`);
  pruefe((await p.locator("#passwort-dialog").getByLabel("Aktuelles Passwort", { exact: true }).count()) === 1
    && (await p.getByRole("dialog", { name: "Passwort ändern" }).count()) === 1, "Vorleser: Fenster und Feld haben ihren Namen");
  await ausfuellen(p, ALT, GUT);
  for (const feld of ["pw-aktuell", "pw-neu"]) {
    await p.click(`.passwort-zeile:has(#${feld}) .auge`);
    pruefe((await p.getAttribute(`#${feld}`, "type")) === "text", `Auge zeigt ${feld}`);
  }
  pruefe((await p.$$("#pw-regeln .erfuellt")).length === 3, "Regel-Liste: alles erfüllt");
  // Klick daneben und Markieren mit der Maus über den Rand hinaus
  await p.mouse.click(5, 5);
  const k = await (await p.$("#pw-neu")).boundingBox();
  await p.mouse.move(k.x + 60, k.y + 20); await p.mouse.down(); await p.mouse.move(5, k.y + 20); await p.mouse.up();
  pruefe(await offen(p) && (await p.inputValue("#pw-neu")) === GUT, "Klick und Markieren daneben: bleibt offen");
  for (const [wie, tun] of [["Esc", () => p.keyboard.press("Escape")], ["Abbrechen", () => p.click("#passwort-formular >> text=Abbrechen")], ["X", () => p.click("#passwort-dialog .dialog-schliessen")]]) {
    if (!(await offen(p))) { await oeffnen(p); await ausfuellen(p, ALT, GUT); await p.click(".passwort-zeile:has(#pw-neu) .auge"); }
    await tun();
    await zu(p);
    await p.waitForFunction(() => document.activeElement.id === "passwort-aendern").catch(() => {});
    pruefe((await fokus(p)) === "passwort-aendern", `${wie}: zu, Fokus zurück auf dem Knopf`);
    pruefe(await p.$$eval("#pw-aktuell, #pw-neu", (a) => a.every((e) => e.value === "" && e.type === "password")), `${wie}: Felder leer und verdeckt`);
  }
  pruefe(auth(p).length === 0, "Abbrechen: nichts gesendet");
  sauber(p, "Fenster");
  await p.close();
}

async function teilPruefen(browser) {
  let user = null, antwort = null;
  const p = await angemeldet(browser, { user: () => user, token: () => antwort });
  await oeffnen(p);
  const am = (feld) => p.textContent(`#${feld}-fehler`);
  await speichern(p);
  pruefe((await am("pw-aktuell")) === "Bitte gib dein aktuelles Passwort ein." && (await am("pw-neu")).includes("mindestens 10") && (await fokus(p)) === "pw-aktuell", "leer: Hinweis an beiden Feldern");
  for (const [neues, text] of [["kurz", "mindestens 10"], ["Magdalena12", "leicht zu erraten"], [ALT, "dein bisheriges Passwort"]]) {
    await ausfuellen(p, ALT, neues);
    await speichern(p);
    pruefe((await am("pw-neu")).includes(text) && (await fokus(p)) === "pw-neu", `${neues}: ${text}`);
  }
  pruefe(auth(p).length === 0, "Regeln verletzt: nichts gesendet");

  await ausfuellen(p, "falsch", GUT);
  await speichern(p);
  await p.waitForFunction(() => document.querySelector("#pw-aktuell-fehler").textContent);
  pruefe((await am("pw-aktuell")) === "Das aktuelle Passwort stimmt nicht." && (await fokus(p)) === "pw-aktuell" && (await p.inputValue("#pw-neu")) === GUT, "falsches aktuelles Passwort: Meldung am Feld, Eingabe bleibt");
  pruefe((await token(p)) === "alt" && auth(p).length === 1, "falsches aktuelles Passwort: Sitzung bleibt");

  const allgemein = () => p.waitForSelector("#pw-fehler:not([hidden])").then(() => p.textContent("#pw-fehler"));
  antwort = { status: 429, body: { error_code: "over_request_rate_limit" } };
  await p.fill("#pw-aktuell", ALT);
  await speichern(p);
  pruefe((await allgemein()).includes("zu viele Versuche") && (await am("pw-aktuell")) === "", "429: verständlich");
  antwort = null;
  user = { status: 422, body: { error_code: "weak_password", msg: "weak" } };
  await speichern(p);
  await p.waitForFunction(() => document.querySelector("#pw-neu-fehler").textContent);
  pruefe((await am("pw-neu")).includes("zu einfach") && (await fokus(p)) === "pw-neu" && await p.isHidden("#pw-fehler"), "Server lehnt ab: Meldung am neuen Passwort");
  pruefe(auth(p).at(-1) === "logout?scope=local" && (await token(p)) === "alt", "Setzen gescheitert: frische Sitzung beendet, alte bleibt");
  user = { status: 500, body: {} };
  await speichern(p);
  pruefe((await allgemein()).includes("nicht sicher, ob"), "Störung beim Setzen: ehrlich, dass es unklar ist");
  pruefe(await offen(p) && (await token(p)) === "alt", "Störung beim Setzen: Fenster offen, Sitzung bleibt");
  sauber(p, "Prüfen");
  await p.close();
}

async function teilErfolg(browser) {
  let weiter;
  const p = await angemeldet(browser, { user: async () => { await new Promise((r) => { weiter = r; }); return null; } });
  await oeffnen(p);
  await ausfuellen(p, ALT, GUT);
  await p.press("#pw-neu", "Enter");
  await p.waitForFunction(() => document.querySelector("#passwort-formular button[type=submit]").disabled);
  while (!weiter) await p.waitForTimeout(20);
  await p.keyboard.press("Escape"); await p.keyboard.press("Escape"); await p.mouse.click(5, 5);
  pruefe(await offen(p) && await p.$$eval("#passwort-formular :is(button, input)", (a) => a.every((e) => e.disabled)), "während des Speicherns: alles gesperrt, Esc schließt nicht");
  weiter();
  await zu(p);
  await p.waitForFunction(() => document.querySelector("#passwort-status").textContent);
  pruefe((await status(p)) === ERFOLG && (await p.getAttribute("#passwort-status", "role")) === "status", "Erfolg: ruhige Bestätigung");
  pruefe(auth(p).join() === "token?grant_type=password,user,logout?scope=others", `Ablauf (${auth(p)})`);
  pruefe((await token(p)) === "frisch" && await p.isVisible("#ansicht-programm") && (await fokus(p)) === "passwort-aendern", "weiter angemeldet mit der frischen Sitzung, Fokus zurück");
  await oeffnen(p);
  pruefe((await status(p)) === "" && await p.$$eval("#passwort-formular :is(button, input)", (a) => a.every((e) => !e.disabled)), "wieder öffnen: Bestätigung weg, Felder frei");
  await p.keyboard.press("Escape");
  sauber(p, "Erfolg");
  await p.close();

  const q = await angemeldet(browser, { logout: (url) => (url.search.includes("others") ? { status: 500, body: {} } : null) });
  await oeffnen(q);
  await ausfuellen(q, ALT, GUT);
  await speichern(q);
  await zu(q);
  await q.waitForFunction(() => document.querySelector("#passwort-status").textContent);
  pruefe((await status(q)).startsWith("Dein Passwort ist geändert.") && (await status(q)).includes("Melde dich dort bitte selbst ab"), "andere Geräte nicht abgemeldet: ehrlich gesagt");
  await q.click("#abmelden");
  await q.waitForSelector("#ansicht-anmeldung:not([hidden])");
  pruefe((await status(q)) === "", "Abmelden: Bestätigung ist für die nächste Person weg");
  sauber(q, "andere Geräte");
  await q.close();
}

// Während des Prüfens geht ein Link aus einer Mail auf: Fenster zu, nichts ändern
async function teilLinkDazwischen(browser) {
  let weiter;
  const p = await angemeldet(browser, { token: async () => { await new Promise((r) => { weiter = r; }); return null; } });
  await oeffnen(p);
  await ausfuellen(p, ALT, GUT);
  await speichern(p);
  while (!weiter) await p.waitForTimeout(20);
  await p.evaluate(() => { location.hash = "#passwort=pkce_0123456789abcdef"; });
  await p.waitForSelector('[data-zugang="neu"]:not([hidden])');
  pruefe(!(await offen(p)), "Link dazwischen: Fenster zu");
  weiter();
  await p.waitForTimeout(200);
  pruefe(!auth(p).includes("user") && auth(p).at(-1) === "logout?scope=local" && (await token(p)) === "alt", "Link dazwischen: Passwort nicht geändert, alte Sitzung bleibt");
  pruefe((await fokus(p)) === "neu-passwort", `Link dazwischen: Fokus bleibt im neuen Fenster (${await fokus(p)})`);
  sauber(p, "Link dazwischen");
  await p.close();
}

async function teilAussehen(browser) {
  const GERAETE = [["handy", { width: 390, height: 844 }], ["ipad", { width: 820, height: 1180 }], ["ipad-quer", { width: 1180, height: 820 }], ["buero", { width: 1440, height: 900 }]];
  const bis = new Date(Date.now() + 5 * 86400000).toISOString();
  for (const [geraet, groesse] of GERAETE) {
    for (const [rolle, demoBis] of [["hr", null], ["ma", bis], ["sl", null]]) {
      const p = await angemeldet(browser, {}, { groesse, handy: geraet !== "buero", demoBis }, `${rolle}@demo.invalid`);
      const bild = async (name) => {
        for (const farbe of ["light", "dark"]) {
          await p.emulateMedia({ colorScheme: farbe });
          await p.screenshot({ path: `${OUT}/passwort-aendern-${name}-${rolle}-${geraet}-${farbe}.png` });
        }
      };
      if (await p.isVisible("#menue-knopf")) await p.click("#menue-knopf");
      pruefe(await p.isVisible("#passwort-aendern"), `${geraet} ${rolle}: Knopf da`);
      await p.locator("#passwort-aendern").scrollIntoViewIfNeeded();
      await bild("knopf");
      await oeffnen(p);
      if (rolle === "hr") {
        await ausfuellen(p, ALT, "Lampe");
        await speichern(p);
        await bild("fenster");
      }
      const klein = await p.$$eval("#passwort-aendern, #passwort-dialog :is(button, input:not([hidden]))", (k) => k
        .map((e) => [e.id || e.textContent || e.className, e.getBoundingClientRect()]).filter(([, r]) => r.height < 47.5 || r.width < 47.5).map(([n]) => n));
      pruefe(klein.length === 0, `${geraet} ${rolle}: alles mindestens 48 px (${klein.join(", ")})`);
      pruefe(await p.evaluate(() => { const d = document.querySelector("#passwort-dialog"); return d.scrollWidth <= d.clientWidth + 1 && document.documentElement.scrollWidth <= innerWidth + 1; }), `${geraet} ${rolle}: kein seitliches Scrollen`);
      await ausfuellen(p, ALT, GUT);
      await speichern(p);
      await zu(p);
      await p.waitForFunction(() => document.querySelector("#passwort-status").textContent);
      await p.waitForTimeout(100);
      pruefe(await p.$eval("#passwort-status", (e) => { const r = e.getBoundingClientRect(); return r.height > 10 && r.top >= 0 && r.bottom <= innerHeight; })
        && (await fokus(p)) === "passwort-aendern", `${geraet} ${rolle}: Bestätigung im Bild, Fokus auf dem Knopf`);
      await bild("fertig");
      sauber(p, `${geraet} ${rolle}`);
      await p.close();
    }
  }
}

(async () => {
  const server = await starteServer(APP);
  const browser = await chromium.launch();
  for (const teil of [teilFenster, teilPruefen, teilErfolg, teilLinkDazwischen, teilAussehen]) {
    try { await teil(browser); } catch (e) { pruefe(false, `${teil.name}: Abbruch: ${e.message.split("\n").slice(0, 4).join(" | ")}`); }
  }
  await browser.close();
  server.close();
  ende("Passwort-ändern-Tests bestanden");
})();
