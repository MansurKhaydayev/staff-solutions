// Browser-Test: Seite „Organigramm“ (wer leitet welche Region und welches Studio).
// Aufruf: NODE_PATH=$(npm root -g) node tests/ui/organigramm.test.js app /tmp/ui
// Mit BILDER=1 entstehen zusätzlich Bildschirmfotos (Büro und Handy, hell und dunkel) im Ausgabeordner.
const fs = require("fs");
const { chromium, demoDaten, starteServer, neueSeite, anmelden, pruefer, plus } = require("./mock.js");

const [APP = "app", OUT = "/tmp/ui"] = process.argv.slice(2);
const { pruefe, ende } = pruefer();

function daten() {
  const d = demoDaten();
  d.dienstverhaeltnis = []; d.mitarbeiter = [];
  d.standort.push(
    { id: "s5", name: "Graz Süd", art: "standort", vertragsbezeichnung: "DemoFit Graz Süd", gesellschaft_id: "g2", tarifzone_id: "zs" },
    { id: "s6", name: "Kapfenberg", art: "standort", vertragsbezeichnung: "DemoFit Kapfenberg", gesellschaft_id: "g2", tarifzone_id: "zs" },
    { id: "s7", name: "Wien Donaustadt", art: "standort", vertragsbezeichnung: "DemoFit Wien Donaustadt", gesellschaft_id: "g3", tarifzone_id: "zw" },
  );
  d.funktion.push(
    { id: "f5", name: "Regionalleitung", bereich: "standort", anlegen_durch: [], leiterzulage_moeglich: true },
    { id: "f6", name: "Büroleitung", bereich: "zentrale", anlegen_durch: [], leiterzulage_moeglich: false },
  );
  return d;
}

// Erfundene Personen (wie mitarbeiter_verzeichnis)
let n = 0;
const z = (vorname, nachname, funktion_id, standort_id, eintritt, mehr = {}) => ({
  dienstverhaeltnis_id: `dv${++n}`, mitarbeiter_id: `m${n}`, vorname, nachname, funktion_id, standort_id,
  eintritt, austritt: null, erfasst_am: `${eintritt}T09:00:00Z`, telefon: "+43 660 0000000",
  email: `${vorname.toLowerCase()}.${nachname.toLowerCase()}@demo.invalid`, beschaeftigungsart: "vollzeit", wochenstunden: 40,
  befristet_bis: null, angemeldet: true, ...mehr,
});
const VERZEICHNIS = [
  z("Katharina", "Leitner", "f5", "s1", plus(-700)),
  z("Markus", "Steiner", "f5", "s3", plus(-12)),
  z("Lena", "Gruber", "f3", "s1", plus(-500)),
  z("Jonas", "Huber", "f3", "s2", plus(-300), { austritt: plus(10) }),
  z("Sophie", "Pichler", "f3", "s2", plus(14)),
  z("David", "Moser", "f3", "s5", plus(-900)),
  z("Ivana", "Horvat", "f3", "s3", plus(-8)),
  z("Felix", "Brunner", "f3", "s7", plus(-420)),
  z("Clara", "Eder", "f6", "s4", plus(-1000)),
  z("Paul", "Wagner", "f2", "s1", plus(-200)),
  z("Nina", "Fuchs", "f4", "s4", plus(-300)),
  z("Alt", "Weg", "f3", "s6", plus(-900), { austritt: plus(-20) }),
];
const RPC = { mitarbeiter_verzeichnis: () => VERZEICHNIS, mitarbeiter_status: () => [], offene_punkte: () => [] };

async function oeffnen(p) {
  if (await p.isVisible("#menue-knopf")) await p.click("#menue-knopf");
  await p.click('.navigation a[data-ziel="organigramm"]');
  await p.waitForSelector("#seite-organigramm:not([hidden]) .org-gruppe");
}
const inGruppe = (p, i, sel) => p.$$eval(".org-gruppe", (gs, [i, sel]) =>
  [...gs[i].querySelectorAll(sel)].map((e) => e.textContent.replace(/\s+/g, " ").trim()), [i, sel]);
const texte = (p, sel) => p.$$eval(sel, (es) => es.map((e) => e.textContent.replace(/\s+/g, " ").trim()));

(async () => {
  const server = await starteServer(APP);
  const browser = await chromium.launch();
  try {
    // ------------------------------------------------ Personalbüro: ganze Firma
    {
      const p = await neueSeite(browser, daten(), { rpc: RPC });
      await anmelden(p, "hr@demo.invalid");
      pruefe(!(await p.$eval('[data-ziel="organigramm"]', (e) => e.hidden)), "Menüpunkt Organigramm sichtbar");
      await oeffnen(p);
      pruefe((await p.getAttribute('[data-ziel="organigramm"]', "aria-current")) === "page", "Menüpunkt ist markiert");
      const gruppen = await texte(p, ".org-kopf h2");
      pruefe(gruppen.join("|") === "DemoFit Steiermark GmbH|DemoFit Wien GmbH|Büro", `Gruppen je GmbH, Büro am Ende (${gruppen})`);
      const region = await inGruppe(p, 0, ".org-region .name");
      pruefe(region.join() === "Katharina Leitner", `Regionalleitung Steiermark (${region})`);
      const studios = await inGruppe(p, 0, ".org-standort h3");
      pruefe(studios.join("|") === "Bruck an der Mur|Graz Süd|Kapfenberg|Leoben", `Studios alphabetisch (${studios})`);
      const ohne = await texte(p, ".org-ohne h3");
      pruefe(ohne.join() === "Kapfenberg", `Studio ohne Leitung hervorgehoben, Ausgetretene zählen nicht (${ohne})`);
      const leoben = await texte(p, ".org-standort:has(h3:text-is('Leoben')) .name");
      pruefe(leoben.join() === "Lena Gruber", `nur Leitungen, keine Servicekräfte (${leoben})`);
      const bruck = await p.textContent(".org-standort:has(h3:text-is('Bruck an der Mur'))");
      pruefe(/Letzter Tag/.test(bruck) && /Beginnt am/.test(bruck), "Wechsel in Bruck: wer geht und wer kommt");
      const wechsel = await texte(p, ".org-wechsel .name");
      pruefe(wechsel.join() === "Jonas Huber,Sophie Pichler,Ivana Horvat,Markus Steiner", `Kasten „Was sich gerade ändert“ (${wechsel})`);
      pruefe((await p.textContent("#organigramm-anzahl")).includes("1 ohne Studioleitung"), "Überblick nennt Studios ohne Leitung");
      pruefe(await p.$('.org-standort a[href^="tel:"]') !== null, "Telefon als Link");
      pruefe((await inGruppe(p, 2, ".name")).join() === "Clara Eder", "Büro zeigt nur die Büroleitung");

      if (process.env.BILDER) {
        fs.mkdirSync(OUT, { recursive: true });
        for (const farbe of ["light", "dark"]) {
          const b = await neueSeite(browser, daten(), { rpc: RPC, groesse: { width: 1440, height: 900 }, skala: 2 });
          await b.emulateMedia({ colorScheme: farbe });
          await anmelden(b, "hr@demo.invalid");
          await oeffnen(b);
          await b.screenshot({ path: `${OUT}/organigramm-buero-${farbe === "light" ? "hell" : "dunkel"}.png`, fullPage: true });
          await b.close();
          const h = await neueSeite(browser, daten(), { rpc: RPC, groesse: { width: 390, height: 844 }, skala: 3, handy: true });
          await h.emulateMedia({ colorScheme: farbe });
          await anmelden(h, "hr@demo.invalid");
          await oeffnen(h);
          await h.screenshot({ path: `${OUT}/organigramm-handy-${farbe === "light" ? "hell" : "dunkel"}.png`, fullPage: true });
          await h.click("#menue-knopf");
          await h.screenshot({ path: `${OUT}/organigramm-handy-menue-${farbe === "light" ? "hell" : "dunkel"}.png` });
          await h.close();
        }
      }

      // Suche
      await p.fill("#organigramm-suche", "wien");
      pruefe((await texte(p, ".org-kopf h2")).join() === "DemoFit Wien GmbH", "Suche nach Region zeigt die ganze GmbH");
      pruefe(await p.$(".org-wechsel") === null, "beim Suchen kein Wechsel-Kasten");
      await p.fill("#organigramm-suche", "moser");
      pruefe((await texte(p, ".org-standort h3")).join() === "Graz Süd", "Suche nach Name zeigt das Studio");
      await p.fill("#organigramm-suche", "gibtsnicht");
      pruefe((await p.textContent("#organigramm-inhalt")).includes("Keine Treffer"), "keine Treffer");
      await p.fill("#organigramm-suche", "");
      await p.click(".org-standort:has(h3:text-is('Graz Süd')) .name");
      await p.waitForFunction(() => location.hash.startsWith("#akte/"));
      pruefe(true, "Name öffnet die Akte");
      pruefe(p.jsFehler.length === 0, `keine JS-Fehler (${p.jsFehler.join("; ")})`);
      await p.close();
    }

    // ------------------------------------------------ Studioleitung: nur eigene Studios
    {
      const p = await neueSeite(browser, daten(), { rpc: { ...RPC, mitarbeiter_verzeichnis: () => VERZEICHNIS.filter((x) => x.standort_id === "s1") } });
      await anmelden(p, "sl@demo.invalid");
      pruefe(!(await p.$eval('[data-ziel="organigramm"]', (e) => e.hidden)), "Studioleitung sieht das Organigramm");
      await oeffnen(p);
      pruefe((await p.textContent("#organigramm-einleitung")).includes("für die du zuständig bist"), "Einleitung für zugeordnete Studios");
      pruefe(p.jsFehler.length === 0, `keine JS-Fehler (${p.jsFehler.join("; ")})`);
      await p.close();
    }

    // ------------------------------------------------ Rolle mit Reichweite „eigene“: kein Organigramm
    {
      const d = daten();
      d.rollen_recht.find((r) => r.rolle === "verwaltung").reichweite = "eigene";
      const p = await neueSeite(browser, d, { rpc: RPC });
      await anmelden(p, "verw@demo.invalid");
      pruefe(await p.$eval('[data-ziel="organigramm"]', (e) => e.hidden), "ohne Reichweite kein Menüpunkt");
      await p.goto(`${p.url().split("#")[0]}#organigramm`);
      await p.waitForSelector("#seite-mitarbeiter:not([hidden])");
      pruefe(await p.$eval("#seite-organigramm", (e) => e.hidden), "direkter Aufruf führt zur Mitarbeiterliste");
      await p.close();
    }
  } finally {
    await browser.close();
    server.close();
    ende("Organigramm: alle Prüfungen bestanden.");
  }
})();
