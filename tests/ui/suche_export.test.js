// Browser-Test: schnelle Suche in der Seitenleiste und Excel-Export der Mitarbeiterliste.
// Aufruf: NODE_PATH=$(npm root -g) node tests/ui/suche_export.test.js app /tmp/ui
const { chromium, demoDaten, starteServer, neueSeite, anmelden, pruefer, plus } = require("./mock.js");

const [APP = "app"] = process.argv.slice(2);
const { pruefe, ende } = pruefer();

const zeile = (id, vorname, nachname, standort, mehr = {}) => ({ dienstverhaeltnis_id: id, mitarbeiter_id: `m${id}`, vorname, nachname,
  funktion_id: "f2", standort_id: standort, eintritt: plus(-100), austritt: null, erfasst_am: `${plus(-101)}T10:00:00Z`,
  telefon: "+43 660 1111111", email: `${id}@demo.invalid`, beschaeftigungsart: "teilzeit", wochenstunden: 20, befristet_bis: null,
  angemeldet: true, ...mehr });
const LISTE = [
  zeile("d1", "Anna", "Berger", "s1"),
  zeile("d2", "Jörg", "Müller", "s1"),
  zeile("d3", "Bernd", "Bauer", "s3", { austritt: plus(-10) }),
  zeile("d4", "Clara", "=Moser", "s1"),
];

function daten() {
  const d = demoDaten();
  d.dienstverhaeltnis = []; d.mitarbeiter = [];
  return d;
}

const rpcFuer = (liste, extra = {}) => ({
  mitarbeiter_verzeichnis: () => liste, mitarbeiter_status: () => [], offene_punkte: () => [], ...extra,
});
const treffer = (p) => p.$$eval("#schnellsuche-treffer [data-id]", (o) => o.map((x) => x.textContent));

(async () => {
  const server = await starteServer(APP);
  const browser = await chromium.launch();
  try {
    // ------------------------------------------------ Suche als Personalbüro
    console.log("\n# Suche: Personalbüro am PC");
    {
      const p = await neueSeite(browser, daten(), { rpc: rpcFuer(LISTE) });
      await anmelden(p, "hr@demo.invalid");
      await p.keyboard.press("Control+k");
      pruefe(await p.evaluate(() => document.activeElement?.id === "schnellsuche"), "Strg+K setzt den Cursor ins Suchfeld");
      await p.keyboard.type("ber");
      await p.waitForSelector("#schnellsuche-treffer [data-id]");
      const t = await treffer(p);
      pruefe(t.length === 2 && t[0].includes("Berger Anna") && t[1].includes("Bauer Bernd"), `„ber“: Berger vor ausgetretenem Bauer (${t.join(" | ")})`);
      pruefe(t[0].includes("Servicekraft") && t[0].includes("Leoben"), "Treffer zeigt Funktion und Arbeitsort");
      pruefe(t[1].includes("Austritt"), "ausgetretene Person ist als solche erkennbar");
      pruefe(await p.$eval("#schnellsuche", (e) => e.getAttribute("aria-expanded")) === "true", "Liste ist als aufgeklappt gemeldet");
      await p.fill("#schnellsuche", "muller");
      await p.waitForFunction(() => document.querySelector("#schnellsuche-treffer").textContent.includes("Müller"));
      pruefe((await treffer(p)).length === 1, "„muller“ findet Müller");
      await p.fill("#schnellsuche", "xyz");
      await p.waitForFunction(() => document.querySelector("#schnellsuche-treffer").textContent.includes("Niemand gefunden"));
      pruefe(true, "keine Treffer: „Niemand gefunden“");
      await p.keyboard.press("Escape");
      pruefe((await treffer(p)).length === 0 && await p.$eval("#schnellsuche", (e) => e.value === ""), "Esc leert Feld und Liste");
      await p.fill("#schnellsuche", "anna");
      await p.waitForSelector("#schnellsuche-treffer [data-id]");
      await p.keyboard.press("ArrowDown");
      pruefe(await p.$eval("#schnellsuche", (e) => e.getAttribute("aria-activedescendant")) === "schnellsuche-0", "Pfeil runter markiert den ersten Treffer");
      pruefe(p.jsFehler.length === 0, `keine JS-Fehler (${p.jsFehler.join("; ")})`);
      await p.keyboard.press("Enter");
      await p.waitForFunction(() => location.hash.startsWith("#akte/d1"));
      pruefe(true, "Enter öffnet die Akte");
      pruefe(await p.$eval("#schnellsuche", (e) => e.value === ""), "nach dem Öffnen ist das Suchfeld leer");

      // Verlassen des Felds schließt die Liste; Ansage für Screenreader
      await p.fill("#schnellsuche", "ber");
      await p.waitForSelector("#schnellsuche-treffer [data-id]");
      pruefe((await p.textContent("#schnellsuche-status")).includes("2 Treffer"), "Screenreader-Ansage nennt die Trefferzahl");
      await p.keyboard.press("Tab");
      pruefe((await treffer(p)).length === 0 && await p.$eval("#schnellsuche", (e) => e.getAttribute("aria-expanded")) === "false",
        "Tab aus dem Feld schließt die Liste");

      // „/“ in einem anderen Feld tippen: kein Sprung ins Suchfeld
      await p.click('.navigation a[data-ziel="erfassen"]');
      await p.waitForSelector("#seite-erfassen:not([hidden])");
      await p.click('#dienstzettel input[name="vorname"]');
      await p.keyboard.type("a/b");
      pruefe(await p.evaluate(() => document.activeElement?.name === "vorname" && document.activeElement.value === "a/b"),
        "„/“ im Formular bleibt im Feld");
      await p.click("#seite-erfassen h1");
      await p.keyboard.press("/");
      pruefe(await p.evaluate(() => document.activeElement?.id === "schnellsuche"), "„/“ außerhalb von Feldern öffnet die Suche");
      await p.close();
    }

    // ------------------------------------------------ Abmelden: nichts bleibt für die nächste Person
    console.log("\n# Suche: Abmelden und veraltete Liste");
    {
      let liste = LISTE;
      let aufrufe = 0;
      const p = await neueSeite(browser, daten(), { rpc: rpcFuer(null, { mitarbeiter_verzeichnis: () => { aufrufe += 1; return liste; } }) });
      await anmelden(p, "hr@demo.invalid");
      await p.fill("#schnellsuche", "müller");
      await p.waitForSelector("#schnellsuche-treffer [data-id]");
      // Nach dem Abmelden lädt die Seite neu: darauf warten, sonst kommt das nächste Öffnen dazwischen
      await Promise.all([p.waitForEvent("load"), p.click("#abmelden")]);
      await p.waitForSelector("#anmelde-formular");
      liste = [];
      await anmelden(p, "sl@demo.invalid");
      pruefe(await p.$eval("#schnellsuche", (e) => e.value === "") && (await treffer(p)).length === 0,
        "nach Abmelden und neuer Anmeldung: Suchfeld und Treffer leer");
      await p.fill("#schnellsuche", "müller");
      await p.waitForFunction(() => document.querySelector("#schnellsuche-treffer").textContent.includes("Niemand gefunden"));
      pruefe(true, "die neue Person findet die Mitarbeiter der vorigen nicht");

      // Liste älter als eine Minute: beim Fokus neu laden (neu angelegte Person wird gefunden)
      liste = [...LISTE, zeile("d9", "Nora", "Neu", "s1")];
      await p.keyboard.press("Escape");
      await p.click('.navigation a[data-ziel="start"]');
      const vorher = aufrufe;
      await p.evaluate(() => { const echt = Date.now; Date.now = () => echt() + 120000; });
      await p.click("#schnellsuche");
      await p.keyboard.type("nora");
      await p.waitForFunction(() => document.querySelector("#schnellsuche-treffer").textContent.includes("Neu Nora"));
      pruefe(aufrufe > vorher, "veraltete Liste wird beim Fokus neu geladen");
      await p.close();
    }

    // ------------------------------------------------ Standortleitung: nur, was das Verzeichnis liefert
    console.log("\n# Suche: Standortleitung");
    {
      const p = await neueSeite(browser, daten(), { rpc: rpcFuer(LISTE.filter((z) => z.standort_id === "s1")) });
      await anmelden(p, "sl@demo.invalid");
      await p.fill("#schnellsuche", "ba");
      await p.waitForFunction(() => document.querySelector("#schnellsuche-treffer").textContent.length > 0);
      pruefe(!(await p.textContent("#schnellsuche-treffer")).includes("Bauer"), "Person außerhalb der Reichweite wird nicht gefunden");
      await p.close();
    }

    // ------------------------------------------------ Handy: Suchfeld im aufgeklappten Menü
    console.log("\n# Suche: Handy");
    {
      const p = await neueSeite(browser, daten(), { rpc: rpcFuer(LISTE), groesse: { width: 390, height: 844 } });
      await anmelden(p, "hr@demo.invalid");
      pruefe(!(await p.isVisible("#schnellsuche")), "zugeklappt: Suchfeld nicht sichtbar");
      await p.click("#menue-knopf");
      pruefe(await p.isVisible("#schnellsuche"), "aufgeklappt: Suchfeld sichtbar");
      const h = await p.$eval("#schnellsuche", (e) => e.getBoundingClientRect().height);
      pruefe(h >= 48, `Suchfeld mindestens 48 px hoch (${h})`);
      await p.fill("#schnellsuche", "berger");
      await p.waitForSelector("#schnellsuche-treffer [data-id]");
      await p.click("#schnellsuche-treffer [data-id]");
      await p.waitForFunction(() => location.hash.startsWith("#akte/d1"));
      const zu = await p.waitForFunction(() => !document.querySelector(".kopf").classList.contains("menue-offen"), null, { timeout: 2000 })
        .then(() => true, () => false);
      pruefe(zu, "Tippen auf Treffer öffnet die Akte und schließt das Menü");
      await p.close();
    }
    // ------------------------------------------------ Export als Personalbüro
    console.log("\n# Export: Personalbüro");
    {
      const vermerke = [];
      const d = daten();
      d.rollen_recht.find((r) => r.rolle === "hr").darf_liste_export = true;
      const p = await neueSeite(browser, d, { rpc: rpcFuer(LISTE, { liste_export_vermerken: (b) => { vermerke.push(b); return 77; } }) });
      await anmelden(p, "hr@demo.invalid");
      await p.click('.navigation a[data-ziel="mitarbeiter"]');
      await p.waitForSelector("#liste tr");
      pruefe(await p.isVisible("#liste-export"), "Personalbüro sieht „Als Excel herunterladen“");
      await p.selectOption('#filter select[name="standort"]', "s1");
      const anzahl = await p.$$eval("#liste tr", (t) => t.length);
      const [download] = await Promise.all([p.waitForEvent("download"), p.click("#liste-export")]);
      pruefe(download.suggestedFilename() === `mitarbeiter_${plus(0)}.csv`, `Dateiname ${download.suggestedFilename()}`);
      const inhalt = require("fs").readFileSync(await download.path(), "utf8");
      pruefe(inhalt.startsWith("\uFEFFNachname;Vorname;Funktion;Arbeitsort;Status"), "CSV mit Kopfzeile und UTF-8-Kennung");
      pruefe(inhalt.includes("Berger;Anna") && inhalt.includes("Müller;Jörg"), "gefilterte Personen mit Umlauten enthalten");
      pruefe(!inhalt.includes("Bauer"), "Person außerhalb des Filters fehlt");
      pruefe(inhalt.includes("'=Moser"), "Formel-Zelle ist entschärft");
      pruefe(inhalt.includes("0043 660 1111111") && !inhalt.includes("'+43") && inhalt.includes("d1@demo.invalid"), "Kontakt mit Recht Kontakt enthalten");
      pruefe(!/AT\d{2}|IBAN|Versicherungsnummer/.test(inhalt), "keine IBAN oder Versicherungsnummer");
      pruefe(inhalt.trim().split("\r\n").length === anzahl + 1, `so viele Zeilen wie angezeigt (${anzahl})`);
      pruefe(vermerke.length === 1 && vermerke[0].p_anzahl === anzahl && vermerke[0].p_filter.standort === "s1",
        "Export ist vorher mit Anzahl und Filter vermerkt");

      await p.close();
    }

    // ------------------------------------------------ Vermerk schlägt fehl: keine Datei
    console.log("\n# Export: Datenbank lehnt ab");
    {
      const d = daten();
      d.rollen_recht.find((r) => r.rolle === "hr").darf_liste_export = true;
      const p = await neueSeite(browser, d, { rpc: rpcFuer(LISTE, {
        liste_export_vermerken: () => ({ status: 400, body: { message: "Mit deinem Zugang kannst du die Liste nicht exportieren." } }) }) });
      await anmelden(p, "hr@demo.invalid");
      await p.click('.navigation a[data-ziel="mitarbeiter"]');
      await p.waitForSelector("#liste tr");
      let geladen = false;
      p.on("download", () => { geladen = true; });
      await p.click("#liste-export");
      await p.waitForSelector("#liste-export-meldung:not([hidden])");
      pruefe((await p.textContent("#liste-export-meldung")).includes("nicht exportieren"), "Fehlermeldung der Datenbank sichtbar");
      await p.waitForTimeout(300);
      pruefe(!geladen, "keine Datei ohne Vermerk");
      await p.close();
    }

    // ------------------------------------------------ ohne Recht: kein Knopf; Admin sieht die Spalte in den Rechten
    console.log("\n# Export: Rechte");
    {
      const p = await neueSeite(browser, daten(), { rpc: rpcFuer(LISTE) });
      await anmelden(p, "sl@demo.invalid");
      await p.click('.navigation a[data-ziel="mitarbeiter"]');
      await p.waitForSelector("#liste tr");
      pruefe(!(await p.isVisible("#liste-export")), "Standortleitung ohne Recht: kein Export-Knopf");
      await p.close();
      const a = await neueSeite(browser, daten(), { rpc: rpcFuer(LISTE) });
      await anmelden(a, "admin@demo.invalid");
      await a.click('.navigation a[data-ziel="einstellungen"]');
      await a.waitForSelector('#rechte input[data-feld="darf_liste_export"]');
      pruefe(await a.$$eval('#rechte input[data-feld="darf_liste_export"]', (x) => x.length) === 8, "Rechtetabelle: Spalte „Liste exportieren“ für jede Rolle");
      await a.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
  ende("Suche und Export: alle Prüfungen bestanden");
})();
