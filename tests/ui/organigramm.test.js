// Browser-Test: Seite „Organigramm“ je Rolle (Büro, Studioleitung, Mitarbeiter), Einstellung der Ebene je Funktion
// und der Ersatz ohne Migration 047.
// Aufruf: NODE_PATH=$(npm root -g) node tests/ui/organigramm.test.js app /tmp/ui
// Mit BILDER=1 entstehen zusätzlich Bildschirmfotos (Büro und Handy, hell und dunkel) im Ausgabeordner.
const fs = require("fs");
const { chromium, demoDaten, starteServer, neueSeite, anmelden, pruefer, plus } = require("./mock.js");

const [APP = "app", OUT = "/tmp/ui"] = process.argv.slice(2);
const { pruefe, ende } = pruefer();

function daten({ mitSpalte = true } = {}) {
  const d = demoDaten();
  d.dienstverhaeltnis = []; d.mitarbeiter = [];
  d.standort.push(
    { id: "s5", name: "Graz Süd", art: "standort", vertragsbezeichnung: "DemoFit Graz Süd", gesellschaft_id: "g2", tarifzone_id: "zs" },
    { id: "s6", name: "Kapfenberg", art: "standort", vertragsbezeichnung: "DemoFit Kapfenberg", gesellschaft_id: "g2", tarifzone_id: "zs" },
    { id: "s7", name: "Wien Donaustadt", art: "standort", vertragsbezeichnung: "DemoFit Wien Donaustadt", gesellschaft_id: "g3", tarifzone_id: "zw" },
  );
  d.funktion.push(
    { id: "f5", name: "Regionalleitung", bereich: "standort", anlegen_durch: [], leiterzulage_moeglich: true },
    { id: "f6", name: "Personalleitung", bereich: "zentrale", anlegen_durch: [], leiterzulage_moeglich: false },
    { id: "f7", name: "Geschäftsführer", bereich: "zentrale", anlegen_durch: [], leiterzulage_moeglich: false },
    { id: "f8", name: "Leitung Buchhaltung", bereich: "zentrale", anlegen_durch: [], leiterzulage_moeglich: false },
  );
  if (mitSpalte) {
    const ebene = { f3: "standort", f5: "region", f6: "abteilung", f7: "geschaeftsfuehrung", f8: "abteilung" };
    for (const f of d.funktion) f.organigramm = ebene[f.id] || null;
  }
  return d;
}

// Erfundene Personen (wie public.organigramm bzw. mitarbeiter_verzeichnis)
let n = 0;
const z = (vorname, nachname, funktion_id, standort_id, eintritt, mehr = {}) => ({
  dienstverhaeltnis_id: `dv${++n}`, mitarbeiter_id: `m${n}`, vorname, nachname, funktion_id, standort_id,
  eintritt, austritt: null, erfasst_am: `${eintritt}T09:00:00Z`, telefon: "+43 660 0000000",
  email: `${vorname.toLowerCase()}.${nachname.toLowerCase()}@demo.invalid`, beschaeftigungsart: "vollzeit", wochenstunden: 40,
  befristet_bis: null, angemeldet: true, ...mehr,
});
const EBENE = { f3: "standort", f5: "region", f6: "abteilung", f7: "geschaeftsfuehrung", f8: "abteilung" };
const LEUTE = [
  z("Martina", "Hofer", "f7", "s4", plus(-2000)),
  z("Clara", "Eder", "f6", "s4", plus(-1000)),
  z("Tobias", "Lang", "f8", "s4", plus(-600)),
  z("Katharina", "Leitner", "f5", "s1", plus(-700), { betreut: ["s1", "s2", "s5", "s6"] }),
  z("Markus", "Steiner", "f5", "s3", plus(-12), { betreut: ["s3", "s7"] }),
  z("Lena", "Gruber", "f3", "s1", plus(-500)),
  z("Jonas", "Huber", "f3", "s2", plus(-300), { austritt: plus(10) }),
  z("Sophie", "Pichler", "f3", "s2", plus(14)),
  z("David", "Moser", "f3", "s5", plus(-900)),
  z("Ivana", "Horvat", "f3", "s3", plus(-8)),
  z("Felix", "Brunner", "f3", "s7", plus(-420)),
  z("Paul", "Wagner", "f2", "s1", plus(-200)),
  z("Nina", "Fuchs", "f4", "s4", plus(-300)),
  z("Alt", "Weg", "f3", "s6", plus(-900), { austritt: plus(-20) }),
];
const LEITUNGEN = LEUTE.filter((x) => EBENE[x.funktion_id] && (!x.austritt || x.austritt >= plus(0)))
  .map((x) => ({ ...x, ebene: EBENE[x.funktion_id], akte: true }));

// So filtert die Datenbank (Migration 047), vereinfacht für die Demo-Rollen
function organigrammRpc(_, page) {
  if (page.rolle === "standortleitung") {           // zuständig für Leoben (s1)
    return LEITUNGEN.filter((x) => ["geschaeftsfuehrung", "abteilung"].includes(x.ebene)
      || (x.ebene === "standort" && x.standort_id === "s1") || (x.ebene === "region" && x.betreut.includes("s1")))
      .map((x) => ({ ...x, akte: x.standort_id === "s1" }));
  }
  if (page.rolle === "mitarbeiter") {               // arbeitet in Leoben, ohne Datenstufe Kontakt
    return LEITUNGEN.filter((x) => (x.ebene === "standort" && x.standort_id === "s1") || (x.ebene === "region" && x.betreut.includes("s1")))
      .map((x) => ({ ...x, telefon: null, email: null, akte: false }));
  }
  return LEITUNGEN;
}
const RPC = { organigramm: organigrammRpc, mitarbeiter_verzeichnis: () => LEUTE, mitarbeiter_status: () => [], offene_punkte: () => [] };

async function oeffnen(p) {
  if (await p.isVisible("#menue-knopf")) await p.click("#menue-knopf");
  await p.click('.navigation a[data-ziel="organigramm"]');
  await p.waitForSelector("#seite-organigramm:not([hidden]) :is(.org-gruppe, .org-meine, .leer-zustand:not(:empty))");
  await p.waitForFunction(() => !document.querySelector("#organigramm-inhalt").textContent.includes("Wird geladen"));
}
const inGruppe = (p, i, sel) => p.$$eval(".org-gruppe", (gs, [i, sel]) =>
  [...gs[i].querySelectorAll(sel)].map((e) => e.textContent.replace(/\s+/g, " ").trim()), [i, sel]);
const texte = (p, sel) => p.$$eval(sel, (es) => es.map((e) => e.textContent.replace(/\s+/g, " ").trim()));

async function bilder(browser, email, name, nachher) {
  fs.mkdirSync(OUT, { recursive: true });
  for (const farbe of ["light", "dark"]) {
    const f = farbe === "light" ? "hell" : "dunkel";
    for (const [geraet, opt] of [["buero", { groesse: { width: 1440, height: 900 }, skala: 2 }],
      ["handy", { groesse: { width: 390, height: 844 }, skala: 3, handy: true }]]) {
      const b = await neueSeite(browser, daten(), { rpc: RPC, ...opt });
      await b.emulateMedia({ colorScheme: farbe });
      await anmelden(b, email);
      await oeffnen(b);
      if (nachher) await nachher(b);
      await b.screenshot({ path: `${OUT}/organigramm-${name}-${geraet}-${f}.png`, fullPage: true });
      await b.close();
    }
  }
}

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
      pruefe(p.anfragen.some((a) => a.pfad === "/rest/v1/rpc/organigramm"), "lädt über die Datenbankfunktion organigramm");
      const gruppen = await texte(p, ".org-kopf h2");
      pruefe(gruppen.join("|") === "Geschäftsführung|DemoFit Steiermark GmbH|DemoFit Wien GmbH", `Geschäftsführung oben, dann Regionen (${gruppen})`);
      pruefe((await inGruppe(p, 0, ".org-kopf .name")).join() === "Martina Hofer", "Geschäftsführerin im Kopf");
      const abt = await inGruppe(p, 0, ".org-abteilung h3");
      pruefe(abt.join("|") === "Leitung Buchhaltung|Personalleitung", `Abteilungen im Büro (${abt})`);
      pruefe((await inGruppe(p, 1, ".org-region .name")).join() === "Katharina Leitner", "Regionalleitung Steiermark");
      pruefe((await inGruppe(p, 2, ".org-region .name")).join() === "Markus Steiner", "Regionalleitung Wien");
      const studios = await inGruppe(p, 1, ".org-standort h3");
      pruefe(studios.join("|") === "Bruck an der Mur|Graz Süd|Kapfenberg|Leoben", `Studios alphabetisch (${studios})`);
      pruefe((await texte(p, ".org-ohne h3")).join() === "Kapfenberg", "Studio ohne Leitung hervorgehoben");
      const bruck = await p.textContent(".org-standort:has(h3:text-is('Bruck an der Mur'))");
      pruefe(/Letzter Tag/.test(bruck) && /Beginnt am/.test(bruck), "Wechsel in Bruck: wer geht und wer kommt");
      const wechsel = await texte(p, ".org-wechsel .name");
      pruefe(wechsel.join() === "Jonas Huber,Sophie Pichler,Ivana Horvat,Markus Steiner", `Kasten „Was sich gerade ändert“ (${wechsel})`);
      pruefe((await p.textContent("#organigramm-anzahl")).includes("1 ohne Studioleitung"), "Überblick nennt Studios ohne Leitung");
      pruefe(await p.$('.org-standort a[href^="tel:"]') !== null, "Telefon als Link");

      await p.fill("#organigramm-suche", "wien");
      pruefe((await texte(p, ".org-kopf h2")).join() === "DemoFit Wien GmbH", "Suche nach Region zeigt die ganze GmbH");
      await p.fill("#organigramm-suche", "personal");
      pruefe((await texte(p, ".org-abteilung h3")).join() === "Personalleitung", "Suche findet Abteilung");
      await p.fill("#organigramm-suche", "gibtsnicht");
      pruefe((await p.textContent("#organigramm-inhalt")).includes("Keine Treffer"), "keine Treffer");
      await p.fill("#organigramm-suche", "");
      await p.click(".org-standort:has(h3:text-is('Graz Süd')) .name");
      await p.waitForFunction(() => location.hash.startsWith("#akte/"));
      pruefe(true, "Name öffnet die Akte");
      pruefe(p.jsFehler.length === 0, `keine JS-Fehler (${p.jsFehler.join("; ")})`);
      await p.close();
    }

    // ------------------------------------------------ Studioleitung: eigenes Studio, Region, Büro
    {
      const p = await neueSeite(browser, daten(), { rpc: RPC });
      await anmelden(p, "sl@demo.invalid");
      await oeffnen(p);
      pruefe((await texte(p, ".org-kopf h2")).join("|") === "Geschäftsführung|DemoFit Steiermark GmbH", "Studioleitung: Büro und eigene Region");
      pruefe((await texte(p, ".org-standorte:not(.org-buero *) > .org-standort:not(.org-abteilung) h3")).join() === "Leoben", "nur das eigene Studio");
      pruefe(await p.$(".org-buero .org-kopf a.name") === null && (await texte(p, ".org-buero .org-kopf span.name")).includes("Martina Hofer"),
        "fremde Akte (Geschäftsführung) ist kein Link");
      pruefe(p.jsFehler.length === 0, `keine JS-Fehler (${p.jsFehler.join("; ")})`);
      await p.close();
    }

    // ------------------------------------------------ Mitarbeiter: nur die eigenen Vorgesetzten
    {
      const p = await neueSeite(browser, daten(), { rpc: RPC });
      await anmelden(p, "ma@demo.invalid");
      pruefe(!(await p.$eval('[data-ziel="organigramm"]', (e) => e.hidden)), "Mitarbeiter sieht den Menüpunkt");
      await oeffnen(p);
      const karten = await texte(p, ".org-meine > li");
      pruefe(karten.length === 2 && karten[0].startsWith("Deine Studioleitung Leoben Lena Gruber") && karten[1].startsWith("Deine Regionalleitung Katharina Leitner"),
        `Studioleitung und Regionalleitung (${karten.join(" / ")})`);
      pruefe(await p.isHidden("#organigramm-filter"), "keine Suche");
      pruefe(await p.$("#organigramm-inhalt a") === null, "keine Links zu Akten, kein Kontakt");
      pruefe(p.jsFehler.length === 0, `keine JS-Fehler (${p.jsFehler.join("; ")})`);
      await p.close();
    }

    // ------------------------------------------------ Einstellungen: Ebene je Funktion
    {
      const p = await neueSeite(browser, daten(), { rpc: RPC });
      await anmelden(p, "admin@demo.invalid");
      await p.goto(`${p.url().split("#")[0]}#einstellungen`);
      await p.waitForSelector('#funktionen select[data-feld="organigramm"]');
      pruefe((await p.$eval('#funktionen select[data-id="f5"][data-feld="organigramm"]', (s) => s.value)) === "region", "Regionalleitung: Ebene vorbelegt");
      const optionen = await p.$$eval('#funktionen select[data-id="f1"] option', (os) => os.map((o) => o.textContent));
      pruefe(optionen.join("|") === "Nicht zeigen|Geschäftsführung|Leitung im Büro|Regionalleitung|Studioleitung", `Auswahl mit Firmenwörtern (${optionen})`);
      await p.selectOption('#funktionen select[data-id="f1"][data-feld="organigramm"]', "standort");
      await p.waitForFunction(() => document.querySelector("#einstellungen-status").textContent.includes("Gespeichert"));
      const patch = p.anfragen.find((a) => a.methode === "PATCH" && a.pfad === "/rest/v1/funktion");
      pruefe(patch && patch.body.organigramm === "standort" && patch.suche.includes("id=eq.f1"), "Auswahl wird gespeichert");
      await p.close();
    }

    // ------------------------------------------------ Ohne Migration 047: wie bisher aus der Mitarbeiterliste
    {
      const d = daten({ mitSpalte: false });
      const { organigramm, ...ohne } = RPC;
      const p = await neueSeite(browser, d, { rpc: ohne });
      await anmelden(p, "admin@demo.invalid");
      await oeffnen(p);
      pruefe((await texte(p, ".org-kopf h2")).join("|") === "Geschäftsführung|DemoFit Steiermark GmbH|DemoFit Wien GmbH", "Ersatz zeigt dieselbe Gliederung");
      await p.goto(`${p.url().split("#")[0]}#einstellungen`);
      await p.waitForSelector("#funktionen tr");
      pruefe(await p.$('#funktionen select[data-feld="organigramm"]') === null, "ohne Spalte keine Auswahl in den Einstellungen");
      pruefe(p.jsFehler.length === 0, `keine JS-Fehler (${p.jsFehler.join("; ")})`);
      await p.close();
    }

    if (process.env.BILDER) {
      await bilder(browser, "hr@demo.invalid", "buero");
      await bilder(browser, "ma@demo.invalid", "mitarbeiter");
    }
  } finally {
    await browser.close();
    server.close();
    ende("Organigramm: alle Prüfungen bestanden.");
  }
})();
