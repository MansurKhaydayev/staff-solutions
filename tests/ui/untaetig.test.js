// Browser-Test: Wer arbeitet, bleibt angemeldet; nach einer Stunde ohne Eingabe wird abgemeldet. Supabase ist simuliert.
//   NODE_PATH=$(npm root -g) node tests/ui/untaetig.test.js app /tmp/ui
const { chromium, demoDaten, starteServer, neueSeite, anmelden, pruefer, ADRESSE } = require("./mock.js");
const fs = require("fs");
const OUT = process.argv[3] || "/tmp/ui";
const { pruefe, ende } = pruefer();
const TOKEN = (b, _p, url) => ({ body: { access_token: url.search.includes("refresh") ? "neu" : "alt", refresh_token: "r", expires_in: 3600, user: { id: "u1", email: b.email || "hr@demo.invalid" } } });
const MINUTE = 60 * 1000;

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const server = await starteServer(process.argv[2] || "app");
  const browser = await chromium.launch();
  try {
    const neu = async () => {
      const p = await neueSeite(browser, demoDaten(), { auth: { token: TOKEN } });
      await p.clock.install();
      await anmelden(p, "hr@demo.invalid");
      return p;
    };
    const drin = (p) => p.isVisible("#ansicht-programm");
    const p = await neu();
    for (let i = 0; i < 3; i++) { await p.clock.fastForward(50 * MINUTE); await p.keyboard.press("Shift"); }
    await p.evaluate(() => { location.hash = "#mitarbeiter"; });
    await p.waitForFunction(() => location.hash === "#mitarbeiter");
    for (let i = 0; i < 40 && !p.anfragen.some((a) => a.kopf.authorization === "Bearer neu"); i++) await new Promise((r) => setTimeout(r, 50));
    pruefe(await drin(p) && p.anfragen.some((a) => a.suche.includes("grant_type=refresh_token")) && p.anfragen.some((a) => a.kopf.authorization === "Bearer neu"),
      "zweieinhalb Stunden mit Eingaben: weiter angemeldet, Token erneuert");

    await p.clock.fastForward(56 * MINUTE);
    await p.waitForSelector("#pause-dialog[open]");
    await p.screenshot({ path: `${OUT}/untaetig-warnung.png` });
    await p.click("text=Angemeldet bleiben");
    pruefe(await p.isHidden("#pause-dialog") && await drin(p), "nach 55 Minuten Nachfrage, „Angemeldet bleiben“ schließt sie");

    // Bedienhilfen lösen oft nur „click“ aus, die Zurück-Geste nur „cancel“
    for (const [wie, tun] of [["Klick ohne Berührung", (d) => d.querySelector("button").click()], ["Zurück-Geste", (d) => d.requestClose()]]) {
      await p.clock.fastForward(56 * MINUTE);
      await p.waitForSelector("#pause-dialog[open]");
      await p.$eval("#pause-dialog", tun);
      await p.clock.fastForward(10 * MINUTE);
      pruefe(await p.isHidden("#pause-dialog") && await drin(p), `${wie}: bleibt angemeldet`);
      await p.keyboard.press("Shift");
    }

    const eingabe = await p.evaluate(() => { const f = document.querySelector("#dienstzettel").elements; f.vorname.value = "Geheim"; return f.vorname.value; });
    const vorher = p.anfragen.length;
    const frisch = p.waitForEvent("load");
    await p.clock.fastForward(61 * MINUTE);
    await frisch;
    await p.waitForSelector("#anmelde-info:not([hidden])");
    pruefe(eingabe === "Geheim" && await p.evaluate(() => location.hash === "" && document.querySelector("#dienstzettel").elements.vorname.value === ""),
      "Formular der vorigen Person ist leer, Adresse auf Anfang");
    pruefe((await p.textContent("#anmelde-info")).includes("eine Stunde nicht aktiv") && await p.isHidden("#ansicht-programm"), "eine Stunde Pause: abgemeldet, Grund steht da");
    for (let i = 0; i < 40 && !p.anfragen.slice(vorher).some((a) => a.pfad.endsWith("/logout")); i++) await new Promise((r) => setTimeout(r, 50));
    pruefe(p.anfragen.slice(vorher).some((a) => a.pfad.endsWith("/logout") && a.suche === "?scope=local"), "beim Server nur dieses Gerät abgemeldet");
    pruefe(await p.evaluate(() => sessionStorage.length === 0 || !sessionStorage.getItem("staff-solutions-sitzung")), "keine Sitzung mehr im Browser");
    await p.screenshot({ path: `${OUT}/untaetig-abgemeldet.png` });
    await anmelden(p, "hr@demo.invalid");
    pruefe(await drin(p), "danach normal wieder anmelden");
    pruefe(p.jsFehler.length === 0, `keine JS-Fehler (${p.jsFehler.join("; ")})`);
    await p.close();

    // Seite nach langer Pause neu geladen
    const q = await neu();
    await q.evaluate(() => sessionStorage.setItem("staff-solutions-aktiv", String(Date.now() - 61 * 60 * 1000)));
    await q.goto("about:blank");
    await q.goto(ADRESSE);
    await q.waitForSelector("#anmelde-info:not([hidden])");
    pruefe((await q.textContent("#anmelde-info")).includes("eine Stunde nicht aktiv") && !(await drin(q)), "nach langer Pause neu geladen: abgemeldet");
    await q.close();

    // Sitzung endet anders (Erneuern abgelehnt): Nach der Pause verschwinden die Daten trotzdem
    const r = await neu();
    await r.evaluate(() => sessionStorage.removeItem("staff-solutions-sitzung"));
    await r.route("**/auth/v1/token*", (w) => w.fulfill({ status: 400, contentType: "application/json", body: '{"error_code":"refresh_token_not_found"}' }));
    await r.clock.fastForward(56 * MINUTE);
    await r.click("text=Angemeldet bleiben");
    await r.evaluate(async () => { const api = await import("./api.js"); await api.lesen("standort").catch(() => {}); });
    pruefe(await r.evaluate(async () => !(await import("./api.js")).angemeldet()) && await drin(r), "Sitzung am Server beendet, Programm noch offen");
    await r.clock.fastForward(61 * MINUTE);
    await r.waitForSelector("#anmelde-info:not([hidden])");
    pruefe(await r.isHidden("#ansicht-programm"), "nach der Pause sind die Daten trotzdem weg");
    await r.close();

    // Sitzung endet, dann meldet sich jemand anderes auf derselben Seite an
    const t = await neu();
    await t.evaluate(() => { document.querySelector("#dienstzettel").elements.vorname.value = "Geheim"; });
    await t.route("**/auth/v1/token*", async (w) => {
      if (!w.request().url().includes("password")) return w.fulfill({ status: 400, contentType: "application/json", body: "{}" });
      return w.fulfill({ contentType: "application/json", body: JSON.stringify({ access_token: "x", user: { id: "andere-person", email: "sl@demo.invalid" } }) });
    });
    const geladen = t.waitForEvent("load");
    await t.evaluate(async () => {
      const api = await import("./api.js");
      await api.anmelden("sl@demo.invalid", "x");
      document.querySelector("#ansicht-programm").hidden = true;
      document.querySelector("#ansicht-anmeldung").hidden = false;
    });
    await t.fill("#anmelde-email", "sl@demo.invalid");
    await t.fill("#anmelde-passwort", "x");
    await t.click("#anmelde-formular button[type=submit]");
    await geladen;
    pruefe(await t.evaluate(() => document.querySelector("#dienstzettel").elements.vorname.value === ""), "andere Person auf derselben Seite: Formular leer");
    await t.close();

    // Kopierter Tab: Wer sich in einem abmeldet, ist auch im anderen abgemeldet
    const gemeinsam = await browser.newContext();
    const tab = () => neueSeite(gemeinsam, demoDaten(), { auth: { token: TOKEN } });
    const a = await tab(), b = await tab();
    await anmelden(a, "hr@demo.invalid");
    await anmelden(b, "hr@demo.invalid");
    await b.evaluate(() => { document.querySelector("#dienstzettel").elements.vorname.value = "Geheim"; });
    const bLaedt = b.waitForEvent("load");
    await a.click("#abmelden");
    await bLaedt;
    pruefe(!(await drin(b)) && await b.evaluate(() => !sessionStorage.getItem("staff-solutions-sitzung") && document.querySelector("#dienstzettel").elements.vorname.value === ""),
      "in einem Tab abgemeldet: der zweite Tab derselben Person ist es auch, Formular leer");
    await gemeinsam.close();

    // Ohne Internet abmelden: keine Fehlerseite, neu laden sobald es wieder geht
    const o = await neu();
    await o.context().setOffline(true);
    await o.click("#abmelden");
    await o.clock.runFor(12 * 1000);
    pruefe(await o.isVisible("#anmelde-formular") && await o.isHidden("#ansicht-programm") && await o.evaluate(() => !document.querySelector(".anmelde-karte").inert),
      "ohne Internet: Anmeldung statt Fehlerseite");
    const wiederDa = o.waitForEvent("load");
    await o.context().setOffline(false);
    await o.clock.runFor(6 * 1000);
    await wiederDa;
    pruefe(await o.isVisible("#anmelde-formular"), "Internet wieder da: Seite frisch geladen");
    await o.close();

    // Link aus einer Mail öffnet sich während des Abmeldens oder danach ohne Internet: Er bleibt
    for (const [wann, ohneNetz] of [["während des Abmeldens", false], ["ohne Internet", true]]) {
      const l = await neu();
      let weiter;
      if (!ohneNetz) await l.route("**/auth/v1/logout*", async (w) => { await new Promise((r) => { weiter = r; }); await w.fulfill({ status: 204 }); });
      await l.context().setOffline(ohneNetz);
      await l.click("#abmelden");
      if (ohneNetz) await l.clock.runFor(6 * 1000);
      else pruefe(await l.evaluate(() => document.querySelector(".anmelde-karte").inert), "während des Abmeldens ist die Anmeldung gesperrt");
      await l.evaluate(() => { location.hash = "#passwort=" + "pkce_" + "a".repeat(56); });
      await l.waitForSelector("#neu-formular:not([hidden])");
      await l.context().setOffline(false);
      weiter?.();
      await l.clock.runFor(12 * 1000);
      await new Promise((r) => setTimeout(r, 300));
      pruefe(await l.isVisible("#neu-formular") && await l.evaluate(() => !document.querySelector(".anmelde-karte").inert), `Link ${wann}: „Neues Passwort“ bleibt offen`);
      pruefe(l.jsFehler.length === 0, `Link ${wann}: keine JS-Fehler (${l.jsFehler.join("; ")})`);
      await l.close();
    }

    // Normales Abmelden: nichts bleibt im Formular
    const s = await neu();
    await s.evaluate(() => { document.querySelector("#dienstzettel").elements.vorname.value = "Geheim"; });
    await s.click("#abmelden");
    await s.waitForFunction(() => !document.querySelector("#ansicht-anmeldung").hidden && document.querySelector("#dienstzettel").elements.vorname.value === "");
    pruefe(await s.isHidden("#anmelde-info"), "Abmelden: Formular leer, kein Pausen-Hinweis");
    await s.close();
  } finally {
    await browser.close();
    server.close();
  }
  ende("Angemeldet bleiben: alle Prüfungen bestanden.");
})().catch((e) => { console.error(e); process.exit(1); });
