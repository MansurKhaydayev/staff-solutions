// Browser-Test: neutrale Rollen und Begriffe (Datenbank seit Migration 036–040).
// Rollen standortleitung/bereichsleitung, Gruppen zentrale/leitung/sonstige,
// Arbeitsorte standort/zentrale und Anzeigewörter aus der Tabelle begriff.
// Aufruf: NODE_PATH=$(npm root -g) node tests/ui/rollen.test.js app /tmp/ui
const { chromium, demoDaten, starteServer, neueSeite, anmelden, pruefer } = require("./mock.js");

const [APP = "app"] = process.argv.slice(2);
const { pruefe, ende } = pruefer();

const optionen = (p, sel) => p.$$eval(`${sel} option`, (os) => os.filter((o) => o.value).map((o) => o.value));
const RPC = { mitarbeiter_verzeichnis: () => [], offene_punkte: () => [] };

function daten() {
  const d = demoDaten();
  d.dienstverhaeltnis = []; d.mitarbeiter = [];
  d.onboarding_unterlage = [
    { id: "b4", organisation_id: "o", bezeichnung: "Aushändigung Arbeitskleidung", reihenfolge: 4, pflicht: true, gilt_fuer: "standort", aktiv: true },
  ];
  return d;
}

async function erfassenOeffnen(p) {
  await p.click('.navigation a[data-ziel="erfassen"]');
  await p.waitForSelector("#seite-erfassen:not([hidden])");
}

(async () => {
  const server = await starteServer(APP);
  const browser = await chromium.launch();
  try {
    // ------------------------------------------------ Standortleitung (Gruppe leitung)
    {
      const p = await neueSeite(browser, daten(), { rpc: RPC });
      await anmelden(p, "sl@demo.invalid");
      pruefe((await p.textContent("#wer")).includes("Studioleitung"), "Rollenname kommt aus rollen_recht.bezeichnung (Studioleitung)");
      pruefe(!(await p.$eval('[data-ziel="erfassen"]', (e) => e.hidden)), "Standortleitung darf Mitarbeiter anlegen");
      pruefe(!(await p.$eval('[data-ziel="offen"]', (e) => e.hidden)), "Standortleitung sieht offene Punkte");
      await erfassenOeffnen(p);
      const f = await optionen(p, '#dienstzettel select[name="funktion"]');
      pruefe(f.join() === "f1,f2", `nur Funktionen mit anlegen_durch = standortleitung (${f})`);
      await p.selectOption('#dienstzettel select[name="funktion"]', "f1");
      const s = await optionen(p, '#dienstzettel select[name="standort"]');
      pruefe(s.join() === "s1", `nur zugeordnete Standorte der Art standort (${s})`);
      pruefe(p.jsFehler.length === 0, `keine JS-Fehler (${p.jsFehler.join("; ")})`);
      await p.close();
    }

    // ------------------------------------------------ Personalbüro (Gruppe zentrale): Arbeitsorte je Bereich
    {
      const p = await neueSeite(browser, daten(), { rpc: RPC });
      await anmelden(p, "hr@demo.invalid");
      await erfassenOeffnen(p);
      await p.selectOption('#dienstzettel select[name="funktion"]', "f4");
      let s = await optionen(p, '#dienstzettel select[name="standort"]');
      pruefe(s.join() === "s4", `Funktion der Zentrale nur in der Zentrale (${s})`);
      await p.selectOption('#dienstzettel select[name="funktion"]', "f1");
      s = await optionen(p, '#dienstzettel select[name="standort"]');
      pruefe(s.length === 3 && !s.includes("s4"), `Standort-Funktion nicht in der Zentrale (${s})`);
      pruefe(p.jsFehler.length === 0, `keine JS-Fehler (${p.jsFehler.join("; ")})`);
      await p.close();
    }

    // ------------------------------------------------ Verwaltung (Gruppe sonstige)
    {
      const p = await neueSeite(browser, daten(), { rpc: RPC });
      await anmelden(p, "verw@demo.invalid");
      pruefe(await p.$eval('[data-ziel="offen"]', (e) => e.hidden), "Verwaltung sieht keine offenen Punkte");
      pruefe(await p.$eval('[data-ziel="erfassen"]', (e) => e.hidden), "Verwaltung darf nicht anlegen");
      await p.close();
    }

    // ------------------------------------------------ Admin: Einstellungen mit neuen Werten
    {
      const d = daten();
      const p = await neueSeite(browser, d, { rpc: RPC });
      await anmelden(p, "admin@demo.invalid");
      await p.click('.navigation a[data-ziel="einstellungen"]');
      await p.waitForSelector("#funktionen tr");
      const kopf = await p.$$eval("#funktionen-kopf th", (ths) => ths.map((t) => t.textContent.trim()));
      pruefe(kopf[2] === "Studioleitung darf anlegen" && kopf[3] === "Regionalleitung darf anlegen",
        `Spalten mit Anzeigenamen, Studioleitung zuerst (${kopf})`);
      pruefe(await p.$eval('#funktionen [data-id="f3"][data-rolle="bereichsleitung"]', (e) => e.checked),
        "Häkchen aus anlegen_durch = bereichsleitung");
      pruefe(!(await p.$eval('#funktionen [data-id="f3"][data-rolle="standortleitung"]', (e) => e.checked)),
        "kein Häkchen für standortleitung bei f3");
      pruefe(await p.$eval('#funktionen [data-id="f4"][data-rolle="standortleitung"]', (e) => e.disabled),
        "Funktion der Zentrale: Leitungen nicht wählbar");
      const zeileF4 = await p.$eval('#funktionen [data-id="f4"]', (e) => e.closest("tr").textContent);
      pruefe(zeileF4.includes("Büro"), "Funktion der Zentrale zeigt „Büro“");
      await p.check('#funktionen [data-id="f3"][data-rolle="standortleitung"]');
      await p.waitForFunction(() => document.querySelector("#einstellungen-status")?.textContent.includes("Gespeichert"));
      const f3 = d.funktion.find((x) => x.id === "f3");
      pruefe(f3.anlegen_durch.includes("standortleitung") && f3.anlegen_durch.includes("bereichsleitung"),
        `gespeichert mit neutralen Rollennamen (${f3.anlegen_durch})`);

      await p.waitForSelector('#onboarding-einstellungen select[data-feld="gilt_fuer"]');
      const gilt = await p.$eval('#onboarding-einstellungen select[data-feld="gilt_fuer"]', (s) => s.value);
      pruefe(gilt === "standort", `gilt_fuer zeigt den Wert standort (${gilt})`);
      const neu = await p.$$eval('#onboarding-neu select[name="gilt_fuer"] option', (os) => os.map((o) => `${o.value}=${o.textContent}`));
      pruefe(neu.join() === "beide=Studio und Büro,standort=nur Studio,zentrale=nur Büro", `neue Unterlage: Werte und Texte (${neu})`);
      pruefe(p.jsFehler.length === 0, `keine JS-Fehler (${p.jsFehler.join("; ")})`);
      await p.close();
    }

    // ------------------------------------------------ Andere Firma: eigene Wörter aus begriff und rollen_recht
    {
      const d = daten();
      d.begriff = [{ schluessel: "standort", einzahl: "Filiale", mehrzahl: "Filialen" },
        { schluessel: "zentrale", einzahl: "Zentrale", mehrzahl: "Zentrale" }];
      d.rollen_recht.find((r) => r.rolle === "standortleitung").bezeichnung = "Filialleitung";
      const p = await neueSeite(browser, d, { rpc: RPC });
      await anmelden(p, "admin@demo.invalid");
      await p.click('.navigation a[data-ziel="einstellungen"]');
      await p.waitForSelector("#funktionen tr");
      const kopf = await p.$$eval("#funktionen-kopf th", (ths) => ths.map((t) => t.textContent.trim()));
      pruefe(kopf.includes("Filialleitung darf anlegen"), `Spalte mit eigenem Rollennamen (${kopf})`);
      const zeileF1 = await p.$eval('#funktionen [data-id="f1"]', (e) => e.closest("tr").textContent);
      pruefe(zeileF1.includes("Filiale"), "Bereich mit eigenem Wort (Filiale)");
      await p.waitForSelector('#onboarding-einstellungen select[data-feld="gilt_fuer"]');
      const neu = await p.$$eval('#onboarding-neu select[name="gilt_fuer"] option', (os) => os.map((o) => o.textContent));
      pruefe(neu.join() === "Filiale und Zentrale,nur Filiale,nur Zentrale", `Unterlagen mit eigenen Wörtern (${neu})`);
      pruefe(p.jsFehler.length === 0, `keine JS-Fehler (${p.jsFehler.join("; ")})`);
      await p.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
  ende("UI-Tests Rollen bestanden");
})();
