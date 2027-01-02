// Belastungstest Geräte (30.12.2026): Unterschriftsfeld, langsames Netz, schmale Bildschirme, lange Namen, große Schrift.
// Simulierte Antworten, nur erfundene Demo-Daten. Aufruf: NODE_PATH=$(npm root -g) node tests/ui/stress_geraete.test.js app /tmp/ui
const { chromium, starteServer, neueSeite, anmelden, pruefer, plus, demoDaten, WURZEL } = require("./mock.js");

const [APP = "app"] = process.argv.slice(2);
const { pruefe, ende } = pruefer();
const warte = (ms) => new Promise((r) => setTimeout(r, ms));
const zu = (p, hash) => p.evaluate((h) => { location.hash = h; }, hash);
const sauber = (p, was) => pruefe(p.jsFehler.length === 0, `${was}: keine JS-Fehler (${p.jsFehler.join("; ")})`);
const LANG = { vorname: "Alexandra-Maximiliana", nachname: "Hohenlohe-Langenburg",
  email: "alexandra.maximiliana.hohenlohe.langenburg@demo-gruppe-steiermark.invalid" };
const TITEL = "Einverständnis zur Verarbeitung der Stundenaufzeichnung und Aushändigung der Arbeitskleidung samt Schlüssel und Ausweis";

function welt(P = { vorname: "Anna", nachname: "Berger", email: "anna@demo.invalid" }, titel = "Hausordnung") {
  const d = demoDaten();
  for (const r of d.rollen_recht) r.darf_arbeitgeber_unterschreiben = ["admin", "geschaeftsfuehrung"].includes(r.rolle);
  Object.assign(d, { dienstverhaeltnis: [], mitarbeiter_sensibel: [], stammdaten_aenderung: [], unterlagen_uebergabe: [], vertragsstand: [], entgelt: [],
    dokument: [{ id: "k1", dienstverhaeltnis_id: "d1", kategorie: "sonstiges", bezeichnung: titel, datei_pfad: "o/d1/x.pdf", created_at: `${plus(-1)}T09:00:00Z`, ersetzt_durch: null }] });
  const zeile = { dienstverhaeltnis_id: "d1", mitarbeiter_id: "m1", ...P, telefon: "+43 660 1111111", funktion_id: "f3", standort_id: "s1", eintritt: plus(-40),
    austritt: null, erfasst_am: `${plus(-41)}T10:00:00Z`, beschaeftigungsart: "teilzeit", wochenstunden: 20, befristet_bis: null, angemeldet: true };
  const inhalt = (titelText) => ({ art: "dienstzettel", kopf: { firma: "DemoFit Steiermark GmbH", adresse: "Musterstraße 1, 8010 Graz" }, titel: titelText,
    felder: [["Arbeitnehmer/in", "Donaudampfschifffahrtsgesellschaftsgasse 12"], ["Entgelt", "€ 1.300,00"]],
    abschnitte: [{ titel: "Urlaub", text: "Der Urlaub richtet sich nach dem Gesetz. ".repeat(12) }], unterschrift_zeilen: [{ rolle: "mitarbeiter", beschriftung: "Arbeitnehmer/in" }] });
  const rpc = {
    mitarbeiter_verzeichnis: () => [zeile], mitarbeiter_status: () => [], offene_punkte: () => [], uebermittlung_offen: () => [], austritt_verlauf: () => [],
    organigramm: () => [{ ...zeile, ebene: "region", akte: true, betreut: ["s1", "s2"] }, { ...zeile, dienstverhaeltnis_id: "d2", ebene: "standort", akte: true }],
    arbeitgeber_offen_liste: () => [{ dokument_id: "z1", typ: "dienstzettel", dienstverhaeltnis_id: "d1", ...P, arbeitsort: "Leoben", eintritt: plus(3),
      unterschrieben_am: `${plus(0)}T09:00:00Z`, dringend_grund: null, pdf_pfad: "o/a.pdf" }],
    arbeitgeber_inhalt: () => ({ dokument_id: "z1", fassung: "f", inhalt: inhalt("DIENSTZETTEL"), arbeitgeber_ort: "Graz" }),
    onboarding_stand: () => [{ unterlage_id: "b1", bezeichnung: titel, pflicht: true, status: "fehlt" }],
    akte_kopf: () => ({ ...zeile, funktion: "Studioleitung", arbeitsort: "DemoFit Leoben", gesellschaft: "DemoFit Steiermark GmbH", status: "aktiv",
      rechte: { kontakt: true, personendaten: true, dokumente: true, zentrale: true }, onboarding: { gesamt: 1, erledigt: 0, klaerung: [titel] } }),
    mappe_inhalt: (b) => ({ dienstverhaeltnis_id: b.p_dienstverhaeltnis_id, name: b.p_dienstverhaeltnis_id === "d1" ? "Anna Berger" : "Bernd Zweig", ort: "Leoben",
      eintritt: plus(7), frist: { verletzt: false }, schritte: [{ art: "dienstzettel", status: "offen", fassung: "f", inhalt: inhalt("DIENSTZETTEL") }] }),
  };
  return { d, rpc };
}

const FELD = "#mappe-inhalt #unterschrift-feld canvas";
async function zeichnen(p, sel = FELD) {
  await p.waitForSelector(sel);
  await p.$eval(sel, (c) => c.scrollIntoView({ block: "center", behavior: "instant" }));
  const b = await p.$eval(sel, (c) => { const r = c.getBoundingClientRect(); return { x: r.x, y: r.y + r.height / 2 }; });
  await p.mouse.move(b.x + 20, b.y);
  await p.mouse.down();
  for (let i = 0; i <= 50; i++) await p.mouse.move(b.x + 20 + i * 4, b.y + Math.sin(i / 3) * 35);
  await p.mouse.up();
}
const gemalt = (p) => p.$eval(FELD, (c) => c.getContext("2d").getImageData(0, 0, c.width, c.height).data.some((x) => x > 0));
const kopf = (p) => p.textContent("#mappe-inhalt h1");

async function teilDoppeltesFeld(browser) {
  console.log("\n# Mappe nach offenem „Zu unterschreiben“");
  const { d, rpc } = welt();
  const gesendet = [];
  const p = await neueSeite(browser, d, { rpc, funktionen: { mappe: (b) => { gesendet.push(b); return { status: 400, body: { meldung: "Testende." } }; } } });
  await anmelden(p, "gf@demo.invalid");
  await zu(p, "unterschreiben");
  await p.click("[data-unterschreiben=z1]");
  await p.waitForSelector("#ag-geprueft");
  await zu(p, "mappe/d1");
  await p.waitForSelector("#mappe-gelesen");
  pruefe(await p.$(FELD), "Zeichenfläche ist in der Mappe");
  if (await p.$(FELD)) {
    await p.check("#mappe-gelesen");
    await zeichnen(p);
    await p.click("#mappe-unterschreiben");
    await p.waitForFunction(() => document.querySelector("#mappe-meldung").textContent);
    pruefe(gesendet.length === 1 && gesendet[0].aktion === "mitarbeiter", "Unterschrift wird gesendet");
  }
  sauber(p, "Doppeltes Feld");
  await p.close();
}

async function teilSprung(browser) {
  console.log("\n# Unterschriftsfeld rutscht beim Ansetzen nicht weg");
  for (const seite of ["mappe", "unterschreiben"]) for (const [breite, hoehe] of [[1180, 820], [390, 844]]) {
    const { d, rpc } = welt();
    const p = await neueSeite(browser, d, { rpc, handy: true, groesse: { width: hoehe, height: breite } });
    await anmelden(p, "gf@demo.invalid");
    await zu(p, seite === "mappe" ? "mappe/d1" : seite);
    if (seite === "unterschreiben") await p.click("[data-unterschreiben=z1]");
    const wo = seite === "mappe" ? "#mappe-inhalt" : "#ag-bereich";
    const feld = `${wo} .unterschrift-feld canvas`;
    await p.waitForSelector(feld);
    await p.check(`${wo} .ankreuzen input`);
    await zeichnen(p, feld);
    await p.setViewportSize({ width: breite, height: hoehe });
    await p.waitForSelector(`${wo} #unterschrift-hinweis:not([hidden])`);
    await p.click(seite === "mappe" ? "#mappe-unterschreiben" : "#ag-unterschreiben");
    await p.evaluate(() => scrollTo({ top: 1e6, behavior: "instant" }));
    await warte(150);
    const lage = () => p.$eval(feld, (c) => { const r = c.getBoundingClientRect(); return { x: r.x, y: r.y }; });
    const vorher = await lage();
    await p.mouse.move(vorher.x + 40, vorher.y + 100);
    await p.mouse.down();
    await warte(60);
    const nachher = await lage();
    await p.mouse.up();
    pruefe(Math.abs(nachher.y - vorher.y) < 1, `${seite} ${breite}: Feld bleibt stehen (${Math.round(nachher.y - vorher.y)} px)`);
    pruefe(await p.$eval(`${wo} #unterschrift-hinweis`, (e) => e.hidden) && !(await p.textContent(`${wo} [role=alert].fehler`)).trim(), `${seite} ${breite}: Hinweis und Meldung sind weg`);
    await p.close();
  }
  const { d, rpc } = welt();
  const p = await neueSeite(browser, d, { rpc });
  await anmelden(p, "gf@demo.invalid");
  await zu(p, "mappe/d1");
  await zeichnen(p);
  const leer = await p.$eval("#mappe-inhalt .unterschrift-meldungen", (e) => e.offsetHeight).catch(() => -1);
  pruefe(leer === 0, `ohne Meldung keine leere Fläche unter dem Feld (${leer} px)`);
  await p.close();
}

async function teilArbeitgeberLangsam(browser) {
  console.log("\n# Zu unterschreiben: Ablegen dauert, inzwischen ist das nächste Dokument offen");
  for (const gut of [true, false]) {
    const was = gut ? "abgelegt" : "gescheitert";
    const { d, rpc } = welt();
    const [erstes] = rpc.arbeitgeber_offen_liste();
    rpc.arbeitgeber_offen_liste = () => [erstes, { ...erstes, dokument_id: "z2", vorname: "Bernd", nachname: "Zweig" }];
    let fertig = null;
    const p = await neueSeite(browser, d, { rpc, funktionen: { mappe: async () => {
      await new Promise((r) => { fertig = r; });
      return gut ? { body: {} } : { status: 400, body: { meldung: "Der Speicher ist voll." } };
    } } });
    await anmelden(p, "gf@demo.invalid");
    await zu(p, "unterschreiben");
    const feld = "#ag-bereich canvas";
    const oeffnen = async (id) => { await p.click(`[data-unterschreiben=${id}]`); await p.waitForSelector(`[data-dok=${id}] #ag-geprueft`); await p.check("#ag-geprueft"); await zeichnen(p, feld); };
    await oeffnen("z1");
    await p.click("#ag-unterschreiben");
    while (!fertig) await warte(20);
    await oeffnen("z2");
    fertig();
    await warte(400);
    pruefe(await p.$("[data-dok=z2] #ag-geprueft:checked") && await p.$eval(feld, (c) => c.getContext("2d").getImageData(0, 0, c.width, c.height).data.some((x) => x > 0)),
      `${was}: Das nächste Dokument bleibt samt Unterschrift offen`);
    const status = await p.textContent("#ag-status");
    pruefe(status === (gut ? "Unterschrieben: Dienstzettel Berger Anna." : "Nicht unterschrieben: Dienstzettel Berger Anna. Der Speicher ist voll."), `${was}: Meldung mit Name (${status})`);
    pruefe(Boolean(await p.$("[data-dok=z1]")) === !gut, `${was}: Liste stimmt`);
    if (!gut) {   // Seite verlassen, bevor der Fehler kommt: Er steht beim Zurückkommen trotzdem da
      await p.evaluate(() => { document.querySelector("#ag-status").textContent = ""; });
      fertig = null;
      await p.click("#ag-unterschreiben");
      while (!fertig) await warte(20);
      await zu(p, "start"); await warte(100);
      fertig(); await warte(300);
      await zu(p, "unterschreiben"); await warte(300);
      const t = await p.textContent("#ag-status");
      pruefe(t.startsWith("Nicht unterschrieben: Dienstzettel Zweig Bernd."), `Fehler nach dem Verlassen der Seite bleibt sichtbar (${t})`);
    }
    sauber(p, `Arbeitgeber ${was}`);
    await p.close();
  }
}

async function teilLangsam(browser) {
  console.log("\n# Ablegen dauert, inzwischen ist etwas anderes offen");
  for (const gut of [true, false]) {
    const { d, rpc } = welt();
    let fertig;
    const p = await neueSeite(browser, d, { rpc, funktionen: { mappe: async () => {
      await new Promise((r) => { fertig = r; });
      return gut ? { body: { dokument_id: "x" } } : { status: 400, body: { meldung: "Der Speicher ist nicht erreichbar." } };
    } } });
    const senden = async () => {
      await zu(p, "mappe/d1");
      await p.waitForFunction(() => document.querySelector("#mappe-inhalt h1")?.textContent.includes("Anna Berger"));
      await p.check("#mappe-gelesen");
      await zeichnen(p);
      fertig = null;
      await p.click("#mappe-unterschreiben");
      while (!fertig) await warte(20);
    };
    const was = gut ? "abgelegt" : "gescheitert";
    await anmelden(p, "gf@demo.invalid");
    await senden();
    await zu(p, "mappe/d2");
    await p.waitForFunction(() => document.querySelector("#mappe-inhalt h1")?.textContent.includes("Bernd Zweig"));
    await p.check("#mappe-gelesen");
    await zeichnen(p);
    const vorher = await p.$eval(FELD, (c) => c.getBoundingClientRect().top);
    fertig();
    await warte(400);
    pruefe((await kopf(p)).includes("Bernd Zweig"), `${was}: Die Mappe der neuen Person bleibt offen`);
    pruefe(await gemalt(p) && await p.isChecked("#mappe-gelesen"), `${was}: ihre Unterschrift und ihr Haken bleiben`);
    pruefe(!(await p.textContent("#mappe-meldung")).trim(), `${was}: keine fremde Meldung unter ihrem Feld`);
    const alarm = p.locator("#mappe-gescheitert[role=alert]");
    if (gut) pruefe(await alarm.count() === 0, "abgelegt: kein Hinweis");
    else {
      const t = await alarm.count() ? (await alarm.textContent()).replace(/\s+/g, " ").trim() : "";
      pruefe(t === "Die Unterlage von Anna Berger wurde nicht abgelegt: Der Speicher ist nicht erreichbar. Bitte diese Mappe noch einmal öffnen.", `Hinweis nennt Person und Grund (${t})`);
      const jetzt = await p.$eval(FELD, (c) => c.getBoundingClientRect().top);
      pruefe(Math.abs(jetzt - vorher) < 1, `Hinweis verschiebt das Feld nicht (${Math.round(jetzt - vorher)} px)`);
      if (await alarm.count()) {
        await alarm.locator("a").click();
        await p.waitForFunction(() => document.querySelector("#mappe-inhalt h1")?.textContent.includes("Anna Berger"));
        pruefe(await alarm.count() === 0, "Link öffnet die Mappe, der Hinweis ist weg");
      }
    }
    // gar nicht mehr in der Mappe
    await senden();
    await zu(p, "organigramm");
    fertig();
    await warte(300);
    pruefe(await p.isVisible("#seite-organigramm") && !(await p.isVisible("#seite-mappe")), `${was}: andere Seite bleibt stehen`);
    await zu(p, "mappe/d2");
    await p.waitForFunction(() => document.querySelector("#mappe-inhalt h1")?.textContent.includes("Bernd Zweig"));
    pruefe(await alarm.count() === (gut ? 0 : 1), `${was}: Hinweis in der nächsten Mappe nur, wenn es gescheitert ist`);
    sauber(p, was);
    await p.close();
  }
}

const ueberstand = (p) => p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

async function teilSchmal(browser) {
  console.log("\n# Lange Namen, E-Mail und Bezeichnungen auf schmalen Bildschirmen");
  for (const farbe of ["light", "dark"]) {
    const { d, rpc } = welt(LANG, TITEL);
    const p = await neueSeite(browser, d, { rpc });
    await p.emulateMedia({ colorScheme: farbe });
    await anmelden(p, "admin@demo.invalid");
    for (const breite of [280, 320, 344, 390]) {
      await p.setViewportSize({ width: breite, height: 844 });
      for (const s of ["organigramm", "akte/d1/uebersicht", "akte/d1/dokumente", "mappe/d1", "unterschreiben"]) {
        await zu(p, s);
        await warte(250);
        const u = await ueberstand(p);
        pruefe(u <= 0, `${s} ${breite} ${farbe}: kein seitliches Scrollen (${u} px)`);
        if (s === "organigramm") {
          const ab = await p.$$eval(".org-kontakt a, .org-person .name", (l) => l.filter((e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== "inline").length);
          pruefe(ab === 0, `organigramm ${breite} ${farbe}: Name und E-Mail ganz zu lesen`);
        }
      }
    }
    sauber(p, `schmal ${farbe}`);
    await p.close();
  }
  const s = await neueSeite(browser, demoDaten());
  for (const breite of [280, 320, 344]) {
    await s.setViewportSize({ width: breite, height: 844 });
    await s.goto(WURZEL);
    await warte(300);
    const u = await ueberstand(s);
    pruefe(u <= 0, `öffentliche Startseite ${breite}: kein seitliches Scrollen (${u} px)`);
  }
  await s.close();
}

async function teilSchrift(browser) {
  console.log("\n# Große Schrift im Browser (150 % und 200 %)");
  for (const [breite, hoehe] of [[1180, 820], [1440, 900], [820, 1180]]) for (const schrift of [24, 32]) {
    const { d, rpc } = welt();
    const p = await neueSeite(browser, d, { rpc, groesse: { width: breite, height: hoehe } });
    const cdp = await p.context().newCDPSession(p);
    await cdp.send("Page.setFontSizes", { fontSizes: { standard: schrift, fixed: 13 } });
    const name = `${breite} px, Schrift ${schrift}`;
    await p.goto(WURZEL);
    await warte(250);
    const leiste = await p.$$eval(".v-leiste a", (l) => Math.max(...l.filter((e) => e.offsetWidth).map((e) => e.getBoundingClientRect().right)) - innerWidth);
    pruefe(leiste <= 0 && (await ueberstand(p)) <= 0, `${name}: Leiste der öffentlichen Startseite passt (${Math.round(leiste)} px)`);
    await anmelden(p, "admin@demo.invalid");
    await zu(p, "erfassen");
    await p.waitForSelector("#seite-erfassen:not([hidden])");
    const feld = await p.$eval('#dienstzettel [name="funktion"]', (e) => e.getBoundingClientRect().width);
    pruefe(feld >= schrift * 10, `${name}: Feld „Funktion“ ist breit genug (${Math.round(feld)} px)`);
    await zu(p, "akte/d1/uebersicht");
    await p.waitForSelector("#akte-kopf h1");
    const eng = await p.$$eval("#akte-kopf h1, #akte-kopf p", (l) => l.filter((e) => e.scrollWidth > e.clientWidth + 2).length);
    pruefe(eng === 0 && (await ueberstand(p)) <= 0, `${name}: Kopf der Akte passt`);
    await zu(p, "start");
    await p.waitForSelector("#seite-start h1");
    const klein = await p.$eval("#seite-start h1", (e) => parseFloat(getComputedStyle(e).fontSize));
    pruefe(Math.abs(klein - 34 * schrift / 16) < 0.1, `${name}: Startseite wächst mit (${klein} px)`);
    sauber(p, name);
    await p.close();
  }
}

(async () => {
  const server = await starteServer(APP);
  const browser = await chromium.launch();
  try {
    await teilDoppeltesFeld(browser);
    await teilSprung(browser);
    await teilArbeitgeberLangsam(browser);
    await teilLangsam(browser);
    await teilSchmal(browser);
    await teilSchrift(browser);
  } finally {
    await browser.close();
    server.close();
  }
  ende("Geräte-Belastungstest bestanden");
})();
