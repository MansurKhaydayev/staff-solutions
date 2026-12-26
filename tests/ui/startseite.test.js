// Browser-Test der Startseite mit simulierten Supabase-Antworten (nur erfundene Demo-Daten).
// Aufruf: NODE_PATH=$(npm root -g) node tests/ui/startseite.test.js app /tmp/ui
const path = require("path");
const { chromium, demoDaten, starteServer, neueSeite, anmelden, pruefer, plus, ADRESSE } = require("./mock.js");
const { belegschaft, verzeichnisFuer } = require("./demo_startseite.js");
const MONATE = ["Jänner", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];

const [APP = "app", OUT = "/tmp/ui"] = process.argv.slice(2);
const { pruefe, ende } = pruefer();

function daten() {
  const d = demoDaten();
  const b = belegschaft();
  d.belegschaft = b.zeilen;
  d.entgelt = b.entgelt;
  d.rollen_recht.find((r) => r.rolle === "hr").darf_arbeitgeber_unterschreiben = true;
  d.rollen_recht.forEach((r) => { r.bezeichnung = r.rolle; });
  for (const r of ["admin", "geschaeftsfuehrung"]) {
    Object.assign(d.rollen_recht.find((x) => x.rolle === r), { darf_analyse_export: true, vergibt_analyse_export: true });
  }
  return d;
}

// 7 offene Punkte, einer überfällig (Abmeldefrist gestern abgelaufen)
const punkt = (id, nachname, art, beschreibung, datum = null) => ({ dienstverhaeltnis_id: id, vorname: "Demo", nachname, standort_id: "s1",
  art, beschreibung, datum });
const OFFEN = [
  punkt("p1", "Adler", "sv_nummer", "Versicherungsnummer nachreichen"),
  punkt("p2", "Brunner", "dienstzettel", "Dienstzettel unterschreiben lassen", plus(2)),
  punkt("p3", "Cerny", "onboarding", "Datenschutzerklärung"),
  punkt("p4", "Zach", "abmeldung", "Abmeldung übermitteln bis gestern", plus(-1)),
  punkt("p5", "Egger", "arbeitgeber", "Arbeitgeber-Unterschrift fehlt", plus(4)),
  punkt("p6", "Fuchs", "uebermittlung", "An Lohnverrechner übermitteln"),
  punkt("p7", "Gruber", "abschrift", "Abschrift der Abmeldung aushändigen"),
];

function rpcFuer(d, extra = {}) {
  return {
    analyse_recht_setzen: (b, seite) => { (seite.gesetzt ||= []).push(b); return null; },
    mitarbeiter_verzeichnis: (_, seite) => verzeichnisFuer(d.belegschaft, d.rollen_recht.find((r) => r.rolle === seite.rolle)),
    offene_punkte: () => OFFEN,
    arbeitgeber_offen_liste: () => [{ dokument_id: "x", dienstverhaeltnis_id: "dA", vorname: "Eva", nachname: "Aigner", arbeitsort: "DemoFit Leoben",
      eintritt: plus(3), dringend_grund: null }],
    ...extra,
  };
}

const kachel = (p, titel) => p.$$eval("main:not([hidden]) .kachel", (ks, t) => {
  const k = ks.find((x) => x.querySelector(".kachel-titel")?.textContent.trim() === t);
  return k ? k.querySelector(".kachel-wert").textContent.trim() : null;
}, titel);

(async () => {
  const k = await import(path.resolve(__dirname, "../../app/kennzahlen.js"));
  const server = await starteServer(APP);
  const browser = await chromium.launch();
  try {
    // ------------------------------------------------ Personalbüro: alles sichtbar
    const d = daten();
    const p = await neueSeite(browser, d, { rpc: rpcFuer(d) });
    await anmelden(p, "hr@demo.invalid");
    await p.waitForSelector("#t-kern");
    pruefe(!(await p.$eval("#seite-start", (e) => e.hidden)), "nach der Anmeldung kommt die Startseite");
    pruefe(await p.$eval('.navigation a[data-ziel="start"]', (a) => a.getAttribute("aria-current") === "page"),
      "„Startseite“ ist in der Navigation markiert");

    const heute = plus(0);
    const [jahr, monat] = heute.split("-").map(Number);
    const m = k.monatsZahlen(d.belegschaft, jahr, monat, heute);
    const zw = k.zwoelfMonate(d.belegschaft, jahr, monat, heute);
    const fmt = (n) => `${n.toLocaleString("de-AT", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} %`;
    const MONAT = MONATE[monat - 1];
    // Startseite: genau vier Kernzahlen, keine Diagramme, keine Tabelle, keine Auswahl
    pruefe(await kachel(p, `Eintritte im ${MONAT}`) === String(m.eintritte), `Eintritte im Monat = ${m.eintritte}`);
    pruefe(await kachel(p, `Austritte im ${MONAT}`) === String(m.austritte), `Austritte im Monat = ${m.austritte}`);
    pruefe(await kachel(p, "Im Dienst heute") === String(m.standEnde), `im Dienst heute = ${m.standEnde}`);
    pruefe(await kachel(p, "Fluktuation") === fmt(zw.fluktuation), `Fluktuation 12 Monate = ${fmt(zw.fluktuation)}`);
    pruefe(await p.$$eval("#seite-start .kachel", (x) => x.length) === 4, "Startseite: genau vier Zahlen");
    pruefe(await p.$$eval("#seite-start svg[role=img]", (x) => x.length) === 0, "Startseite: keine Diagramme");
    pruefe(!(await p.$("#seite-start .start-tabelle")) && !(await p.$("#seite-start select")), "Startseite: keine Tabelle, keine Auswahl");
    pruefe(Boolean(await p.$('#seite-start a.zur-auswertung[href="#auswertung"]')), "Startseite führt zur Auswertung");
    const vorAchtung = await p.$eval("#t-achtung", (h) => h.compareDocumentPosition(document.querySelector("#t-kern")) & 4);
    pruefe(Boolean(vorAchtung), "„Was ansteht“ steht vor den Zahlen");
    pruefe(zw.austritte > 0, "Demo-Daten enthalten Austritte");
    pruefe(!(await p.$(".start-hinweis")), "kein Hinweis auf fehlende Austritte, wenn es Austritte gibt");
    pruefe(await p.$$eval(".achtung h3", (h) => h.some((x) => x.textContent.includes("Befristung endet"))),
      "Personalbüro sieht ablaufende Befristungen");
    pruefe(await p.$eval(".achtung-raster", (e) => e.textContent.includes("Noch nicht angemeldet")), "Liste „Noch nicht angemeldet“");
    const zeile = await p.$eval(".achtung-raster .personen li", (li) => {
      const a = li.querySelector("a").getBoundingClientRect(), h = li.closest(".karte").querySelector("h3").getBoundingClientRect();
      const zahl = li.closest(".karte").querySelector("h3 .anzahl").getBoundingClientRect();
      return { innen: parseFloat(getComputedStyle(li).paddingLeft), buendig: Math.abs(a.left - h.left) < 2, zahlHoch: zahl.height };
    });
    pruefe(zeile.innen >= 8 && zeile.buendig, `Namenszeile: Innenabstand für Hover, Name bündig mit der Überschrift (${JSON.stringify(zeile)})`);
    pruefe(zeile.zahlHoch < 30, `Zahl im Kartenkopf bleibt ein kleines Oval (${zeile.zahlHoch} px hoch)`);
    const offen = await p.$$eval(".zu-tun-kasten.offen li", (li) => li.map((x) => x.textContent.replace(/\s+/g, " ").trim()));
    pruefe(offen.length === 5, `Startseite zeigt die ersten 5 offenen Punkte (${offen.length})`);
    pruefe(offen[0]?.includes("Zach") && await p.$eval(".zu-tun-kasten.offen li", (li) => li.classList.contains("ueberfaellig")),
      `überfälliger Punkt steht oben und ist markiert (${offen[0]})`);
    pruefe(offen[0]?.includes("überfällig"), "überfällig steht auch als Wort da (nicht nur Farbe)");
    pruefe(offen.some((x) => x.includes("Adler") && x.includes("Versicherungsnummer")), "Zeile nennt Person und was fehlt");
    pruefe((await p.textContent('.zu-tun-kasten.offen a.alle[href="#offen"]')).includes("Alle 7 offenen Punkte"), "Link „Alle 7 offenen Punkte“");
    pruefe(await p.$eval('.zu-tun-kasten.offen li a[href^="#akte/p4"]', (a) => Boolean(a)), "Name führt zur Akte");
    pruefe((await p.textContent(".zu-tun-kasten.unterschreiben")).includes("Aigner Eva"), "Zu unterschreiben zeigt die Person");
    pruefe(Boolean(await p.$('.zu-tun-kasten.unterschreiben a[href="#unterschreiben"]')), "Zu unterschreiben mit Link");
    await p.screenshot({ path: `${OUT}/startseite-hr.png`, fullPage: true });

    // Auswertung: alles im Detail, jede Zahl nur einmal
    await p.click('.navigation a[data-ziel="auswertung"]');
    await p.waitForSelector("#seite-auswertung #t-monat");
    pruefe(await p.$eval("#seite-start", (e) => e.hidden), "Auswertung ist eine eigene Seite");
    pruefe(await p.$eval('.navigation a[data-ziel="auswertung"]', (a) => a.getAttribute("aria-current") === "page"),
      "„Auswertung“ ist in der Navigation markiert");
    pruefe((await p.$$eval(".start-tabelle tbody tr", (r) => r.length)) === 12, "Jahrestabelle hat 12 Monate");
    pruefe(await p.$eval(".start-tabelle tr.gewaehlt th", (t) => t.textContent.includes("bis heute")),
      "laufender Monat ist in der Tabelle markiert");
    pruefe(await kachel(p, "Fluktuation 12 Monate") === fmt(zw.fluktuation), "Auswertung: Fluktuation 12 Monate");
    pruefe(Boolean(await kachel(p, "Brutto im Monat")), "Personalbüro sieht Brutto im Monat");
    pruefe(Boolean(await kachel(p, "Vollzeitäquivalente")), "Personalbüro sieht Vollzeitäquivalente");
    pruefe(await p.$$eval("#seite-auswertung svg[role=img]", (s) => s.length) === 2, "zwei Diagramme mit Beschreibung");
    const titel = await p.$$eval("#seite-auswertung .kachel-titel", (t) => t.map((x) => x.textContent.trim()));
    pruefe(new Set(titel).size === titel.length, `Auswertung: keine Kachel doppelt (${titel.join(", ")})`);
    pruefe(!titel.includes("Im Dienst") && titel.filter((t) => t.startsWith("Im Dienst")).length === 1, "„Im Dienst“ nur einmal");
    pruefe(!titel.some((t) => t.endsWith("im Jahr")), "Jahressummen nur in der Tabelle, nicht noch einmal als Kacheln");

    // Monat wechseln
    const vor = k.monatPlus(jahr, monat, -1);
    if (vor.jahr === jahr) {
      await p.selectOption('#aw-steuerung select[name="monat"]', String(vor.monat));
      await p.waitForFunction((t) => document.querySelector("#t-monat").textContent.includes(t),
        ["Jänner", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November"][vor.monat - 1]);
      const vm = k.monatsZahlen(d.belegschaft, vor.jahr, vor.monat, heute);
      pruefe(await kachel(p, "Stand am Monatsende") === String(vm.standEnde), "Vormonat zeigt Stand am Monatsende");
      pruefe(await kachel(p, "Eintritte") === String(vm.eintritte), "Vormonat zeigt seine Eintritte");
      pruefe(await kachel(p, "Im Dienst heute") === String(m.standEnde), "Vormonat: „Im Dienst heute“ steht unter Personal heute");
    }

    // Arbeitsort filtern
    await p.selectOption('#aw-steuerung select[name="monat"]', String(monat));
    await p.selectOption('#aw-steuerung select[name="arbeitsort"]', "s3");
    await p.waitForFunction(() => document.querySelector("#aw-untertitel").textContent.includes("Wien Mitte"));
    const nurS3 = k.monatsZahlen(d.belegschaft.filter((z) => z.standort_id === "s3"), jahr, monat, heute).standEnde;
    pruefe(await kachel(p, "Im Dienst heute") === String(nurS3), `Filter Arbeitsort: ${nurS3} im Dienst in Wien Mitte`);

    // Ohne Recht „Analyse herunterladen“: kein Download-Knopf, keine Rechte-Verwaltung
    pruefe(await p.$eval("#aw-pdf", (e) => e.hidden), "Personalbüro ohne Recht: kein Download-Knopf");
    pruefe(!(await p.$("[data-analyse-recht]")), "Personalbüro: keine Verwaltung des Download-Rechts");

    // Handy: Monatstabelle ohne seitliches Scrollen
    await p.setViewportSize({ width: 390, height: 844 });
    pruefe(await p.$eval(".start-tabelle", (t) => t.scrollWidth <= t.parentElement.clientWidth + 1), "Handy: Monatstabelle passt in die Breite");
    pruefe(await p.evaluate(() => document.documentElement.scrollWidth <= 390), "Handy: Auswertung ohne seitliches Scrollen");
    const hoehen = await p.$$eval("#seite-auswertung section[aria-labelledby='t-monat'] .kacheln-vier .kachel", (x) => x.map((e) => e.offsetHeight));
    pruefe(hoehen[0] === hoehen[1] && hoehen[2] === hoehen[3], `Handy: Kacheln einer Reihe gleich hoch (${hoehen})`);
    await p.setViewportSize({ width: 1280, height: 900 });

    // Dienstzettel-Erfassung bleibt erreichbar
    await p.goto(`${ADRESSE}#erfassen`);
    await p.waitForSelector("#seite-erfassen:not([hidden])");
    pruefe(await p.$eval("#seite-start", (e) => e.hidden), "„Neuer Mitarbeiter“ ist weiterhin eine eigene Seite");
    pruefe(p.jsFehler.length === 0, `keine JS-Fehler (${p.jsFehler.join("; ")})`);
    await p.close();

    // ------------------------------------------------ Admin: Download und Recht vergeben
    const pdf = Buffer.from("%PDF-1.4\n%%EOF\n");
    const adm = await neueSeite(browser, d, {
      rpc: rpcFuer(d),
      funktionen: { analyse: (b, seite) => { (seite.pdfAnfragen ||= []).push(b);
        return seite.pdfFehler ? { status: 403, body: { meldung: "Mit deinem Zugang kannst du die Analyse nicht herunterladen." } }
          : { roh: pdf, kopf: { "Content-Type": "application/pdf", "Content-Disposition": 'attachment; filename="Personalanalyse-2026-11.pdf"', "Access-Control-Expose-Headers": "content-disposition" } }; } },
    });
    await anmelden(adm, "admin@demo.invalid");
    await adm.waitForSelector("#t-kern");
    pruefe(!(await adm.$("#seite-start .knopf-pdf")), "Startseite hat keinen Download-Knopf");
    await adm.goto(`${ADRESSE}#auswertung`);
    await adm.waitForSelector("#seite-auswertung #t-monat");
    pruefe(!(await adm.$eval("#aw-pdf", (e) => e.hidden)), "Admin mit Recht: Knopf „PDF herunterladen“ in der Auswertung");
    await adm.selectOption('#aw-steuerung select[name="arbeitsort"]', "s3");
    const [download] = await Promise.all([adm.waitForEvent("download"), adm.click("#aw-pdf")]);
    pruefe(download.suggestedFilename() === "Personalanalyse-2026-11.pdf", "PDF wird mit Dateinamen heruntergeladen");
    pruefe(adm.pdfAnfragen[0]?.monat === monat && adm.pdfAnfragen[0]?.jahr === jahr && adm.pdfAnfragen[0]?.standort === "s3",
      "gewählter Monat und Arbeitsort gehen an den Server");
    adm.pdfFehler = true;
    await adm.click("#aw-pdf");
    await adm.waitForSelector("#aw-pdf-meldung:not([hidden])");
    pruefe((await adm.textContent("#aw-pdf-meldung")).includes("nicht herunterladen"), "Ablehnung vom Server wird angezeigt");
    pruefe(!(await adm.$("[data-analyse-recht]")), "Auswertung zeigt die Vergabe des Rechts nicht");
    await adm.screenshot({ path: `${OUT}/startseite-admin.png`, fullPage: true });

    // Vergabe in den Einstellungen
    await adm.goto(`${ADRESSE}#einstellungen`);
    await adm.waitForSelector("#einstellung-analyse:not([hidden]) [data-analyse-recht]");
    pruefe(await adm.$$eval("[data-analyse-recht]", (x) => x.length) === 7, "Einstellungen: alle Rollen außer „nur eigene Daten“");
    pruefe(await adm.$eval('[data-analyse-recht="geschaeftsfuehrung"]', (x) => x.checked), "GF ist angehakt");
    pruefe(!(await adm.$eval("#t-rechte", (e) => e.closest("section").hidden)), "Admin sieht auch die übrigen Einstellungen");
    await adm.check('[data-analyse-recht="hr"]');
    await adm.waitForFunction(() => !document.querySelector('[data-analyse-recht="hr"]').disabled);
    pruefe(adm.gesetzt?.[0]?.p_rolle === "hr" && adm.gesetzt[0].p_darf === true, "Admin gibt dem Personalbüro das Recht");
    pruefe((await adm.textContent("#einstellungen-status")).includes("Gespeichert"), "Bestätigung nach dem Speichern");
    await adm.uncheck('[data-analyse-recht="admin"]');
    await adm.waitForFunction(() => !document.querySelector('[data-analyse-recht="admin"]').disabled);
    await adm.goto(`${ADRESSE}#auswertung`);
    await adm.waitForSelector("#seite-auswertung #t-monat");
    pruefe(await adm.$eval("#aw-pdf", (e) => e.hidden), "eigenes Recht entzogen: kein Download-Knopf mehr");
    pruefe(adm.jsFehler.length === 0, `keine JS-Fehler (${adm.jsFehler.join("; ")})`);
    await adm.close();
    d.rollen_recht.find((r) => r.rolle === "admin").darf_analyse_export = true;

    // Geschäftsführung ohne „verwalten“: Einstellungen zeigen nur die Analyse-Vergabe; Ablehnung setzt den Haken zurück
    const gf = await neueSeite(browser, d, { rpc: rpcFuer(d, {
      analyse_recht_setzen: () => ({ status: 400, body: { message: "Das Recht „Analyse herunterladen“ können nur Rollen ändern, die es vergeben dürfen." } }) }) });
    await anmelden(gf, "gf@demo.invalid");
    await gf.waitForSelector("#t-kern");
    pruefe(!(await gf.$eval('.navigation a[data-ziel="einstellungen"]', (a) => a.hidden)), "GF sieht „Einstellungen“");
    await gf.goto(`${ADRESSE}#einstellungen`);
    await gf.waitForSelector("#einstellung-analyse:not([hidden]) [data-analyse-recht]");
    pruefe(await gf.$eval("#t-rechte", (e) => e.closest("section").hidden), "GF ohne „verwalten“ sieht nur die Analyse-Vergabe");
    await gf.click('[data-analyse-recht="buchhaltung"]');
    await gf.waitForSelector("#einstellungen-status.fehler");
    pruefe(!(await gf.$eval('[data-analyse-recht="buchhaltung"]', (x) => x.checked)), "abgelehnt: Haken springt zurück");
    pruefe(gf.jsFehler.length === 0, `keine JS-Fehler (${gf.jsFehler.join("; ")})`);
    await gf.close();

    // ------------------------------------------------ Studioleitung: eigene Studios, kein Geld, keine Personendaten
    const sl = await neueSeite(browser, d, { rpc: rpcFuer(d) });
    await anmelden(sl, "sl@demo.invalid");
    await sl.waitForSelector("#t-kern");
    const nurS1 = k.monatsZahlen(d.belegschaft.filter((z) => z.standort_id === "s1"), jahr, monat, heute).standEnde;
    pruefe(await kachel(sl, "Im Dienst heute") === String(nurS1), `Studioleitung sieht nur ihr Studio (${nurS1})`);
    pruefe(!(await sl.$$eval(".achtung h3", (h) => h.some((x) => x.textContent.includes("Befristung")))),
      "ohne Personendaten keine Befristungen");
    pruefe(!(await sl.$(".zu-tun-kasten.unterschreiben")), "ohne Arbeitgeber-Recht kein „Zu unterschreiben“");
    await sl.screenshot({ path: `${OUT}/startseite-studioleitung.png`, fullPage: true });
    await sl.goto(`${ADRESSE}#auswertung`);
    await sl.waitForSelector("#seite-auswertung #t-monat");
    pruefe(!(await kachel(sl, "Brutto im Monat")), "Studioleitung sieht kein Brutto");
    pruefe(!sl.anfragen.some((a) => a.pfad === "/rest/v1/entgelt"), "für die Studioleitung wird kein Entgelt geladen");
    pruefe(!(await kachel(sl, "Vollzeitäquivalente")), "ohne Personendaten keine Vollzeitäquivalente");
    pruefe(await sl.$eval('#aw-steuerung select[name="arbeitsort"]', (s) => s.closest("label").hidden),
      "bei nur einem Arbeitsort keine Ortsauswahl");
    pruefe(await sl.$eval("#aw-pdf", (e) => e.hidden), "Studioleitung: kein Download-Knopf");
    pruefe(!(await sl.$("[data-analyse-recht]")), "Studioleitung: keine Rechte-Verwaltung");
    pruefe(sl.jsFehler.length === 0, `keine JS-Fehler (${sl.jsFehler.join("; ")})`);
    await sl.close();

    // ------------------------------------------------ Noch keine Austritte: Hinweis
    const leer = daten();
    leer.belegschaft = leer.belegschaft.map((z) => ({ ...z, austritt: null }));
    const v = await neueSeite(browser, leer, { rpc: rpcFuer(leer) });
    await anmelden(v, "verw@demo.invalid");
    await v.waitForSelector("#t-kern");
    pruefe(await v.$eval(".start-hinweis", (e) => e.textContent.replace(/\s+/g, " ").includes("Es ist noch kein Austritt erfasst. Austritte und Fluktuation stehen deshalb auf 0.")),
      "ohne Austritte erklärt ein Hinweis, warum die Fluktuation leer ist");
    pruefe(await kachel(v, "Fluktuation") === "0,0 %", "Fluktuation ohne Austritte 0,0 %");

    // Handybreite: nichts ragt seitlich hinaus
    await v.setViewportSize({ width: 390, height: 844 });
    pruefe(await v.evaluate(() => document.documentElement.scrollWidth <= 390), "am Handy kein seitliches Scrollen");
    await v.screenshot({ path: `${OUT}/startseite-handy.png`, fullPage: true });
    pruefe(v.jsFehler.length === 0, `keine JS-Fehler (${v.jsFehler.join("; ")})`);
    await v.close();

    // ------------------------------------------------ Nichts offen: keine Kästen
    const n = await neueSeite(browser, d, { rpc: rpcFuer(d, { offene_punkte: () => [], arbeitgeber_offen_liste: () => [] }) });
    await anmelden(n, "hr@demo.invalid");
    await n.waitForSelector("#t-kern");
    pruefe(!(await n.$(".zu-tun-kasten")), "ohne offene Punkte und Unterschriften keine Kästen");
    pruefe(n.jsFehler.length === 0, `keine JS-Fehler (${n.jsFehler.join("; ")})`);
    await n.close();

    // ------------------------------------------------ Fehler beim Laden
    const f = await neueSeite(browser, d, { rpc: rpcFuer(d, { mitarbeiter_verzeichnis: () => ({ status: 500, body: { message: "kaputt" } }) }) });
    await anmelden(f, "hr@demo.invalid");
    await f.waitForSelector("#start-inhalt .fehler");
    pruefe(await f.$eval("#start-inhalt .fehler", (e) => e.textContent.includes("konnten nicht geladen werden")),
      "Ladefehler wird verständlich angezeigt");
    await f.close();
  } catch (e) {
    pruefe(false, `Abbruch: ${e.message.split("\n").slice(0, 3).join(" | ")}`);
  } finally {
    await browser.close();
    server.close();
  }
  ende("UI-Tests Startseite bestanden");
})();
