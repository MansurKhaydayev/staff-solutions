// Belastungstest für Eingaben: verlorene Antworten, doppelte Personen, Zurück während des Speicherns, seltsame Zeichen,
// andere Zeitzone, Server ohne Antwort, Hochladen mit Abbruch. Simulierte Antworten, nur erfundene Demo-Daten.
// Aufruf: NODE_PATH=$(npm root -g) node tests/ui/stress_eingaben.test.js app /tmp/ui
const fs = require("fs");
const { chromium, demoDaten, starteServer, neueSeite, anmelden, pruefer, plus, ADRESSE } = require("./mock.js");

const [APP = "app", BILDER = "/tmp/ui"] = process.argv.slice(2);
fs.mkdirSync(BILDER, { recursive: true });
const { pruefe, ende } = pruefer();
const warte = (ms) => new Promise((r) => setTimeout(r, ms));
const inhalt = async (p, sel) => (await p.textContent(sel)).replace(/\s+/g, " ").trim();
const sauber = (p, was) => pruefe(p.jsFehler.length === 0, `${was}: keine JS-Fehler (${p.jsFehler.join("; ")})`);
const zu = (p, hash) => p.evaluate((h) => { location.hash = h; }, hash);
const F = "#dienstzettel ";
const REISEPASS = "Bitte in lateinischen Buchstaben schreiben, wie im Reisepass.";
const LANGE_MAIL = "alexandra.maximiliana.hohenlohe-langenburg@privaterelay.appleid.com";

function daten() {
  const d = demoDaten();
  Object.assign(d.organisation[0], { tage_dazwischen_vor: 0, tage_dazwischen_nach: 1 });
  Object.assign(d, { dienstverhaeltnis: [{ id: "neu1", befristet_bis: plus(100) }], stammdaten_aenderung: [], dokument: [], unterlagen_uebergabe: [],
    vertragsvorlage: [], vertragsabschnitt: [], lohnverrechner: [], austrittsart: [], onboarding_unterlage: [], textbaustein: [],
    mitarbeiter_sensibel: [{ mitarbeiter_id: "m1", sv_nummer: "1238010190", iban: "AT611904300234573201", bic: "", staatsangehoerigkeit: "Österreich" }] });
  return d;
}
const PERSON = { dienstverhaeltnis_id: "d1", mitarbeiter_id: "m1", vorname: "Anna", nachname: "Berger", eintritt: plus(-40), telefon: "+43 660 1", email: LANGE_MAIL };
const rpc = (extra) => ({
  mitarbeiter_verzeichnis: () => [{ ...PERSON, funktion_id: "f2", standort_id: "s1", austritt: null, erfasst_am: `${plus(-41)}T10:00:00Z`,
    beschaeftigungsart: "teilzeit", wochenstunden: 20, befristet_bis: null }],
  mitarbeiter_status: () => [], offene_punkte: () => [], uebermittlung_offen: () => [], arbeitgeber_offen_liste: () => [], austritt_verlauf: () => [],
  organigramm: () => [{ ...PERSON, vorname: "😀Mia", funktion_id: "f3", ebene: "standort", standort_id: "s1", betreut: null, austritt: null, akte: true }],
  akte_kopf: (b) => ({ ...PERSON, dienstverhaeltnis_id: b.p_dienstverhaeltnis_id, status: "aktiv", strasse: "Weg 1", plz: "8700", ort: "Leoben", anrede: "Frau", geburtsdatum: "1990-01-01",
    rechte: { kontakt: true, personendaten: true, entgelt: true, lohnverrechnung: true, dokumente: true, zentrale: true } }),
  onboarding_stand: () => [], ...extra });
async function neu(browser, extra = {}, optionen = {}) {
  const p = await neueSeite(browser, daten(), { rpc: rpc(extra), ...optionen });
  await anmelden(p, "admin@demo.invalid");
  return p;
}
async function ausfuellen(p, w = {}) {
  for (const [n, v] of Object.entries({ funktion: "f1", standort: "s1", beschaeftigungsart: "teilzeit", anrede: "Frau" })) await p.selectOption(`${F}[name=${n}]`, v);
  const werte = { vorname: "Petra", nachname: "Test", geburtsdatum: "1990-01-01", strasse: "Weg 1", plz: "8700", ort: "Leoben", telefon: "+43 660 1234567",
    email: "p@example.com", staatsangehoerigkeit: "Österreich", netto: "1000", sv_nummer: "1238010190", iban: "AT611904300234573201", bic: "", eintritt: plus(20),
    wochenstunden: "20", arbeitstage: "5", ...w };
  for (const [n, v] of Object.entries(werte)) await p.fill(`${F}[name=${n}]`, v);
}
const gespeichert = (p) => p.waitForSelector("#gespeichert:not([hidden])");
const feldFehler = (p, n) => p.textContent(`#fehler-${n}`);

async function teilEinmal(browser) {
  console.log("\n# Dienstzettel: Antwort geht verloren");
  const g = [];
  const p = await neu(browser, { dienstzettel_speichern: (b) => { g.push(b); return { dienstverhaeltnis_id: "neu1", ...(g.length > 1 ? { wiederholt: true } : {}) }; } });
  await zu(p, "#erfassen"); await ausfuellen(p, { bic: "giba at ww xxx" });
  let weg = true;
  await p.route("**/rpc/dienstzettel_speichern", (r) => {
    if (!weg) return r.fallback();
    weg = false; g.push(r.request().postDataJSON());
    return r.abort("connectionreset");
  });
  await p.click("#speichern");
  await p.waitForSelector("#speicher-fehler:not([hidden])");
  const m = await inhalt(p, "#speicher-fehler");
  pruefe(/^Die Verbindung ist abgebrochen\. Vielleicht .* schon gespeichert\. .*Mitarbeiterliste/.test(m), `Meldung ist ehrlich: ${m}`);
  pruefe(await p.isEnabled("#speichern"), "Knopf ist wieder frei");
  await p.click("#speichern"); await gespeichert(p);
  pruefe(g.length === 2 && g[0].p_vorgang === g[1].p_vorgang && /^[0-9a-f-]{36}$/.test(g[0].p_vorgang), "noch einmal gesendet mit derselben Vorgangsnummer");
  pruefe(g[1].p_trotzdem === false && g[1].p_angaben.p_vorname === "Petra" && g[1].p_angaben.p_bic === "GIBAATWWXXX", "Angaben vollständig");
  await p.click("#naechster"); await ausfuellen(p, { bic: "giba at ww xxx" }); await p.click("#speichern"); await gespeichert(p);
  pruefe(g[2].p_vorgang !== g[1].p_vorgang, "neues Formular, neue Nummer, auch bei gleichen Angaben");
  await p.click("#naechster"); await ausfuellen(p); weg = true; await p.click("#speichern"); await p.waitForSelector("#speicher-fehler:not([hidden])");
  await p.fill(`${F}[name=ort]`, "Graz"); await p.click("#speichern"); await gespeichert(p);
  pruefe(g[3].p_vorgang !== g[4].p_vorgang, "geänderte Angaben, neue Nummer");
  sauber(p, "Verlorene Antwort"); await p.close();

  // Datenbank noch ohne Migration 054
  const alt = [];
  const q = await neu(browser, { dienstzettel_erfassen: (b) => { alt.push(b); return "neu1"; } });
  await zu(q, "#erfassen"); await ausfuellen(q); await q.click("#speichern"); await gespeichert(q);
  pruefe(alt.length === 1 && alt[0].p_vorname === "Petra" && (await q.getAttribute("#mappe-oeffnen", "href")) === "#mappe/neu1", "ältere Datenbank: speichert wie bisher");
  await q.click("#naechster"); await ausfuellen(q);
  await q.route("**/rpc/dienstzettel_erfassen", (r) => r.abort("connectionreset")); await q.click("#speichern"); await q.waitForSelector("#speicher-fehler:not([hidden])");
  pruefe((await inhalt(q, "#speicher-fehler")).startsWith("Die Verbindung ist abgebrochen."), "ältere Datenbank: dieselbe Meldung");
  await q.close();
}

async function teilDoppelt(browser) {
  console.log("\n# Dienstzettel: Person gibt es vielleicht schon");
  const g = [];
  const doppelt = [{ dienstverhaeltnis_id: "d1", vorname: "Anna", nachname: "<b>Berger", arbeitsort: "DemoFit Leoben", eintritt: "2024-02-01", austritt: "2025-03-31" },
    { dienstverhaeltnis_id: "d2", vorname: "Anna", nachname: "Berger", arbeitsort: "Graz", eintritt: "2026-02-01", austritt: null }];
  const p = await neu(browser, { dienstzettel_speichern: (b) => { g.push(b); return b.p_trotzdem ? { dienstverhaeltnis_id: "neu1" } : { doppelt }; } });
  await zu(p, "#erfassen"); await ausfuellen(p, { vorname: "Anna", nachname: "Berger" });
  await p.click("#speichern"); await p.waitForSelector("#doppelt-hinweis:not([hidden])");
  const h = await inhalt(p, "#doppelt-hinweis");
  pruefe(h.startsWith("Diese Person gibt es vielleicht schon. Gespeichert ist noch nichts. Anna <b>Berger, DemoFit Leoben, ab 01.02.2024, ausgetreten am 31.03.2025"), `Hinweis mit Name, Ort und Datum: ${h}`);
  pruefe((await p.getAttribute("#doppelt-hinweis", "role")) === "alert" && !(await p.isVisible("#speicher-fehler")) && !(await p.isVisible("#gespeichert")), "Hinweis wird vorgelesen, nichts gilt als gespeichert");
  pruefe(!(await p.isVisible("#speichern")), "nur ein Knopf: „Trotzdem neu anlegen“");
  pruefe(await p.evaluate(() => document.activeElement.id === "doppelt-hinweis"), "Fokus steht auf dem Hinweis");
  // Der Speichern-Knopf stand am unteren Rand: Der ganze Hinweis samt Knopf muss trotzdem zu sehen sein
  for (const [breite, hoehe] of [[390, 844], [820, 1180], [1180, 820], [1440, 900]]) {
    await p.setViewportSize({ width: breite, height: hoehe });
    await p.fill(`${F}[name=ort]`, `Ort ${"abcdefghij"[breite % 10]}`);
    await p.$eval("#speichern", (k) => k.scrollIntoView({ block: "end", behavior: "instant" }));
    await p.$eval("#speichern", (k) => { document.activeElement.blur(); k.click(); }); await p.waitForSelector("#doppelt-hinweis:not([hidden])"); await warte(500);
    const k = await p.locator("#doppelt-hinweis button").boundingBox();
    pruefe(k.y >= 0 && k.y + k.height <= hoehe, `${breite}: Knopf im Hinweis ist ohne Rollen zu sehen (${Math.round(k.y + k.height)} von ${hoehe} px)`);
  }
  g.splice(0, g.length, g.at(-1));
  for (const [name, breite, hoehe] of [["handy", 390, 844], ["ipad", 820, 1180], ["buero", 1440, 900]]) {
    await p.setViewportSize({ width: breite, height: hoehe });
    await p.locator("#doppelt-hinweis").scrollIntoViewIfNeeded();
    pruefe(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name}: nichts ragt hinaus`);
    pruefe((await p.locator("#doppelt-hinweis button").boundingBox()).height >= 48, `${name}: Knopf ist groß genug`);
    await warte(400);
    await p.screenshot({ path: `${BILDER}/doppelt-${name}.png` });
  }
  await p.click("#doppelt-hinweis a >> nth=0"); await p.waitForSelector("#seite-akte:not([hidden])");
  pruefe(p.url().endsWith("#akte/d1/uebersicht"), "Link öffnet die Akte");
  await p.goBack(); await p.waitForSelector("#seite-erfassen:not([hidden])");
  pruefe((await p.inputValue(`${F}[name=nachname]`)) === "Berger" && await p.isVisible("#doppelt-hinweis"), "zurück: Formular und Hinweis sind noch da");
  await p.fill(`${F}[name=ort]`, "Graz");
  pruefe(!(await p.isVisible("#doppelt-hinweis")), "nach einer Änderung verschwindet der Hinweis");
  await p.click("#speichern"); await p.click("#doppelt-hinweis button"); await gespeichert(p);
  pruefe(g.length === 3 && g[2].p_trotzdem === true && g[1].p_trotzdem === false && g[1].p_vorgang === g[2].p_vorgang, "„Trotzdem neu anlegen“ speichert");
  await p.click("#naechster");
  pruefe(!(await p.isVisible("#doppelt-hinweis")), "neues Formular ohne Hinweis");
  sauber(p, "Doppelte Person"); await p.close();
}

async function teilZurueck(browser) {
  console.log("\n# Dienstzettel: Zurück während des Speicherns");
  const p = await neu(browser, { dienstzettel_speichern: async () => { await warte(400); return { dienstverhaeltnis_id: "neu1" }; } });
  await zu(p, "#start"); await zu(p, "#erfassen"); await ausfuellen(p);
  await p.click("#speichern"); await p.goBack(); await warte(700);
  pruefe(!(await p.isVisible("#seite-erfassen")), "eine andere Seite ist offen");
  await p.click('[data-ziel="erfassen"]'); await warte(150);
  pruefe(await p.isVisible("#gespeichert") && /Petra Test/.test(await p.textContent("#gespeichert-text")), "beim Zurückkommen ist die Bestätigung zu sehen");
  await p.click('[data-ziel="erfassen"]'); await warte(100);
  pruefe(await p.isVisible("#dienstzettel") && (await p.inputValue(`${F}[name=vorname]`)) === "", "danach kommt ein leeres Formular");
  await ausfuellen(p); await p.click("#speichern"); await gespeichert(p); await zu(p, "#start"); await warte(50); await p.click('[data-ziel="erfassen"]'); await warte(100);
  pruefe(await p.isVisible("#dienstzettel"), "schon gesehene Bestätigung: gleich ein leeres Formular");
  sauber(p, "Zurück"); await p.close();
}

async function teilZeichen(browser) {
  console.log("\n# Unsichtbare Zeichen, andere Schriften, Längen");
  const g = [], aend = [];
  const p = await neu(browser, { dienstzettel_speichern: (b) => { g.push(b.p_angaben); return { dienstverhaeltnis_id: "neu1" }; },
    stammdaten_aendern: (b) => { aend.push(b.p_werte); return "dok"; } });
  await zu(p, "#erfassen");
  await ausfuellen(p, { vorname: "\u200B", nachname: "محمد", strasse: "\u00A0", ort: "Graz 😀", email: "👻@example.com" });
  await p.click("#speichern"); await warte(100);
  pruefe(g.length === 0, "nichts gesendet");
  for (const [n, m] of [["vorname", "Vorname fehlt."], ["nachname", REISEPASS], ["strasse", "Straße fehlt."], ["ort", REISEPASS], ["email", "Bitte eine gültige E-Mail-Adresse."]]) {
    const ist = await feldFehler(p, n); pruefe(ist === m, `${n}: ${ist}`);
  }
  await p.screenshot({ path: `${BILDER}/zeichen.png` });
  await ausfuellen(p, { vorname: " Nguyễn\u200B  Thị\u00A0Hồng ", nachname: "O’Brien-Şahin", ort: "Łódź", strasse: "Þórsgata\u00AD 1/2", telefon: "+43\u00A0660 1234567", email: "mia\u200B@example.com" });
  await p.click("#speichern"); await gespeichert(p);
  pruefe(JSON.stringify([g[0].p_vorname, g[0].p_nachname, g[0].p_ort, g[0].p_strasse, g[0].p_telefon, g[0].p_email]) ===
    JSON.stringify(["Nguyễn Thị Hồng", "O’Brien-Şahin", "Łódź", "Þórsgata 1/2", "+43 660 1234567", "mia@example.com"]), `gesäubert gesendet: ${JSON.stringify(g[0])}`);
  await p.click("#naechster");
  const grenzen = { vorname: 100, nachname: 100, strasse: 120, ort: 80, telefon: 30, email: 254, staatsangehoerigkeit: 60 };
  const ist = await p.$eval("#dienstzettel", (f, n) => Object.fromEntries(n.map((x) => [x, f.elements[x].maxLength])), Object.keys(grenzen));
  pruefe(JSON.stringify(ist) === JSON.stringify(grenzen), `Längen im Formular: ${JSON.stringify(ist)}`);
  await ausfuellen(p); await p.$eval(`${F}[name=nachname]`, (e) => { e.value = "x".repeat(101); }); await p.click("#speichern"); await warte(100);
  pruefe((await feldFehler(p, "nachname")) === "Höchstens 100 Zeichen.", "zu lang wird gemeldet");

  await zu(p, "#akte/d1/uebersicht"); await p.click("#aenderung-personendaten button");
  pruefe((await p.$eval("#aenderung-form [name=nachname]", (e) => e.maxLength)) === 100, "Akte: Länge begrenzt");
  await p.fill("#aenderung-form [name=nachname]", "张伟"); await p.fill("#aenderung-form [name=grund]", "\u200B"); await p.click("#aenderung-form [type=submit]");
  pruefe((await p.textContent("#aenderung-form [data-fehler=nachname]")) === REISEPASS && (await p.textContent("#aenderung-form [data-fehler=grund]")) === "Bitte einen Grund angeben." && !aend.length, "Akte: andere Schrift und unsichtbarer Grund abgelehnt");
  await p.fill("#aenderung-form [name=nachname]", " Żółć\u200B "); await p.fill("#aenderung-form [name=grund]", "Heirat"); await p.click("#aenderung-form [type=submit]"); await warte(200);
  pruefe(JSON.stringify(aend) === '[{"nachname":"Żółć"}]', `Akte: gesäubert gesendet ${JSON.stringify(aend)}`);
  sauber(p, "Zeichen"); await p.close();
}

async function teilAnzeige(browser) {
  console.log("\n# Avatar, lange Mail-Adresse, Laden, Demo-Datum");
  let langsam = 0;
  const p = await neu(browser, { mitarbeiter_verzeichnis: async () => { await warte(langsam); return [{ ...PERSON, vorname: "😀Mia", nachname: "🇦🇹Huber", funktion_id: "f2", standort_id: "s1",
    austritt: null, erfasst_am: `${plus(-41)}T10:00:00Z`, wochenstunden: 20 }]; } });
  await warte(300);
  await p.evaluate(() => { sessionStorage.clear(); }); await p.reload(); langsam = 0;
  await anmelden(p, "hr@demo.invalid"); await warte(300); langsam = 500;
  await zu(p, "#mitarbeiter"); await warte(100);
  pruefe(await p.isVisible("#liste-leer") && (await inhalt(p, "#liste-leer")) === "Wird geladen …", `Liste sagt, dass sie lädt: ${await inhalt(p, "#liste-leer")}`);
  await p.waitForSelector("#liste tr"); pruefe(!(await p.isVisible("#liste-leer")), "danach ist der Hinweis weg");
  const halb = (s) => /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(^|[^\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(s);
  const av = await p.$eval("#liste .avatar", (e) => e.dataset.i); pruefe(av.length > 2 && !halb(av), `Liste: Avatar mit ganzem Zeichen (${av})`);
  await zu(p, "#organigramm"); await p.waitForSelector(".org-person .avatar");
  const org = await p.$$eval(".org-person .avatar", (l) => l.map((e) => e.dataset.i)); pruefe(org.length && !org.some(halb), `Organigramm: ganze Zeichen (${org})`);
  await zu(p, "#akte/d1/uebersicht"); await p.waitForSelector('#akte-inhalt a[href^="mailto:"]');
  pruefe(/<wbr>@/.test(await p.innerHTML('#akte-inhalt a[href^="mailto:"]')) && (await p.textContent('#akte-inhalt a[href^="mailto:"]')) === LANGE_MAIL, "Akte: lange Mail-Adresse darf umbrechen");
  await zu(p, "#einstellungen"); await warte(300);
  pruefe((await inhalt(p, "#einstellungen-status")) === "", "Einstellungen: kein Hinweis bleibt stehen");
  sauber(p, "Anzeige"); await p.close();

  // Gerät in einer anderen Zeitzone: Datum wie in Wien
  const kontext = await browser.newContext({ timezoneId: "Pacific/Kiritimati" });
  const bis = "2027-01-05T14:00:00Z";
  const q = await neueSeite(kontext, daten(), { rpc: rpc({}), demoBis: bis });
  await q.clock.setFixedTime(new Date("2026-12-29T14:00:00Z"));
  await anmelden(q, "admin@demo.invalid");
  pruefe(/^Demo bis 5\.1\.2027/.test(await inhalt(q, "#demo-hinweis")), `Demo-Datum in Wiener Zeit: ${await inhalt(q, "#demo-hinweis")}`);
  await zu(q, "#akte/d1/uebersicht"); await q.click("#aenderung-personendaten button");
  pruefe((await q.inputValue("#aenderung-form [name=gueltig_ab]")) === "2026-12-29", "Akte: „heute“ ist der Tag in Wien");
  await q.close(); await kontext.close();

  const a = await neueSeite(browser, daten(), { rpc: rpc({}), demoBis: new Date(Date.now() - 1000).toISOString() });
  await a.goto(ADRESSE); await a.fill("#anmelde-email", "admin@demo.invalid"); await a.fill("#anmelde-passwort", "x"); await a.click("#anmelde-formular [type=submit]");
  await a.waitForSelector("#anmelde-fehler:not([hidden])");
  pruefe(/neue Demo mit derselben E-Mail-Adresse ist etwa eine Stunde nach dem Ablauf möglich/.test(await a.textContent("#anmelde-fehler")), "abgelaufene Demo: wann eine neue möglich ist");
  await a.close();
}

async function teilNieEineAntwort(browser) {
  console.log("\n# Server antwortet nie");
  const p = await neu(browser);
  await zu(p, "#erfassen"); await ausfuellen(p);
  await p.clock.install();
  await p.route("**/rpc/dienstzettel_speichern", () => {});
  await p.click("#speichern"); await warte(100);
  await p.clock.runFor(59000);
  pruefe(await p.isDisabled("#speichern"), "nach 59 Sekunden wartet es noch");
  await p.clock.runFor(2000); await warte(100);
  pruefe(await p.isEnabled("#speichern") && (await inhalt(p, "#speicher-fehler")).startsWith("Die Verbindung ist abgebrochen."), "nach einer Minute: Meldung, Knopf wieder frei");
  sauber(p, "Nie eine Antwort"); await p.close();
}

async function teilHochladen(browser) {
  console.log("\n# Unterlage hochladen");
  const pfade = [], eingetragen = [];
  let verloren = true, scheitert = true;
  const oben = new Set();
  const PDF = { name: "zeugnis.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4 test") };
  const p = await neu(browser, { dokument_ablegen: (b) => { eingetragen.push(b); return scheitert ? { status: 503, body: {} } : "x"; } });
  await p.route("**/storage/v1/object/personalakte/**", async (r) => {
    const pfad = r.request().url().split("personalakte/")[1];
    pfade.push(pfad); await warte(300);
    if (oben.has(pfad)) return r.fulfill({ status: 400, contentType: "application/json", body: '{"statusCode":"409","error":"Duplicate","message":"The resource already exists"}' });
    oben.add(pfad);
    if (verloren) { verloren = false; return r.abort("connectionreset"); }
    return r.fulfill({ status: 200, contentType: "application/json", body: "{}" });
  });
  const H = "#hochladen-form ", AB = `${H}[data-aktion=abbrechen]`, SENDEN = `${H}[type=submit]`;
  const oeffnen = async () => { await p.click("#hochladen-oeffnen"); await p.selectOption(`${H}[name=kategorie]`, "sonstiges"); await p.fill(`${H}[name=bezeichnung]`, "Zeugnis"); await p.setInputFiles(`${H}[name=datei]`, PDF); };
  await zu(p, "#akte/d1/dokumente"); await oeffnen();

  await p.evaluate(() => { const f = File.prototype.arrayBuffer; File.prototype.arrayBuffer = async function () { File.prototype.arrayBuffer = f; throw new DOMException("weg", "NotReadableError"); }; });
  await p.click(SENDEN); await warte(100);
  pruefe((await p.textContent(`${H}.fehler`)) === "Die Datei konnte nicht gelesen werden. Bitte wähle sie noch einmal aus." && !pfade.length && await p.isEnabled(SENDEN), "Datei nicht lesbar: klare Meldung, nichts gesendet");

  await p.click(SENDEN); await warte(100);
  pruefe((await inhalt(p, SENDEN)) === "Wird hochgeladen …" && await p.isDisabled(AB) && await p.isDisabled(`${H}[name=bezeichnung]`) && await p.isDisabled(`${H}[name=datei]`), "läuft: Knopftext, Abbrechen und Felder gesperrt");
  await p.waitForFunction(() => document.querySelector("#hochladen-form .fehler").textContent);
  pruefe(await p.isEnabled(SENDEN) && (await inhalt(p, SENDEN)) === "Hochladen" && await p.isEnabled(AB), "Verbindung weg: alles wieder frei");
  await p.click(SENDEN); await p.waitForSelector(`${H}[data-aktion=erneut]:not([hidden])`);
  pruefe(pfade.length === 2 && pfade[0] === pfade[1], "zweiter Versuch: derselbe Pfad, „gibt es schon“ zählt als hochgeladen");
  pruefe(await p.isDisabled(`${H}[name=bezeichnung]`) && await p.isDisabled(`${H}[name=datei]`) && await p.isEnabled(AB), "hochgeladen, nicht eingetragen: Felder bleiben gesperrt");
  scheitert = false; await p.click(`${H}[data-aktion=erneut]`); await p.waitForSelector("#hochladen-form", { state: "detached" });
  pruefe(eingetragen.length === 2 && eingetragen[1].p_pfad === pfade[0] && eingetragen[1].p_bezeichnung === "Zeugnis", "„Erneut versuchen“ trägt dieselbe Datei ein");
  verloren = true; await oeffnen(); await p.click(SENDEN); await p.waitForFunction(() => document.querySelector("#hochladen-form .fehler").textContent);
  await p.setInputFiles(`${H}[name=datei]`, { ...PDF, buffer: Buffer.from("%PDF-1.4 andere") }); await p.click(SENDEN); await p.waitForSelector("#hochladen-form", { state: "detached" });
  pruefe(pfade[2] !== pfade[3], "andere Datei: neuer Pfad");
  sauber(p, "Hochladen"); await p.close();
}

(async () => {
  const server = await starteServer(APP);
  const browser = await chromium.launch();
  try {
    for (const teil of [teilEinmal, teilDoppelt, teilZurueck, teilZeichen, teilAnzeige, teilNieEineAntwort, teilHochladen]) {
      try { await teil(browser); } catch (e) { pruefe(false, `${teil.name} abgebrochen: ${e.message.split("\n").slice(0, 3).join(" ")}`); }
    }
  } finally {
    await browser.close();
    server.close();
  }
  ende("Belastungstest für Eingaben bestanden");
})();
