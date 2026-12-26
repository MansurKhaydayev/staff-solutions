// Browser-Test Dienstvertrag: Mappe, Zu unterschreiben, Einstellungen, Akte (nur erfundene Demo-Daten).
// Aufruf: NODE_PATH=$(npm root -g) node tests/ui/vertrag.test.js app /tmp/ui
const { chromium, demoDaten, starteServer, neueSeite, anmelden, pruefer, plus, ADRESSE } = require("./mock.js");

const [APP = "app", OUT = "/tmp/ui"] = process.argv.slice(2);
const { pruefe, ende } = pruefer();

const ZEILEN = [{ rolle: "mitarbeiter", beschriftung: "Arbeitnehmer/in" }, { rolle: "arbeitgeber", beschriftung: "Arbeitgeber" }];
const KOPF = { firma: "DemoFit Steiermark GmbH", adresse: "Musterstraße 1, 8010 Graz" };

function dienstzettel() {
  return { art: "dienstzettel", kopf: KOPF, titel: "DIENSTZETTEL", untertitel: "gemäß § 2 AVRAG",
    felder: [["Arbeitnehmer/in", "Frau Anna Berger"]], abschnitte: [{ titel: "Urlaub", text: "Laut Urlaubsgesetz." }], unterschrift_zeilen: ZEILEN };
}

function vertrag(fehlend = []) {
  const titel = ["Beginn", "Probezeit", "Tätigkeit", "Arbeitszeit", "Entgelt", "Urlaub", "Kündigung"];
  return { art: "dienstvertrag", kopf: KOPF, titel: "DIENSTVERTRAG", untertitel: "Dienstvertrag allgemein (Demo)",
    felder: [["Arbeitnehmer/in", "Frau Anna Berger"]],
    abschnitte: titel.map((t, i) => ({ titel: `§ ${i + 1} ${t}`, text: `Text zu ${t}.\n`.repeat(6) })),
    unterschrift_zeilen: ZEILEN, fehlend };
}

function onboarding() {
  return { art: "onboarding", kopf: KOPF, titel: "Bildaufnahme", abschnitte: [{ titel: "", text: "Einverständnis." }],
    unterschrift_zeilen: [{ rolle: "mitarbeiter", beschriftung: "Mitarbeiter/in" }] };
}

function mappeStand(fehlend = []) {
  const s = {
    erledigt: new Set(),
    mappe() {
      const schritt = (key, extra) => (s.erledigt.has(key) ? { ...extra, status: "abgeschlossen", inhalt: undefined, fassung: undefined } : extra);
      return {
        dienstverhaeltnis_id: "d1", organisation_id: "o", name: "Anna Berger", ort: "Leoben", eintritt: plus(7),
        frist: { fruehester: plus(2), verletzt: false, dringend_grund: null }, uebergabe: null,
        schritte: [
          schritt("dz", { art: "dienstzettel", status: "offen", fassung: "f-dz", inhalt: dienstzettel() }),
          schritt("dv", { art: "dienstvertrag", status: "offen", fassung: "f-dv", inhalt: vertrag(fehlend) }),
          schritt("b1", { art: "onboarding", unterlage_id: "b1", status: "offen", pflicht: true, fassung: "f-b1", inhalt: onboarding() }),
        ],
      };
    },
  };
  return s;
}

async function zeichnen(p) {
  await p.$eval("#unterschrift-feld canvas", (c) => c.scrollIntoView({ block: "center" }));
  await p.waitForTimeout(400);
  const box = await p.$eval("#unterschrift-feld canvas", (c) => { const r = c.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
  await p.mouse.move(box.x + 20, box.y + box.h / 2);
  await p.mouse.down();
  for (let i = 0; i <= 40; i++) await p.mouse.move(box.x + 20 + i * 5, box.y + box.h / 2 + Math.sin(i / 3) * 30);
  await p.mouse.up();
}

const ohneQuerscrollen = (p) => p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);

async function unterschreiben(p) {
  await p.check("#mappe-gelesen");
  await zeichnen(p);
  await p.click("#mappe-unterschreiben");
}

async function teilMappe(browser) {
  console.log("\n# Mappe: Dienstzettel → Dienstvertrag → Onboarding → Übergabe");
  const d = demoDaten();
  const s = mappeStand();
  const gesendet = [];
  const rpcAufrufe = [];
  const funktionen = { mappe: (b) => { gesendet.push(b); s.erledigt.add({ dienstzettel: "dz", dienstvertrag: "dv" }[b.art] || b.unterlage_id); return { body: { dokument_id: `x${gesendet.length}` } }; } };
  const rpc = { mappe_inhalt: () => s.mappe(), mitarbeiter_verzeichnis: () => [],
    uebergabe_festhalten: (b) => { rpcAufrufe.push(b); return null; } };
  const p = await neueSeite(browser, d, { rpc, funktionen, groesse: { width: 1024, height: 768 } });
  await anmelden(p, "sl@demo.invalid");
  await p.goto(`${ADRESSE}#mappe/d1`);
  await p.waitForSelector("#mappe-blatt h2");
  const fort = (await p.textContent(".mappe-fortschritt")).replace(/\s+/g, " ");
  pruefe(/Dienstzettel.*Dienstvertrag.*Bildaufnahme/.test(fort), `Reihenfolge im Fortschritt (${fort})`);
  await unterschreiben(p);
  await p.waitForFunction(() => document.querySelector("#seite-mappe").textContent.includes("Schritt 2 von 3"));
  pruefe((await p.textContent("#mappe-blatt")).includes("DIENSTVERTRAG"), "Schritt 2 ist der Dienstvertrag");
  pruefe(!(await p.$("#mappe-ablehnen:not([hidden])")), "Vertrag kann nicht abgelehnt werden");
  pruefe(!(await p.$("#mappe-fehlt")), "keine Fehlt-Meldung, wenn alles da ist");
  pruefe(await p.$$eval(".mappe-uebersicht a", (a) => a.length) === 7, "Inhaltsübersicht mit 7 Abschnitten");
  await p.click('.mappe-uebersicht [data-abschnitt="5"]');
  await p.waitForFunction(() => document.activeElement?.id === "mappe-abschnitt-5");
  pruefe(true, "Klick in der Übersicht springt zum Abschnitt (Fokus)");
  await p.screenshot({ path: `${OUT}/v-mappe-vertrag.png`, fullPage: true });
  await unterschreiben(p);
  await p.waitForFunction(() => document.querySelector("#seite-mappe").textContent.includes("Schritt 3 von 3"))
    .catch(async () => { throw new Error(`Schritt 3 nicht erreicht: ${await p.textContent("#mappe-meldung")}`); });
  pruefe(gesendet[1]?.art === "dienstvertrag" && gesendet[1].fassung === "f-dv" && gesendet[1].ergebnis === "unterschrieben",
    `Vertrag mit Fassung gesendet (${JSON.stringify({ art: gesendet[1]?.art, fassung: gesendet[1]?.fassung })})`);
  await unterschreiben(p);
  await p.waitForSelector("#mappe-fertig");
  pruefe((await p.textContent("#mappe-fertig")).includes("Wie möchtest du deine Unterlagen erhalten?"), "Frage nach der Übergabe");
  await p.click('[data-uebergabe="email"]');
  await p.waitForFunction(() => document.querySelector("#uebergabe-meldung").textContent.includes("Gespeichert"));
  pruefe(rpcAufrufe[0]?.p_dienstverhaeltnis_id === "d1" && rpcAufrufe[0].p_art === "email", "Übergabe per E-Mail gespeichert");
  pruefe(await p.getAttribute('[data-uebergabe="email"]', "aria-pressed") === "true", "gewählter Knopf ist markiert");
  pruefe(p.jsFehler.length === 0, `keine JS-Fehler (${p.jsFehler.join("; ")})`);
  await p.close();

  console.log("\n# Mappe: Vertrag mit fehlenden Angaben (Handy)");
  const s2 = mappeStand(["taetigkeit", "adresse"]);
  s2.erledigt.add("dz");
  const h = await neueSeite(browser, d, { rpc: { mappe_inhalt: () => s2.mappe(), mitarbeiter_verzeichnis: () => [] }, funktionen,
    groesse: { width: 390, height: 844 } });
  await anmelden(h, "sl@demo.invalid");
  await h.goto(`${ADRESSE}#mappe/d1`);
  await h.waitForSelector("#mappe-fehlt");
  pruefe((await h.textContent("#mappe-fehlt")).includes("Tätigkeit der Funktion, Adresse"), "Fehlt-Meldung nennt die Angaben verständlich");
  pruefe(await h.$eval("#mappe-unterschreiben", (k) => k.disabled), "Unterschreiben gesperrt");
  pruefe(await ohneQuerscrollen(h), "Handy: kein seitliches Scrollen");
  await h.screenshot({ path: `${OUT}/v-mappe-fehlt-handy.png`, fullPage: true });
  pruefe(h.jsFehler.length === 0, `keine JS-Fehler (${h.jsFehler.join("; ")})`);
  await h.close();
}

async function teilArbeitgeber(browser) {
  console.log("\n# Zu unterschreiben: Dienstzettel und Vertrag");
  const d = demoDaten();
  for (const r of d.rollen_recht) r.darf_arbeitgeber_unterschreiben = r.rolle === "admin";
  const basis = { dienstverhaeltnis_id: "d1", vorname: "Anna", nachname: "Berger", arbeitsort: "DemoFit Leoben", eintritt: "2026-12-28",
    unterschrieben_am: "2026-12-19T09:00:00Z", dringend_grund: null };
  const offen = [{ ...basis, dokument_id: "z1", typ: "dienstzettel" }, { ...basis, dokument_id: "z2", typ: "dienstvertrag" }];
  const rpc = { mitarbeiter_verzeichnis: () => [], arbeitgeber_offen_liste: () => offen,
    arbeitgeber_inhalt: (b) => ({ dokument_id: b.p_dokument_id, fassung: "f", typ: "dienstvertrag", inhalt: vertrag(),
      mitarbeiter: { png_pfad: "o/d1/unterschrift/m.png", ort: "Leoben", datum: "2026-12-19T09:00:00Z" }, arbeitgeber_ort: "Graz" }) };
  const p = await neueSeite(browser, d, { rpc, funktionen: { mappe: () => ({ body: {} }) } });
  await anmelden(p, "admin@demo.invalid");
  await p.goto(`${ADRESSE}#unterschreiben`);
  await p.waitForSelector("#ag-liste .ag-typ");
  const typen = await p.$$eval("#ag-liste .ag-typ", (l) => l.map((x) => x.textContent.trim()));
  pruefe(typen.join(",") === "Dienstzettel,Dienstvertrag", `Merkmal je Dokument, Vertrag nach Dienstzettel (${typen})`);
  pruefe(await p.getAttribute('[data-unterschreiben="z2"]', "aria-label") === "Dienstvertrag Anna Berger unterschreiben", "Knopf mit eindeutiger Beschriftung");
  await p.click('[data-unterschreiben="z2"]');
  await p.waitForSelector("#ag-bereich #mappe-blatt");
  pruefe((await p.textContent("#ag-bereich")).includes("Ich habe den Dienstvertrag geprüft."), "Häkchen-Text nennt den Vertrag");
  await p.click("#ag-unterschreiben");
  pruefe((await p.textContent("#ag-meldung")).includes("den Dienstvertrag geprüft"), "Meldung nennt den Vertrag");
  pruefe(p.jsFehler.length === 0, `keine JS-Fehler (${p.jsFehler.join("; ")})`);
  await p.close();
}

async function teilEinstellungen(browser) {
  console.log("\n# Einstellungen: Dienstvertrag");
  const d = demoDaten();
  Object.assign(d.organisation[0], { vertrag_in_mappe: false, vertrag_ab: null });
  d.funktion[1].taetigkeit = "Betreuung der Mitglieder";
  d.vertragsvorlage = [{ id: "v1", organisation_id: "o", name: "Allgemein", funktion_id: null, gesellschaft_id: null, aktiv: true, ersetzt_durch: null }];
  d.vertragsabschnitt = [
    { id: "a1", vorlage_id: "v1", reihenfolge: 1, titel: "Beginn", text: "Das Dienstverhältnis beginnt am {{eintritt}}.", bedingung: "immer" },
    { id: "a2", vorlage_id: "v1", reihenfolge: 2, titel: "Befristung", text: "Befristet bis {{befristet_bis}}.", bedingung: "befristet" },
  ];
  const aufrufe = [];
  let fehlerEinmal = true;
  const rpc = {
    mitarbeiter_verzeichnis: () => [],
    vertragsvorlage_aktiv_setzen: (b) => { aufrufe.push({ name: "aktiv", b }); return null; },
    vertragsvorlage_speichern: (b) => {
      aufrufe.push({ name: "speichern", b });
      if (fehlerEinmal) { fehlerEinmal = false; return { status: 400, body: { message: "Abschnitt 3 („Entgelt“): {{gehalt}} gibt es nicht. Meintest du {{brutto}}?" } }; }
      return "v2";
    },
  };
  const p = await neueSeite(browser, d, { rpc });
  await anmelden(p, "admin@demo.invalid");
  await p.goto(`${ADRESSE}#einstellungen`);
  await p.waitForSelector("#vertragsvorlagen [data-vorlage-bearbeiten='v1']");
  const patch = (t) => p.anfragen.filter((a) => a.methode === "PATCH" && a.pfad === `/rest/v1/${t}`).at(-1);

  // Tätigkeit je Funktion
  pruefe(await p.inputValue("#funktionen textarea[data-id='f2']") === "Betreuung der Mitglieder", "Tätigkeit angezeigt");
  await p.fill("#funktionen textarea[data-id='f1']", "  Reinigung der Trainingsflächen ");
  await p.dispatchEvent("#funktionen textarea[data-id='f1']", "change");
  await p.waitForTimeout(150);
  pruefe(patch("funktion")?.suche.includes("id=eq.f1") && patch("funktion").body.taetigkeit === "Reinigung der Trainingsflächen", "Tätigkeit gespeichert (ohne Leerzeichen)");

  // Schalter
  pruefe((await p.textContent("#vertrag-ab-hinweis")).includes("Ausgeschaltet"), "Hinweis: ausgeschaltet");
  await p.check("#vertrag-in-mappe");
  await p.waitForTimeout(150);
  pruefe(patch("organisation")?.body.vertrag_in_mappe === true, "Schalter speichert vertrag_in_mappe");

  // Liste und Aktiv
  const zeile = (await p.textContent("#vertragsvorlagen")).replace(/\s+/g, " ");
  pruefe(zeile.includes("Allgemein") && zeile.includes("alle Dienstverhältnisse"), "Vorlage mit Geltungsbereich");
  await p.uncheck("[data-vorlage-aktiv='v1']");
  await p.waitForTimeout(150);
  pruefe(aufrufe.at(-1)?.name === "aktiv" && aufrufe.at(-1).b.p_vorlage_id === "v1" && aufrufe.at(-1).b.p_aktiv === false, "Vorlage ausschalten → RPC");

  // Bearbeiten: Abschnitte, Platzhalter, Vorschau
  await p.click("[data-vorlage-bearbeiten='v1']");
  await p.waitForSelector("#vorlage-editor:not([hidden])");
  pruefe(await p.inputValue("#vorlage-editor [name=name]") === "Allgemein", "Editor mit Name");
  pruefe(await p.$$eval("#vorlage-abschnitte fieldset", (f) => f.length) === 2, "zwei Abschnitte geladen");
  const vorschau = (await p.textContent("#vorlage-vorschau")).replace(/\s+/g, " ");
  pruefe(vorschau.includes("beginnt am 01.12.2026") && vorschau.includes("nur wenn befristet"), "Vorschau mit Beispielperson und Bedingung");
  await p.click("#abschnitt-neu");
  await p.fill("#vorlage-abschnitte [data-i='2'][data-feld='titel']", "Entgelt");
  await p.fill("#vorlage-abschnitte [data-i='2'][data-feld='text']", "Das Entgelt beträgt {{gehalt}}. ");
  await p.click("[data-platzhalter='sonderzahlungen']");
  pruefe(await p.inputValue("#vorlage-abschnitte [data-i='2'][data-feld='text']") === "Das Entgelt beträgt {{gehalt}}. {{sonderzahlungen}}",
    "Platzhalter an der Schreibstelle eingefügt");
  pruefe(await p.$eval("#vorlage-vorschau", (v) => [...v.querySelectorAll("mark")].map((m) => m.textContent).join()) === "{{gehalt}}",
    "unbekannter Platzhalter in der Vorschau markiert");
  await p.click("[data-hoch='2']");
  pruefe(await p.inputValue("#vorlage-abschnitte [data-i='1'][data-feld='titel']") === "Entgelt", "Abschnitt nach oben verschoben");
  await p.click("[data-runter='1']");
  await p.screenshot({ path: `${OUT}/v-einstellungen-vertrag.png`, fullPage: true });

  // Speichern: Fehler der Datenbank wird angezeigt, danach Erfolg
  await p.click("#vorlage-editor button[type=submit]");
  await p.waitForFunction(() => document.querySelector("#vorlage-fehler").textContent.includes("Meintest du"));
  pruefe(!(await p.$eval("#vorlage-editor", (f) => f.hidden)), "bei Fehler bleibt der Editor offen");
  const gesendet = aufrufe.at(-1).b;
  pruefe(gesendet.p_vorlage_id === "v1" && gesendet.p_abschnitte.length === 3 && gesendet.p_abschnitte[2].titel === "Entgelt"
    && gesendet.p_abschnitte[1].bedingung === "befristet", `Abschnitte in Reihenfolge gesendet (${JSON.stringify(gesendet.p_abschnitte.map((a) => a.titel))})`);
  await p.fill("#vorlage-abschnitte [data-i='2'][data-feld='text']", "Das Entgelt beträgt {{brutto}}.");
  await p.click("#vorlage-editor button[type=submit]");
  await p.waitForSelector("#vorlage-editor[hidden]", { state: "attached" });
  pruefe((await p.textContent("#einstellungen-status")).includes("Vorlage gespeichert: Allgemein."), "Erfolgsmeldung");

  // Neue Vorlage für eine Funktion
  await p.click("#vorlage-neu");
  await p.fill("#vorlage-editor [name=name]", "Studioleitung");
  await p.selectOption("#vorlage-editor [name=funktion_id]", "f3");
  await p.fill("#vorlage-abschnitte [data-i='0'][data-feld='titel']", "Leitung");
  await p.fill("#vorlage-abschnitte [data-i='0'][data-feld='text']", "Leitung des Studios {{arbeitsort}}.");
  await p.click("#vorlage-editor button[type=submit]");
  await p.waitForSelector("#vorlage-editor[hidden]", { state: "attached" });
  const neu = aufrufe.at(-1).b;
  pruefe(neu.p_vorlage_id === null && neu.p_funktion_id === "f3" && neu.p_gesellschaft_id === null && neu.p_name === "Studioleitung",
    `neue Vorlage mit Funktion (${JSON.stringify(neu)})`);
  pruefe(!p.anfragen.some((a) => a.methode === "DELETE"), "kein Löschen");

  // Handy: Editor ohne seitliches Scrollen
  await p.setViewportSize({ width: 390, height: 844 });
  await p.click("[data-vorlage-bearbeiten='v1']");
  // Seite verlassen und zurück: Im Feld steht, was auch gespeichert würde
  await p.fill("#vorlage-abschnitte textarea[data-i='0']", "Neuer Text im Entwurf");
  for (const h of ["#mitarbeiter", "#einstellungen"]) { await p.evaluate((x) => { location.hash = x; }, h); await p.waitForSelector(`#seite-${h.slice(1)}:not([hidden])`); }
  pruefe(await p.inputValue("#vorlage-abschnitte textarea[data-i='0']") === "Neuer Text im Entwurf", "Vorlage: angefangener Text steht nach einem Seitenwechsel noch im Feld");
  pruefe(await ohneQuerscrollen(p) || await p.evaluate(() => {
    // Tabellen dürfen in ihrem Rahmen scrollen; der Editor selbst nicht
    const e = document.querySelector("#vorlage-editor"); return e.scrollWidth <= e.clientWidth + 1;
  }), "Handy: Editor passt in die Breite");
  await p.screenshot({ path: `${OUT}/v-einstellungen-handy.png`, fullPage: true });
  pruefe(p.jsFehler.length === 0, `keine JS-Fehler (${p.jsFehler.join("; ")})`);
  await p.close();
}

async function teilAkte(browser) {
  console.log("\n# Akte: Dienstvertrag in den Dokumenten");
  const d = demoDaten();
  d.dokument = [
    { id: "v1", dienstverhaeltnis_id: "d1", typ: "dienstvertrag", kategorie: "vereinbarung", bezeichnung: "Dienstvertrag", status: "abgeschlossen",
      datei_pfad: "o/d1/vereinbarung/v1.pdf", ersetzt_durch: null, neu_angefordert_am: null, papier: false,
      uebermittelt_am: null, ausgehaendigt_am: null, hochgeladen_am: "2026-12-19T10:00:00Z", created_at: "2026-12-19T10:00:00Z" },
  ];
  d.unterlagen_uebergabe = [{ dienstverhaeltnis_id: "d1", art: "email", erfasst_am: "2026-12-19T10:05:00Z" }];
  const aufrufe = [];
  const kopf = { dienstverhaeltnis_id: "d1", mitarbeiter_id: "m1", vorname: "Anna", nachname: "Berger", funktion: "Servicekraft",
    arbeitsort: "DemoFit Leoben", standort_id: "s1", gesellschaft: "DemoFit Steiermark GmbH", eintritt: "2026-12-28", austritt: null,
    befristet_bis: null, angemeldet: true, dringend_grund: null,
    rechte: { kontakt: true, personendaten: true, entgelt: true, lohnverrechnung: true, dokumente: true, zentrale: true, hochladen_onboarding: true } };
  const rpc = { mitarbeiter_verzeichnis: () => [], onboarding_stand: () => [], akte_kopf: () => kopf,
    dienstzettel_vermerken: (b) => { aufrufe.push(b); return null; } };
  const p = await neueSeite(browser, d, { rpc });
  await anmelden(p, "hr@demo.invalid");
  await p.goto(`${ADRESSE}#akte/d1/dokumente`);
  await p.waitForSelector('[data-laden="v1"]');
  pruefe(!(await p.$('[data-uebermittelt="v1"]')), "Vertrag: kein „An Lohnverrechner übermittelt“");
  pruefe(!(await p.$('[data-ersetzen="v1"]')), "Vertrag wird nicht über „Ersetzen“ getauscht");
  await p.click('[data-ausgehaendigt="v1"]');
  pruefe((await p.textContent("#dz-aktion h3")) === "Dienstvertrag ausgehändigt", "Formular nennt den Vertrag");
  pruefe(await p.inputValue("#dz-aktion [name=art]") === "email", "Wahl aus der Mappe vorausgewählt");
  pruefe((await p.textContent("#dz-aktion")).includes("Gewünscht in der Mappe: per E-Mail"), "Hinweis auf die Wahl");
  await p.click("#dz-aktion button[type=submit]");
  await p.waitForTimeout(100);
  pruefe(aufrufe.at(-1)?.p_dokument_id === "v1" && aufrufe.at(-1).p_was === "ausgehaendigt" && aufrufe.at(-1).p_art === "email", "Ausgehändigt → RPC");
  pruefe(p.jsFehler.length === 0, `keine JS-Fehler (${p.jsFehler.join("; ")})`);
  await p.close();
}

(async () => {
  const server = await starteServer(APP);
  const browser = await chromium.launch();
  try {
    for (const teil of [teilMappe, teilArbeitgeber, teilEinstellungen, teilAkte]) await teil(browser);
  } catch (e) {
    pruefe(false, `Abbruch: ${e.message.split("\n").slice(0, 3).join(" | ")}`);
  } finally {
    await browser.close();
    server.close();
  }
  ende("Dienstvertrag-Tests bestanden");
})();
