// Schnelle Klicks, Doppelklicks und halbe Eingaben: Nichts geht verloren, nichts wird zweimal gesendet.
// Simulierte Antworten, nur erfundene Demo-Daten.
// Aufruf: NODE_PATH=$(npm root -g) node tests/ui/schnelle_klicks.test.js app /tmp/ui
const { chromium, demoDaten, starteServer, neueSeite, anmelden, pruefer, plus } = require("./mock.js");

const [APP = "app"] = process.argv.slice(2);
const { pruefe, ende } = pruefer();
const warte = (ms) => new Promise((r) => setTimeout(r, ms));
const inhalt = async (p, sel) => (await p.textContent(sel)).replace(/\s+/g, " ").trim();
const sauber = (p, was) => pruefe(p.jsFehler.length === 0, `${was}: keine JS-Fehler (${p.jsFehler.join("; ")})`);
const zu = (p, hash) => p.evaluate((h) => { location.hash = h; }, hash);

function daten() {
  const d = demoDaten();
  Object.assign(d.organisation[0], { tage_dazwischen_vor: 0, tage_dazwischen_nach: 1 });
  d.dienstverhaeltnis = [{ id: "neu1", befristet_bis: plus(100) }];
  d.mitarbeiter_sensibel = [{ mitarbeiter_id: "m1", sv_nummer: null, iban: "AT611904300234573201" }];
  d.stammdaten_aenderung = []; d.dokument = []; d.unterlagen_uebergabe = []; d.vertragsvorlage = []; d.vertragsabschnitt = [];
  d.onboarding_klaerung = [{ id: "kl1", dienstverhaeltnis_id: "d1", onboarding_unterlage_id: "b1", geschlossen_am: null }];
  d.lohnverrechner = [{ id: "l1", name: "Kanzlei", email: "lv@demo.invalid" }];
  d.austrittsart = [{ id: "a1", schluessel: "kuendigung", bezeichnung: "Kündigung", reihenfolge: 1, aktiv: true }];
  d.onboarding_unterlage = [{ id: "b1", bezeichnung: "Hausordnung", reihenfolge: 1, pflicht: true, gilt_fuer: "beide", aktiv: true, text: "Bitte lesen" },
    { id: "b2", bezeichnung: "Schlüssel", reihenfolge: 2, pflicht: true, gilt_fuer: "beide", aktiv: true, text: "" }];
  d.textbaustein = [{ id: "t1", gesellschaft_id: null, schluessel: "urlaub", titel: "Urlaub", text: "Nach Gesetz", reihenfolge: 1, aktiv: true }];
  for (const f of d.funktion) { f.anlegen_durch = []; f.taetigkeit = ""; }
  return d;
}
const kopf = (d, rolle) => {
  const r = d.rollen_recht.find((x) => x.rolle === rolle);
  return { dienstverhaeltnis_id: "d1", mitarbeiter_id: "m1", vorname: "Anna", nachname: "Berger", eintritt: plus(-40), status: "aktiv",
    rechte: { personendaten: r.sieht_personendaten, entgelt: r.sieht_entgelt, lohnverrechnung: true, dokumente: true, zentrale: true } };
};
const PERSONEN = [["d1", "Anna", "Berger"], ["d2", "Bernd", "Zweig"]];
const rpc = (d, extra = {}) => ({
  mitarbeiter_verzeichnis: () => PERSONEN.map(([id, vorname, nachname]) => ({ dienstverhaeltnis_id: id, vorname, nachname, funktion_id: "f2", standort_id: "s1",
    eintritt: plus(-40), austritt: null, erfasst_am: `${plus(-41)}T10:00:00Z`, beschaeftigungsart: "teilzeit", wochenstunden: 20, befristet_bis: null })),
  mitarbeiter_status: () => [], offene_punkte: () => [], uebermittlung_offen: () => [], arbeitgeber_offen_liste: () => [], austritt_verlauf: () => [],
  akte_kopf: (b, p) => kopf(d, p.rolle),
  onboarding_stand: () => [{ unterlage_id: "b1", bezeichnung: "Hausordnung", pflicht: true, status: "klaerung" }], ...extra });
async function neu(browser, email, extra) {
  const d = daten();
  const p = await neueSeite(browser, d, { rpc: rpc(d, extra) });
  p.daten = d;
  await anmelden(p, email);
  return p;
}

async function teilListe(browser) {
  console.log("\n# Mitarbeiterliste: Klick direkt nach dem Tippen");
  const p = await neu(browser, "hr@demo.invalid");
  await zu(p, "#mitarbeiter");
  await p.waitForSelector("#liste tr");
  await p.click("#filter [name=suche]");
  await p.keyboard.type("anna");
  const b = await p.locator("#liste a.name").boundingBox();
  await p.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
  await warte(200);
  pruefe(p.url().endsWith("#akte/d1/uebersicht"), `der erste Klick auf den Namen öffnet die Akte (${p.url()})`);
  await zu(p, "#mitarbeiter");
  await p.selectOption("#filter [name=status]", "ausgetreten");
  pruefe((await p.$$("#liste tr")).length === 0, "Auswahlfelder filtern weiterhin sofort");
  sauber(p, "Liste");
  await p.close();
}

async function ausfuellen(p) {
  const f = "#dienstzettel ";
  await p.selectOption(`${f}[name=funktion]`, "f1");
  await p.selectOption(`${f}[name=standort]`, "s1");
  await p.selectOption(`${f}[name=beschaeftigungsart]`, "teilzeit");
  await p.selectOption(`${f}[name=anrede]`, "Frau");
  const w = { vorname: "Petra", nachname: "Test", geburtsdatum: "1990-01-01", strasse: "Weg 1", plz: "8700", ort: "Leoben", telefon: "+43 660 1234567",
    email: "p@demo.invalid", staatsangehoerigkeit: "Österreich", netto: "1000", sv_nummer: "1238\u00a0010190", iban: "at61\u00a01904\u00a03002\u00a03457\u00a03201",
    eintritt: plus(20), wochenstunden: "20", arbeitstage: "5" };
  for (const [name, wert] of Object.entries(w)) await p.fill(`${f}[name=${name}]`, wert);
}

async function teilDienstzettel(browser) {
  console.log("\n# Dienstzettel speichern");
  const gesendet = [];
  const p = await neu(browser, "admin@demo.invalid", { dienstzettel_erfassen: (b) => { gesendet.push(b); return "neu1"; } });
  await zu(p, "#erfassen");
  await ausfuellen(p);
  await p.route("**/rest/v1/dienstverhaeltnis?**", (r) => r.abort());
  await p.click("#speichern");
  await p.waitForSelector("#gespeichert:not([hidden])");
  pruefe(await p.isHidden("#speicher-fehler") && (await inhalt(p, "#gespeichert-text")).startsWith("Petra Test ist ab"), "gespeichert, auch wenn das Nachlesen der Befristung scheitert");
  pruefe(gesendet.length === 1 && gesendet[0].p_iban === "AT611904300234573201" && gesendet[0].p_sv_nummer === "1238010190",
    `IBAN und Versicherungsnummer ohne (geschützte) Leerzeichen gesendet (${gesendet[0]?.p_iban}, ${gesendet[0]?.p_sv_nummer})`);
  await zu(p, "#mitarbeiter");
  await p.click("#liste-neu");
  await p.waitForSelector("#dienstzettel:not([hidden])");
  pruefe(await p.isHidden("#gespeichert") && (await p.inputValue("#dienstzettel [name=vorname]")) === "", "„Neuer Mitarbeiter“ danach: leeres Formular statt alter Bestätigung");
  await ausfuellen(p);
  await p.click("#speichern");
  await p.waitForSelector("#gespeichert:not([hidden])");
  await p.click('.navigation [data-ziel="erfassen"]');
  pruefe(await p.isVisible("#dienstzettel"), "auch wenn die Seite noch offen ist");
  // Geburtsdatum in der Zukunft
  await p.fill("#dienstzettel [name=geburtsdatum]", plus(400));
  await p.locator("#dienstzettel [name=geburtsdatum]").blur();
  pruefe((await inhalt(p, "#dienstzettel label:has([name=geburtsdatum])")).includes("liegt in der Zukunft"), "Geburtsdatum in der Zukunft: verständliche Meldung");
  sauber(p, "Dienstzettel");
  await p.close();
}

async function teilEinstellungen(browser) {
  console.log("\n# Einstellungen: schnelle Häkchen und halbe Eingaben");
  const p = await neu(browser, "admin@demo.invalid");
  await zu(p, "#einstellungen");
  await p.waitForSelector("#onboarding-einstellungen input");
  await warte(150);
  // Zuerst: Formulare mit eigenem Knopf behalten ihre Eingaben; der offene Text einer Unterlage bleibt offen
  await p.fill("#regeln [name=probezeit_monate]", "2");
  await p.fill("#austritt-regeln [name=abmeldefrist_tage]", "9");
  await p.route("**/rest/v1/funktion?id=*", async (r) => { await warte(250); await r.fallback(); });
  const haken = "#funktionen input[data-id=f1][data-rolle]";
  await p.evaluate((h) => { for (const x of document.querySelectorAll(h)) x.click(); }, haken);
  await p.click("#funktionen textarea[data-id=f2]");
  await p.keyboard.type("Beratung ");
  await warte(700);
  await p.keyboard.type("der Kunden");
  pruefe(JSON.stringify([...p.daten.funktion[0].anlegen_durch].sort()) === '["bereichsleitung","standortleitung"]', `beide Häkchen gespeichert (${p.daten.funktion[0].anlegen_durch})`);
  pruefe((await p.$$eval(haken, (e) => e.every((x) => x.checked))), "beide Häkchen sichtbar gesetzt");
  pruefe((await p.inputValue("#funktionen textarea[data-id=f2]")) === "Beratung der Kunden", "Tippen in einem anderen Feld läuft ungestört weiter");
  await p.click("#rechte input[data-rolle=verwaltung][data-feld=sieht_personendaten]");
  await warte(700);
  pruefe(p.daten.funktion[1].taetigkeit === "Beratung der Kunden", "danach wird auch dieser Text gespeichert");
  pruefe(p.daten.rollen_recht.find((r) => r.rolle === "verwaltung").sieht_personendaten === true, "Klick direkt aus dem Textfeld kommt an");
  pruefe((await p.inputValue("#regeln [name=probezeit_monate]")) === "2" && (await p.inputValue("#austritt-regeln [name=abmeldefrist_tage]")) === "9", "Regeln: eingetippte Zahlen bleiben stehen");
  await p.click("#regeln button[type=submit]");
  await warte(300);
  pruefe(p.daten.organisation[0].probezeit_monate === 2, "Regeln gespeichert");

  // Reihenfolge ändern baut die Tabelle um: offener Text und angefangene Eingabe bleiben und werden gespeichert
  await p.route("**/rest/v1/onboarding_unterlage?id=*", async (r) => { await warte(250); await r.fallback(); });
  await p.click('#onboarding-einstellungen [data-text="b2"]');
  await p.fill("#onboarding-einstellungen input[data-id=b1][data-feld=bezeichnung]", "Hausordnung neu");
  await p.click("#onboarding-einstellungen textarea[data-id=b2]");
  await p.keyboard.type("Schlüssel bitte ");
  p.daten.onboarding_unterlage.reverse();
  await warte(500);
  pruefe((await p.$eval("#onboarding-einstellungen th input", (e) => e.dataset.id)) === "b2", "Tabelle ist neu aufgebaut");
  pruefe((await p.inputValue("#onboarding-einstellungen textarea[data-id=b2]")) === "Schlüssel bitte " && await p.isVisible("#onboarding-einstellungen textarea[data-id=b2]"), "offener Text bleibt offen, mit dem Getippten");
  await p.click("#regeln [name=max_stunden_tag]");
  await warte(500);
  pruefe(p.daten.onboarding_unterlage.find((u) => u.id === "b2").text === "Schlüssel bitte ", "und wird beim Verlassen gespeichert");

  // Abgelehnte Änderung: Häkchen zeigt wieder den gespeicherten Stand
  await p.route("**/rest/v1/rollen_recht?**", (r) => (r.request().method() === "PATCH" ? r.fulfill({ status: 403, contentType: "application/json", body: '{"message":"Nicht erlaubt."}' }) : r.fallback()));
  await p.click("#rechte input[data-rolle=hr][data-feld=sieht_kontakt]");
  await warte(300);
  pruefe(await p.isChecked("#rechte input[data-rolle=hr][data-feld=sieht_kontakt]") && (await inhalt(p, "#einstellungen-status")).startsWith("Nicht gespeichert"), "abgelehnt: Häkchen springt zurück, Meldung steht da");
  sauber(p, "Einstellungen");
  await p.close();
}

async function teilDoppelklick(browser) {
  console.log("\n# Doppelklick sendet einmal");
  const zahl = {};
  const zaehlen = (name) => async () => { zahl[name] = (zahl[name] || 0) + 1; await warte(250); return null; };
  const p = await neu(browser, "admin@demo.invalid", { sv_nummer_nachtragen: zaehlen("sv"), klaerung_schliessen: zaehlen("klaerung"), onboarding_vermerken: zaehlen("ablehnung") });
  await zu(p, "#akte/d1/lohn");
  await p.click("#sv-oeffnen");
  await p.fill("#sv-form input", "1238010190");
  await p.dblclick("#sv-form button[type=submit]");
  await warte(500);
  await zu(p, "#akte/d1/dokumente");
  await p.click("[data-klaerung]");
  await p.fill("#klaerung-form [name=vermerk]", "in Ordnung");
  await p.dblclick("#klaerung-form button[type=submit]");
  await warte(500);
  await p.click("#hochladen-oeffnen");
  await p.selectOption("#hochladen-form [name=kategorie]", "onboarding");
  await p.selectOption("#hochladen-form [name=unterlage]", "b1");
  await p.click("#hochladen-form [data-aktion=vermerk]");
  await p.fill("#hochladen-form [name=vermerk]", "mündlich abgelehnt");
  await p.dblclick("#hochladen-form [data-aktion=vermerk-speichern]");
  await warte(500);
  await zu(p, "#einstellungen");
  await p.waitForSelector("#austrittsarten-einstellungen input");
  await warte(150);
  for (const tabelle of ["onboarding_unterlage", "austrittsart", "textbaustein"]) {
    await p.route(`**/rest/v1/${tabelle}`, async (r) => { await warte(250); await r.fallback(); });
  }
  for (const [form, tabelle] of [["onboarding-neu", "onboarding_unterlage"], ["austrittsart-neu", "austrittsart"], ["textbaustein-neu", "textbaustein"]]) {
    const vorher = p.daten[tabelle].length;
    await p.fill(`#${form} [name=${form === "textbaustein-neu" ? "titel" : "bezeichnung"}]`, "Doppelt");
    await p.dblclick(`#${form} button[type=submit]`);
    await warte(500);
    zahl[tabelle] = p.daten[tabelle].length - vorher;
  }
  for (const name of ["sv", "klaerung", "ablehnung", "onboarding_unterlage", "austrittsart", "textbaustein"]) pruefe(zahl[name] === 1, `${name}: einmal gesendet (${zahl[name]})`);
  sauber(p, "Doppelklick");
  await p.close();
}

async function teilStartseite(browser) {
  console.log("\n# Startseite: „Nichts Dringendes“ nur, wenn es stimmt");
  const punkt = [{ art: "dienstzettel", beschreibung: "Dienstzettel fehlt", dienstverhaeltnis_id: "d1", vorname: "Anna", nachname: "Berger" }];
  for (const [was, antwort, ruhig, fehlt] of [["offene Punkte da", () => punkt, false, false], ["nicht geladen", () => ({ status: 500, body: {} }), false, true], ["nichts offen", () => [], true, false]]) {
    const p = await neu(browser, "hr@demo.invalid", { offene_punkte: antwort });
    await p.waitForSelector("#start-inhalt h2");
    const t = await inhalt(p, "#start-inhalt");
    pruefe(t.includes("Nichts Dringendes") === ruhig && t.includes("Gerade nicht geladen: Offene Punkte") === fehlt, `${was}: ${ruhig ? "ruhiger Satz" : fehlt ? "Hinweis, dass etwas fehlt" : "kein Widerspruch"}`);
    sauber(p, was);
    await p.close();
  }
}

(async () => {
  const server = await starteServer(APP);
  // Anfragen, die beim Schließen einer Seite noch laufen, dürfen nie beim echten Server ankommen
  const browser = await chromium.launch({ args: ["--proxy-server=http://localhost:9", "--proxy-bypass-list=localhost"] });
  try {
    for (const teil of [teilListe, teilDienstzettel, teilEinstellungen, teilDoppelklick, teilStartseite]) {
      await teil(browser).catch((e) => pruefe(false, `${teil.name} abgebrochen: ${e.message.split("\n").slice(0, 4).join(" ")}`));
    }
  } finally {
    await browser.close();
    server.close();
  }
  ende("Schnelle Klicks: alles in Ordnung");
})();
