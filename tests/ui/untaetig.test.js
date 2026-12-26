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

    const vorher = p.anfragen.length;
    await p.clock.fastForward(61 * MINUTE);
    await p.waitForSelector("#ansicht-anmeldung:not([hidden])");
    pruefe((await p.textContent("#anmelde-fehler")).includes("eine Stunde nicht aktiv") && await p.isVisible("#anmelde-fehler"), "eine Stunde Pause: abgemeldet, Grund steht da");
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
    await q.waitForSelector("#ansicht-anmeldung:not([hidden])");
    pruefe((await q.textContent("#anmelde-fehler")).includes("eine Stunde nicht aktiv") && !(await drin(q)), "nach langer Pause neu geladen: abgemeldet");
    await q.close();
  } finally {
    await browser.close();
    server.close();
  }
  ende("Angemeldet bleiben: alle Prüfungen bestanden.");
})().catch((e) => { console.error(e); process.exit(1); });
