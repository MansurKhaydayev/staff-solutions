// Abmelden, Personenwechsel im selben Tab und schnelles Wechseln zwischen Akten: Nichts von einer Person darf bei der
// nächsten stehen bleiben oder in eine andere Akte geraten. Simulierte Antworten, nur erfundene Demo-Daten.
// Aufruf: NODE_PATH=$(npm root -g) node tests/ui/personenwechsel.test.js app /tmp/ui
const { chromium, demoDaten, starteServer, neueSeite, anmelden, pruefer, plus, ADRESSE } = require("./mock.js");

const [APP = "app"] = process.argv.slice(2);
const { pruefe, ende } = pruefer();
const warte = (ms) => new Promise((r) => setTimeout(r, ms));
const inhalt = async (p, sel) => (await p.textContent(sel)).replace(/\s+/g, " ").trim();
const sauber = (p, was) => pruefe(p.jsFehler.length === 0, `${was}: keine JS-Fehler (${p.jsFehler.join("; ")})`);
const zu = (p, hash) => p.evaluate((h) => { location.hash = h; }, hash);

const PERSONEN = { d1: ["Anna", "Berger", "Annagasse 1", "1111111111"], d2: ["Bernd", "Zweig", "Berndweg 2", "2222222222"] };
const ma = (dv) => dv.replace("d", "m");

function daten() {
  const d = demoDaten();
  d.dienstverhaeltnis = [];
  d.mitarbeiter_sensibel = Object.keys(PERSONEN).map((dv) => ({ mitarbeiter_id: ma(dv), sv_nummer: PERSONEN[dv][3], iban: "AT611904300234573201" }));
  d.stammdaten_aenderung = []; d.dokument = []; d.unterlagen_uebergabe = [];
  d.vertragsstand = Object.keys(PERSONEN).flatMap((dv) => [[-40, 20], [10, 25]].map(([tag, std]) => ({ id: `v${dv}${tag}`, dienstverhaeltnis_id: dv,
    gueltig_ab: plus(tag), beschaeftigungsart: "teilzeit", wochenstunden: std, arbeitstage_woche: 5, storniert_am: null })));
  d.entgelt = [];
  return d;
}
const zeile = (dv) => ({ dienstverhaeltnis_id: dv, mitarbeiter_id: ma(dv), vorname: PERSONEN[dv][0], nachname: PERSONEN[dv][1], funktion_id: "f2",
  standort_id: "s1", eintritt: plus(-40), austritt: null, erfasst_am: `${plus(-41)}T10:00:00Z`, beschaeftigungsart: "teilzeit", wochenstunden: 20, befristet_bis: null });
function kopf(d, dv, rolle) {
  const r = d.rollen_recht.find((x) => x.rolle === rolle);
  const [vorname, nachname, strasse] = PERSONEN[dv];
  const zentrale = r.gruppe === "zentrale";
  return { dienstverhaeltnis_id: dv, mitarbeiter_id: ma(dv), vorname, nachname, funktion: "Servicekraft", eintritt: plus(-40), status: "aktiv",
    rechte: { personendaten: r.sieht_personendaten, entgelt: r.sieht_entgelt, lohnverrechnung: r.sieht_lohnverrechnung, dokumente: r.sieht_dokumente, zentrale },
    ...(r.sieht_personendaten ? { strasse, stand: { beschaeftigungsart: "teilzeit", wochenstunden: 20, arbeitstage_woche: 5 } } : {}),
    ...(r.sieht_entgelt ? { entgelt: { netto: 1000, brutto: 1300 } } : {}),
    ...(r.sieht_dokumente ? { onboarding: { gesamt: 1, erledigt: d.onboarding === "erledigt" ? 1 : 0, klaerung: [] } } : {}) };
}
const rpc = (d, extra = {}) => ({
  mitarbeiter_verzeichnis: () => Object.keys(PERSONEN).map(zeile), mitarbeiter_status: () => [], offene_punkte: () => [], uebermittlung_offen: () => [],
  arbeitgeber_offen_liste: () => [], austritt_verlauf: () => [], akte_kopf: (b, p) => kopf(d, b.p_dienstverhaeltnis_id, p.rolle),
  onboarding_stand: () => [{ unterlage_id: "b1", bezeichnung: "Hausordnung", pflicht: true, status: d.onboarding || "fehlt" }], ...extra });
// Jede Adresse ist eine eigene Person mit eigener Kennung (wie bei Supabase)
const ROLLE = { "hr@demo.invalid": "hr", "verw@demo.invalid": "verwaltung", "sl@demo.invalid": "standortleitung" };
const token = (b, p) => { p.rolle = ROLLE[b.email]; return { body: { access_token: `t-${b.email}`, user: { id: `u-${b.email}`, email: b.email } } }; };

async function neu(browser, extra = {}, auth = {}) {
  const d = daten();
  const p = await neueSeite(browser, d, { rpc: rpc(d, extra), auth: { token, ...auth } });
  p.daten = d;
  return p;
}
// Anmelden, ohne die Seite selbst neu zu laden (so wie die nächste Person am selben iPad)
async function weiterAls(p, email) {
  await p.waitForSelector("#ansicht-anmeldung:not([hidden])");
  await p.fill("#anmelde-email", email);
  await p.fill("#anmelde-passwort", "x");
  await p.click("#anmelde-formular button[type=submit]");
  await p.waitForSelector("#ansicht-programm:not([hidden])");
  await p.waitForSelector("#start-inhalt h2, #seite-erfassen:not([hidden])");
}
async function halbAusfuellen(p) {
  await zu(p, "#erfassen");
  await p.selectOption("#dienstzettel [name=funktion]", "f2");
  await p.selectOption("#dienstzettel [name=standort]", "s1");
  await p.fill("#dienstzettel [name=vorname]", "Geheim");
  await p.fill("#dienstzettel [name=iban]", "AT611904300234573201");
  await p.fill("#dienstzettel [name=sv_nummer]", "1238010190");
}
const formular = (p) => p.$$eval("#dienstzettel [name=funktion], #dienstzettel [name=standort], #dienstzettel [name=vorname], #dienstzettel [name=iban], #dienstzettel [name=sv_nummer]",
  (e) => e.map((x) => x.value).join("|"));

async function teilAbmelden(browser) {
  console.log("\n# Abmelden und nächste Person");
  const p = await neu(browser);
  await anmelden(p, "hr@demo.invalid");
  await p.fill("#schnellsuche", "berg");
  await zu(p, "#mitarbeiter");
  await p.waitForSelector("#liste tr");
  await p.fill("#filter [name=suche]", "Berger");
  await zu(p, "#akte/d1/uebersicht");
  await p.waitForSelector("#akte-inhalt >> text=Annagasse 1");
  await halbAusfuellen(p);
  await p.click("#abmelden");
  await p.waitForSelector("#ansicht-anmeldung:not([hidden])");
  const html = await p.content();
  pruefe(!/Annagasse|Berger|1\.300,00/.test(html), "nach dem Abmelden steht nichts mehr von der Akte in der Seite");
  pruefe((await formular(p)) === "||||", "Dienstzettel ist leer");
  pruefe(p.url() === ADRESSE && await p.evaluate(() => sessionStorage.length === 0), `Anmeldeseite ohne #… in der Adresse, keine Sitzung (${p.url()})`);
  await weiterAls(p, "verw@demo.invalid");
  pruefe((await p.inputValue("#filter [name=suche]")) === "" && (await p.inputValue("#schnellsuche")) === "", "Listenfilter und Suche sind leer");
  await zu(p, "#akte/d1/uebersicht");
  await p.waitForSelector("#akte-kopf h1");
  await warte(200);
  const akte = await inhalt(p, "#seite-akte");
  pruefe(akte.includes("Berger Anna") && !/1\.300,00|Annagasse|Lohnverrechnung/.test(akte), "Verwaltung sieht nur, was ihre Rolle darf");
  sauber(p, "Abmelden");
  await p.close();
}

async function teilLangsam(browser) {
  console.log("\n# Langsames Netz");
  let frei;
  const p = await neu(browser, {}, { logout: () => new Promise((r) => { frei = r; }) });
  await anmelden(p, "hr@demo.invalid");
  await p.click("#abmelden");
  pruefe(await p.isHidden("#ansicht-programm") && (await inhalt(p, "#warteansicht")) === "Du wirst abgemeldet …", "Abmelden: Programm ist sofort weg, Zeile sagt warum");
  await p.waitForSelector("#ansicht-anmeldung:not([hidden])", { timeout: 9000 });
  pruefe(await p.evaluate(() => sessionStorage.length === 0), "antwortet der Server nicht, geht es nach kurzer Zeit trotzdem weiter");
  frei({ body: {} });
  await p.close();

  const q = await neu(browser);
  await anmelden(q, "hr@demo.invalid");
  await q.route("**/rest/v1/**", async (r) => { await warte(700); await r.fallback(); });
  await q.reload();
  pruefe((await inhalt(q, "#warteansicht")) === "Wird geladen …", "Neu laden: „Wird geladen …“ statt leerer Seite");
  await q.waitForSelector("#ansicht-programm:not([hidden])");
  pruefe((await q.$("#warteansicht")) === null, "danach ist der Hinweis weg");
  sauber(q, "langsam");
  await q.close();

  // Ganz ohne Verbindung: Anmeldeseite statt Fehlerseite des Browsers; aufgeräumt wird bei der nächsten Anmeldung
  const o = await neu(browser);
  await anmelden(o, "hr@demo.invalid");
  await zu(o, "#akte/d1/uebersicht");
  await o.waitForSelector("#akte-inhalt >> text=Annagasse 1");
  const ohneNetz = (r) => r.abort();
  await o.route("**/auth/v1/logout", ohneNetz);
  await o.click("#abmelden");
  await o.waitForSelector("#ansicht-anmeldung:not([hidden])");
  await o.unroute("**/auth/v1/logout", ohneNetz);
  await weiterAls(o, "hr@demo.invalid");
  pruefe(!(await o.content()).includes("Annagasse"), "ohne Netz abgemeldet: nach der nächsten Anmeldung ist alles leer");
  sauber(o, "ohne Netz");
  await o.close();
}

// Sitzung weg, ohne dass jemand „Abmelden“ gedrückt hat (hier: Passwort über einen Link neu gesetzt)
async function teilAbgelaufen(browser) {
  console.log("\n# Sitzung abgelaufen");
  for (const [email, gleich] of [["hr@demo.invalid", true], ["sl@demo.invalid", false]]) {
    const p = await neu(browser, {}, { verify: () => ({ body: { access_token: "reset", user: { id: "u-hr@demo.invalid", email: "hr@demo.invalid" } } }), user: () => ({ body: {} }) });
    await anmelden(p, "hr@demo.invalid");
    await zu(p, "#akte/d1/uebersicht");
    await p.waitForSelector("#akte-inhalt >> text=Annagasse 1");
    await halbAusfuellen(p);
    // Eine Antwort der vorigen Person kommt erst nach dem Wechsel
    await p.route("**/rpc/akte_kopf", async (r) => { await warte(2000); await r.fulfill({ contentType: "application/json", body: JSON.stringify(kopf(p.daten, "d2", "hr")) }).catch(() => {}); });
    await zu(p, "#akte/d2/uebersicht");
    await p.waitForSelector("#seite-akte:not([hidden])");
    await zu(p, "#passwort=pkce_0123456789abcdef");
    await p.fill("#neu-passwort", "Blaue-Lampe-47");
    await p.click("#neu-formular button[type=submit]");
    await p.waitForSelector("#anmelde-info:not([hidden])");
    await weiterAls(p, email);
    await warte(2000);
    if (gleich) pruefe((await formular(p)) === "f2|s1|Geheim|1238010190|AT611904300234573201", `dieselbe Person: Eingaben bleiben (${await formular(p)})`);
    else {
      const [, , ...rest] = (await formular(p)).split("|");   // der einzige Arbeitsort der Studioleitung ist schon gewählt
      pruefe(rest.join("") === "", `andere Person: Dienstzettel ist leer (${await formular(p)})`);
      pruefe(!/Annagasse|Berndweg|1\.300,00/.test(await p.content()), "andere Person: auch späte Antworten der vorigen erscheinen nicht");
    }
    sauber(p, gleich ? "dieselbe Person" : "andere Person");
    await p.close();
  }
}

async function teilAkten(browser) {
  console.log("\n# Schnell zwischen Akten und Reitern wechseln");
  const p = await neu(browser, { akte_kopf: async (b, s) => { await warte(b.p_dienstverhaeltnis_id === "d1" ? 600 : 50); return kopf(p.daten, b.p_dienstverhaeltnis_id, s.rolle); } });
  await anmelden(p, "hr@demo.invalid");
  await zu(p, "#akte/d1/uebersicht");
  await warte(60);
  await zu(p, "#akte/d2/uebersicht");
  await warte(1000);
  let akte = await inhalt(p, "#seite-akte");
  pruefe(akte.includes("Zweig Bernd") && akte.includes("Berndweg 2") && !/Berger|Annagasse/.test(akte), "langsame erste Akte überschreibt die zweite nicht");

  // Reiter „Lohnverrechnung“: Daten der ersten Person kommen nach denen der zweiten
  const langsam = async (r) => { await warte(r.request().url().includes("m1") ? 900 : 50); await r.fallback(); };
  await p.route("**/rest/v1/mitarbeiter_sensibel**", langsam);
  await zu(p, "#akte/d1/lohn");
  await p.waitForSelector("#akte-kopf >> text=Berger Anna");
  await zu(p, "#akte/d2/lohn");
  await warte(1300);
  akte = await inhalt(p, "#seite-akte");
  pruefe(akte.includes("2222 222222") && !akte.includes("1111 111111"), "Lohnverrechnung zeigt die Nummer der geöffneten Person");
  await p.click("#lohn-aendern");
  pruefe((await p.inputValue("#aenderung-form [name=sv_nummer]")) === "2222 222222", "„Änderung eintragen“ gehört zur geöffneten Person");

  // Reiter wechseln, während der vorige noch lädt
  await zu(p, "#akte/d1/lohn");
  await p.waitForSelector("#akte-kopf >> text=Berger Anna");
  await p.click("#akte-reiter >> text=Dokumente");
  await warte(1200);
  pruefe((await inhalt(p, "#akte-reiter [aria-current]")) === "Dokumente" && (await inhalt(p, "#akte-inhalt")).includes("Onboarding-Unterlagen"), "schneller Reiterwechsel: Inhalt passt zum Reiter");
  await p.route("**/rpc/onboarding_stand", async (r) => { await warte(400); await r.fallback(); });
  await p.click("#akte-reiter >> text=Übersicht");
  await p.waitForSelector("#onboarding-liste", { state: "attached" });
  await p.click("#akte-reiter >> text=Stunden");
  await warte(700);
  sauber(p, "Übersicht vorzeitig verlassen");
  await p.close();

  // Speichern läuft noch, da ist schon eine andere Akte offen: die bleibt stehen
  let gespeichert = 0;
  const q = await neu(browser, { stand_stornieren: async () => { gespeichert += 1; await warte(500); return null; } });
  await anmelden(q, "hr@demo.invalid");
  await zu(q, "#akte/d1/verlauf");
  await q.click("[data-storno]");
  await q.fill("#storno-form [name=grund]", "Tippfehler");
  await q.dblclick("#storno-form button[type=submit]");
  await zu(q, "#akte/d2/verlauf");
  await warte(900);
  pruefe(gespeichert === 1, `Doppelklick auf „Stornieren“ sendet einmal (${gespeichert})`);
  pruefe((await inhalt(q, "#akte-kopf h1")) === "Zweig Bernd" && q.url().endsWith("#akte/d2/verlauf"), "nach dem Speichern springt die Seite nicht zur vorigen Akte zurück");
  // Und umgekehrt: In der Mappe unterschrieben, danach ist die Akte auf dem neuesten Stand
  await zu(q, "#akte/d1/uebersicht");
  await q.waitForSelector("#akte-hinweise >> text=Onboarding unvollständig");
  await zu(q, "#mappe/d1");
  q.daten.onboarding = "erledigt";
  await zu(q, "#akte/d1/uebersicht");
  await q.waitForSelector("#akte-inhalt h2");
  await warte(150);
  pruefe(!(await inhalt(q, "#akte-hinweise")).includes("Onboarding") && (await inhalt(q, "#akte-inhalt")).includes("1 von 1 erledigt"), "nach der Mappe zeigt die Akte den neuen Stand");
  sauber(q, "Speichern und wechseln");
  await q.close();
}

(async () => {
  const server = await starteServer(APP);
  // Anfragen, die beim Schließen einer Seite noch laufen, dürfen nie beim echten Server ankommen
  const browser = await chromium.launch({ args: ["--proxy-server=http://localhost:9", "--proxy-bypass-list=localhost"] });
  try {
    for (const teil of [teilAbmelden, teilLangsam, teilAbgelaufen, teilAkten]) {
      await teil(browser).catch((e) => pruefe(false, `${teil.name} abgebrochen: ${e.message.split("\n").slice(0, 4).join(" ")}`));
    }
  } finally {
    await browser.close();
    server.close();
  }
  ende("Personenwechsel: alles in Ordnung");
})();
