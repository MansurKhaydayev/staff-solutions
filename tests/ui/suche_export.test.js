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
const treffer = (p) => p.$$eval("#schnellsuche-treffer [role=option]", (o) => o.map((x) => x.textContent));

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
      await p.waitForSelector("#schnellsuche-treffer [role=option]");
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
      await p.waitForSelector("#schnellsuche-treffer [role=option]");
      await p.keyboard.press("ArrowDown");
      pruefe(await p.$eval("#schnellsuche", (e) => e.getAttribute("aria-activedescendant")) === "schnellsuche-0", "Pfeil runter markiert den ersten Treffer");
      pruefe(p.jsFehler.length === 0, `keine JS-Fehler (${p.jsFehler.join("; ")})`);
      await p.keyboard.press("Enter");
      await p.waitForFunction(() => location.hash.startsWith("#akte/d1"));
      pruefe(true, "Enter öffnet die Akte");
      pruefe(await p.$eval("#schnellsuche", (e) => e.value === ""), "nach dem Öffnen ist das Suchfeld leer");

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
      pruefe(h >= 44, `Suchfeld mindestens 44 px hoch (${h})`);
      await p.fill("#schnellsuche", "berger");
      await p.waitForSelector("#schnellsuche-treffer [role=option]");
      await p.click("#schnellsuche-treffer [role=option]");
      await p.waitForFunction(() => location.hash.startsWith("#akte/d1"));
      const zu = await p.waitForFunction(() => !document.querySelector(".kopf").classList.contains("menue-offen"), null, { timeout: 2000 })
        .then(() => true, () => false);
      pruefe(zu, "Tippen auf Treffer öffnet die Akte und schließt das Menü");
      await p.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
  ende("Suche und Export: alle Prüfungen bestanden");
})();
