// Browser-Test für alles vor dem Programm: Anmelden, Passwort vergessen, Neues Passwort, E-Mail bestätigen,
// Link abgelaufen, Demo wird vorbereitet. Supabase Auth und die Edge Function sind simuliert.
// Aufruf: NODE_PATH=$(npm root -g) node tests/ui/zugang.test.js app /tmp/ui
const { chromium, demoDaten, starteServer, neueSeite, anmelden, pruefer, ADRESSE, WURZEL } = require("./mock.js");

const [APP = "app", OUT = "/tmp/ui"] = process.argv.slice(2);
const { pruefe, ende } = pruefer();
const SCHLUESSEL = "pkce_0123456789abcdef0123456789abcdef";
const GUT = "Blaue-Lampe-47";

const sichtbar = (p) => p.$$eval("[data-zugang]", (a) => a.filter((e) => !e.hidden).map((e) => e.dataset.zugang).join(","));
const warten = (p, name) => p.waitForSelector(`[data-zugang="${name}"]:not([hidden])`);
const fokus = (p) => p.evaluate(() => document.activeElement.id);
const neu = (browser, optionen = {}) => neueSeite(browser, demoDaten(), optionen);
const mailAn = { demo: () => ({ body: { mail: true } }) };
const sauber = (p, was) => pruefe(p.jsFehler.length === 0, `${was}: keine JS-Fehler (${p.jsFehler.join("; ")})`);
const RESET = { access_token: "reset", user: { id: "u1", email: "mia.huber@example.com", user_metadata: { vorname: "Mia" } } };
const ABGELAUFEN = { status: 403, body: { code: 403, error_code: "otp_expired", msg: "Email link is invalid or has expired" } };

async function teilAnmelden(browser) {
  let antwort = { status: 400, body: { error_code: "invalid_credentials", msg: "Invalid login credentials" } };
  const resend = [];
  const p = await neu(browser, { auth: { token: () => antwort, resend: (b) => { resend.push(b); return { body: {} }; } } });
  await p.goto(ADRESSE);
  pruefe((await sichtbar(p)) === "anmelden", "Start: nur „Anmelden“ sichtbar");
  // Aufbau: Bild mit Logo, darunter (Handy) oder daneben (Büro) die Felder, Impressum und Datenschutz ganz unten
  const groesse = p.viewportSize();
  for (const [name, width, height] of [["Handy", 390, 844], ["kleines Handy", 320, 568], ["Handy quer", 844, 390], ["iPad hoch", 820, 1180], ["Büro", 1440, 900]]) {
    await p.setViewportSize({ width, height });
    const l = await p.evaluate(() => {
      const k = (s) => document.querySelector(s).getBoundingClientRect();
      const bild = k(".anmelde-bild"), marke = k(".anmelde-marke"), titel = k("#anmelde-formular h2"), demo = k(".anmelde-demo"), recht = k(".anmelde-recht");
      return { breit: document.documentElement.scrollWidth, hoch: document.documentElement.scrollHeight, bildUnten: bild.bottom, bildRechts: bild.right,
        markeOben: marke.top - bild.top, markeUnten: marke.bottom, titelOben: titel.top, titelLinks: titel.left, demoUnten: demo.bottom, rechtOben: recht.top, rechtUnten: recht.bottom };
    });
    pruefe(l.breit <= width, `${name}: nichts ragt seitlich hinaus (${l.breit})`);
    pruefe(l.markeOben >= 0 && l.markeUnten <= l.bildUnten, `${name}: Logo ganz im Bild`);
    const neben = width > height;
    pruefe(neben ? l.titelLinks >= l.bildRechts : l.titelOben >= l.bildUnten, `${name}: Felder ${neben ? "neben" : "unter"} dem Bild`);
    pruefe(l.rechtOben >= l.demoUnten && Math.abs(l.hoch - l.rechtUnten) < 2, `${name}: Impressum und Datenschutz ganz unten`);
  }
  await p.setViewportSize({ width: 390, height: 844 });
  await p.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
  pruefe((await p.evaluate(() => document.documentElement.scrollWidth)) <= 390, "Handy mit doppelt großer Schrift: nichts ragt seitlich hinaus");
  await p.evaluate(() => { document.documentElement.style.fontSize = ""; });
  await p.setViewportSize(groesse);
  // Blick ins Programm: nur am großen Bildschirm, unter dem Logo, und am Handy gar nicht erst geladen
  const bilder = [];
  const h = await neueSeite(browser, demoDaten(), { groesse: { width: 390, height: 844 } });
  h.on("request", (r) => { if (r.url().includes("/bilder/")) bilder.push(r.url()); });
  await h.goto(ADRESSE);
  await h.waitForLoadState("networkidle");
  pruefe(await h.isHidden(".anmelde-blick") && bilder.length === 0, `Handy: Programmbild weder sichtbar noch geladen (${bilder.join(", ")})`);
  const geladen = h.waitForResponse((r) => r.url().endsWith("bilder/start-hell.webp"));
  await h.setViewportSize({ width: 1440, height: 900 });
  pruefe((await geladen).ok(), "Büro: Programmbild wird geladen");
  pruefe(await h.evaluate(() => document.querySelector(".anmelde-blick").getBoundingClientRect().top > document.querySelector(".anmelde-marke").getBoundingClientRect().bottom), "Büro: Programmbild unter dem Logo");
  await h.close();
  pruefe((await p.getAttribute(".anmelde-demo a", "href")) === "index.html#demo", "Demo-Link bleibt auf der Anmeldeseite");
  pruefe((await p.locator("#anmelde-formular").getByLabel("Passwort", { exact: true }).count()) === 1, "Vorleser: Feld heißt nur „Passwort“");
  // Leer: nichts abschicken, Hinweis am Feld
  await p.click("#anmelde-formular button[type=submit]");
  pruefe((await p.textContent("#anmelde-email-fehler")) === "Bitte gib deine E-Mail-Adresse ein."
    && (await p.textContent("#anmelde-passwort-fehler")) === "Bitte gib dein Passwort ein." && (await fokus(p)) === "anmelde-email", "leer: Hinweis an beiden Feldern, Fokus auf E-Mail");
  await p.fill("#anmelde-email", "mia@example.com");
  await p.click("#anmelde-formular button[type=submit]");
  pruefe((await p.textContent("#anmelde-email-fehler")) === "" && (await fokus(p)) === "anmelde-passwort" && p.anfragen.length === 0, "nur E-Mail: Hinweis am Passwort, nichts gesendet");
  const ring = await p.$eval("#anmelde-passwort", (e) => getComputedStyle(e).boxShadow + getComputedStyle(e).outline);
  await p.fill("#anmelde-passwort", "x");
  pruefe(ring === await p.$eval("#anmelde-passwort", (e) => getComputedStyle(e).boxShadow + getComputedStyle(e).outline), `Fokusring auch am fehlerhaften Feld (${ring})`);
  await p.fill("#anmelde-passwort", "");
  const senden = async () => {
    await p.fill("#anmelde-email", "mia@example.com");
    await p.fill("#anmelde-passwort", "x");
    await p.click("#anmelde-formular button[type=submit]");
  };
  await p.fill("#anmelde-passwort", "x");
  await p.click("#anmelde-formular .auge");
  pruefe((await p.getAttribute("#anmelde-passwort", "type")) === "text", "Auge zeigt das Passwort");
  pruefe(p.anfragen.length === 0, "Auge schickt das Formular nicht ab");
  await senden();
  await p.waitForSelector("#anmelde-fehler:not([hidden])");
  pruefe((await p.textContent("#anmelde-fehler")) === "E-Mail oder Passwort stimmen nicht.", "falsches Passwort");
  pruefe((await p.getAttribute("#anmelde-passwort", "type")) === "password", "beim Absenden wieder verdeckt");
  pruefe(await p.isHidden("#anmelde-unbestaetigt"), "falsches Passwort: kein „Mail erneut senden“");

  antwort = { status: 400, body: { code: "email_not_confirmed", msg: "Email not confirmed" } };
  await senden();
  await p.waitForSelector("#anmelde-unbestaetigt:not([hidden])");
  pruefe((await p.textContent("#anmelde-fehler")).startsWith("Bitte bestätige zuerst deine E-Mail-Adresse"), "nicht bestätigt: eigene Meldung");
  await p.click("#anmelde-unbestaetigt button");
  await p.waitForFunction(() => document.querySelector("#anmelde-unbestaetigt .mail-ansage").textContent.includes("Erledigt"));
  pruefe(resend[0]?.type === "signup" && resend[0]?.email === "mia@example.com", "Mail erneut senden");

  antwort = { status: 429, body: { error_code: "over_request_rate_limit", msg: "Request rate limit reached" } };
  await senden();
  await p.waitForFunction(() => document.querySelector("#anmelde-fehler").textContent.includes("zu viele Versuche"));
  pruefe(await p.isHidden("#anmelde-unbestaetigt"), "429: deutscher Text, kein Rest der vorigen Meldung");

  antwort = null;   // Standard aus mock.js: Anmeldung klappt
  await senden();
  await p.waitForSelector("#ansicht-programm:not([hidden])");
  pruefe((await p.inputValue("#anmelde-passwort")) === "", "nach dem Anmelden steht kein Passwort mehr im Feld");
  sauber(p, "Anmelden");
  await p.close();
}

async function teilVergessen(browser) {
  // Schalter aus (auch: ältere Edge Function, die „status“ nicht kennt)
  for (const demo of [() => ({ body: { mail: false } }), () => ({ status: 400, body: { meldung: "Bitte gib deinen Vornamen ein." } })]) {
    const p = await neu(browser, { funktionen: { demo } });
    await p.goto(ADRESSE);
    await p.click("#passwort-vergessen");
    await p.waitForSelector("#vergessen-aus:not([hidden])");
    pruefe((await p.textContent("#vergessen-aus")).includes("noch nicht eingeschaltet") && await p.isHidden("#vergessen-formular"), "Mail aus: ehrlicher Hinweis, kein Formular");
    await p.click('[data-zugang="vergessen"] >> text=Zurück zur Anmeldung');
    pruefe((await sichtbar(p)) === "anmelden", "Mail aus: zurück zur Anmeldung");
    sauber(p, "Mail aus");
    await p.close();
  }

  let status = { status: 500, body: {} };
  let recover = { body: {} };
  const p = await neu(browser, { funktionen: { demo: () => status }, auth: { recover: () => recover } });
  await p.goto(ADRESSE);
  await p.fill("#anmelde-email", "mia@example.com");
  await p.click("#passwort-vergessen");
  await p.waitForSelector("#vergessen-stoerung:not([hidden])");
  pruefe(await p.isHidden("#vergessen-aus") && await p.isHidden("#vergessen-formular"), "Störung: weder „aus“ noch Formular");
  status = { body: { mail: true } };
  await p.click("#vergessen-noch-einmal");
  await p.waitForSelector("#vergessen-formular:not([hidden])");
  pruefe((await sichtbar(p)) === "vergessen" && (await fokus(p)) === "vergessen-email", "Formular da, Fokus im Feld");
  pruefe((await p.inputValue("#vergessen-email")) === "mia@example.com", "E-Mail aus der Anmeldung übernommen");
  await p.fill("#vergessen-email", "mia");
  await p.click("#vergessen-formular button[type=submit]");
  pruefe((await p.textContent("#vergessen-email-fehler")).includes("gültige E-Mail") && !p.anfragen.some((a) => a.pfad.endsWith("/recover")), "falsche Adresse: Meldung, nichts gesendet");

  const texte = [];
  for (const a of [{ body: {} }, { status: 429, body: { error_code: "over_email_send_rate_limit", msg: "For security purposes, you can only request this after 51 seconds." } }]) {
    recover = a;
    await p.fill("#vergessen-email", "mia@example.com");
    await p.click("#vergessen-formular button[type=submit]");
    await warten(p, "gesendet");
    texte.push(await p.textContent('[data-zugang="gesendet"]'));
    pruefe((await fokus(p)) === "gesendet-titel", "gesendet: Fokus auf der Überschrift");
    await p.click('[data-zugang="gesendet"] >> text=Zurück zur Anmeldung');
    await p.click("#passwort-vergessen");
    await p.waitForSelector("#vergessen-formular:not([hidden])");
  }
  pruefe(texte[0].includes("sieh im Spam-Ordner nach oder versuche es in einer Stunde noch einmal"), "gesendet: was tun, wenn nichts kommt");
  pruefe(texte[0].includes("Wenn es zu dieser Adresse einen Zugang gibt"), "Antwort verrät nicht, ob es den Zugang gibt");
  pruefe(texte[0].replace(/\d+/g, "") === texte[1].replace(/\d+/g, ""), "gleiche Antwort, auch wenn Supabase bremst");
  recover = { status: 429, body: { error_code: "over_request_rate_limit" } };
  await p.click("#vergessen-formular button[type=submit]");
  await p.waitForSelector("#vergessen-fehler:not([hidden])");
  pruefe((await p.textContent("#vergessen-fehler")).includes("zu viele Versuche"), "429: verständlich");
  sauber(p, "Vergessen");
  await p.close();
}

async function teilNeuesPasswort(browser) {
  const ablauf = [];
  let setzen = { status: 422, body: { error_code: "same_password", msg: "New password should be different" } };
  const p = await neu(browser, { auth: {
    verify: (b) => { ablauf.push(["verify", b]); return { body: RESET }; },
    user: (b) => { ablauf.push(["user", b, p.anfragen.at(-1).kopf.authorization, p.anfragen.at(-1).methode]); return setzen; },
    logout: (_b, _s, url) => { ablauf.push(["logout", url.search]); return { body: {} }; },
  } });
  await p.goto(`${ADRESSE}#passwort=${SCHLUESSEL}`);
  await warten(p, "neu");
  pruefe((await sichtbar(p)) === "neu" && p.url() === ADRESSE, `Schlüssel sofort aus der Adresszeile (${p.url()})`);
  pruefe(await p.evaluate(() => !JSON.stringify([{ ...sessionStorage }, { ...localStorage }, history.state]).includes("pkce_")), "Schlüssel nicht im Browser gespeichert");
  pruefe((await fokus(p)) === "neu-passwort" && ablauf.length === 0, "Fokus im Feld, Link noch nicht eingelöst");
  await p.click("#neu-formular button[type=submit]");
  pruefe((await p.textContent("#neu-passwort-fehler")).includes("10 Zeichen") && ablauf.length === 0, "zu kurz: Meldung, Link nicht verbraucht");

  // Der eigene Name fällt erst nach dem Einlösen auf, dann ohne neuen Link weiter
  await p.fill("#neu-passwort", "miahuber1990");
  await p.click("#neu-formular button[type=submit]");
  await p.waitForFunction(() => document.querySelector("#neu-passwort-fehler").textContent.includes("leicht zu erraten"));
  pruefe(ablauf.length === 1 && ablauf[0][1].type === "recovery" && ablauf[0][1].token_hash === SCHLUESSEL, "eingelöst mit recovery; eigene E-Mail als Passwort abgelehnt");
  pruefe((await fokus(p)) === "neu-passwort", "Fokus wieder im Feld");
  await p.fill("#neu-passwort", GUT);
  await p.click("#neu-formular button[type=submit]");
  await p.waitForFunction(() => document.querySelector("#neu-passwort-fehler").textContent.includes("bisheriges Passwort"));
  setzen = { body: { id: "u1" } };
  await p.fill("#neu-passwort", "Gelber-Stuhl-83");
  await p.click("#neu-formular button[type=submit]");
  await warten(p, "anmelden");
  pruefe(ablauf.filter(([n]) => n === "verify").length === 1, "abgelehnt: zweiter Versuch ohne neuen Link");
  pruefe(ablauf.at(-2)[1].password === "Gelber-Stuhl-83" && ablauf.at(-2)[2] === "Bearer reset" && ablauf.at(-2)[3] === "PUT", "Passwort mit der Sitzung aus dem Link gesetzt");
  pruefe(ablauf.at(-1)[0] === "logout" && ablauf.at(-1)[1] === "?scope=global", "danach überall abgemeldet");
  pruefe((await p.textContent("#anmelde-info")).startsWith("Dein Passwort ist geändert") && await p.isVisible("#anmelde-info"), "Hinweis bei der Anmeldung");
  pruefe((await p.inputValue("#anmelde-email")) === "mia.huber@example.com" && (await fokus(p)) === "anmelde-passwort", "E-Mail eingetragen, Fokus auf Passwort");
  pruefe((await p.inputValue("#neu-passwort")) === "" && await p.evaluate(() => sessionStorage.length === 0), "nichts bleibt zurück, nicht angemeldet");
  sauber(p, "Neues Passwort");
  await p.close();

  // Abgelaufen, dann neuen Link anfordern
  const q = await neu(browser, { funktionen: mailAn, auth: { verify: () => ABGELAUFEN, recover: () => ({ body: {} }) } });
  await q.goto(`${ADRESSE}#passwort=${SCHLUESSEL}`);
  await q.fill("#neu-passwort", GUT);
  await q.click("#neu-formular button[type=submit]");
  await warten(q, "abgelaufen");
  pruefe((await sichtbar(q)) === "abgelaufen" && (await fokus(q)) === "abgelaufen-titel", "abgelaufen: eigene Ansicht, Fokus auf der Überschrift");
  await q.fill("#abgelaufen-email", "mia@example.com");
  await q.click("text=Neuen Link anfordern");
  await warten(q, "gesendet");
  pruefe(q.anfragen.some((a) => a.pfad === "/auth/v1/recover" && a.body.email === "mia@example.com"), "neuer Link zum Zurücksetzen angefordert");
  sauber(q, "Abgelaufen");
  await q.close();

  // Bremse beim Einlösen verbraucht den Link nicht; kaputter Link wird nie geschickt
  let verify = { status: 429, body: { error_code: "over_request_rate_limit" } };
  const r = await neu(browser, { auth: { verify: () => verify, user: () => ({ body: {} }) } });
  await r.goto(`${ADRESSE}#passwort=${SCHLUESSEL}`);
  await r.fill("#neu-passwort", GUT);
  await r.click("#neu-formular button[type=submit]");
  await r.waitForSelector("#neu-fehler:not([hidden])");
  verify = { body: RESET };
  await r.click("#neu-formular button[type=submit]");
  await warten(r, "anmelden");
  pruefe(true, "429 beim Einlösen: noch einmal versuchen klappt");
  const vorher = r.anfragen.length;
  await r.goto(`${ADRESSE}#passwort=`);
  await warten(r, "abgelaufen");
  pruefe(r.anfragen.length === vorher, "leerer Schlüssel: gleich „Link gilt nicht mehr“");
  sauber(r, "Bremse");
  await r.close();
}

const DEMO_NUTZER = { id: "u1", email: "mia@example.com", app_metadata: { demo: true }, user_metadata: { vorname: "Mia" } };

async function teilBestaetigen(browser) {
  let firma = false, scheitern = 1;
  const starten = [];
  const p = await neu(browser, {
    profil: () => (firma ? [{ user_id: "u1", organisation_id: "o", rolle: "admin" }] : []),
    auth: { verify: () => ({ body: { access_token: "neu", user: DEMO_NUTZER } }) },
    funktionen: { demo: async (b, s) => {
      starten.push([b, s.anfragen.at(-1).kopf.authorization]);
      if (scheitern-- > 0) return { status: 500, body: { meldung: "Deine Demo konnte gerade nicht vorbereitet werden. Bitte versuche es noch einmal." } };
      await new Promise((f) => setTimeout(f, 300));
      firma = true;
      return { body: { ok: true } };
    } },
  });
  p.rolle = "admin";
  await p.goto(`${WURZEL}#bestaetigen=${SCHLUESSEL}`);   // auch über die Startseite
  await warten(p, "bestaetigen");
  pruefe((await sichtbar(p)) === "bestaetigen" && p.url() === ADRESSE, "Link auf die Startseite: weiter zur Bestätigung, Schlüssel weg");
  pruefe((await fokus(p)) === "bestaetigen-titel" && !p.anfragen.some((a) => a.pfad.endsWith("/verify")), "Öffnen allein löst den Link nicht ein");
  await p.click("#bestaetigen-knopf");
  await warten(p, "vorbereiten");
  const v = p.anfragen.find((a) => a.pfad === "/auth/v1/verify").body;
  pruefe(v.type === "email" && v.token_hash === SCHLUESSEL, "Knopf löst den Link ein");
  await p.waitForSelector("#vorbereiten-gescheitert:not([hidden])");
  pruefe((await p.textContent("#vorbereiten-fehler")).includes("noch einmal"), "Vorbereiten gescheitert: Meldung und Knopf");
  pruefe((await p.textContent("#vorbereiten-titel")) === "Das hat noch nicht geklappt", "Vorbereiten gescheitert: Überschrift");
  await p.screenshot({ path: `${OUT}/zugang-gescheitert.png` });
  await p.click("#vorbereiten-noch-einmal");
  pruefe(await p.isVisible("#vorbereiten-laeuft") && (await p.textContent("#vorbereiten-titel")) === "Deine Demo wird vorbereitet", "Demo wird vorbereitet");
  await p.waitForSelector("#ansicht-programm:not([hidden])");
  pruefe(starten.every(([b, k]) => b.aktion === "starten" && Object.keys(b).length === 1 && k === "Bearer neu"), "„starten“ nur mit dem eigenen Token");
  sauber(p, "Bestätigen");
  await p.close();

  // Abbruch beim ersten Mal: die nächste normale Anmeldung bereitet die Demo vor
  let da = false;
  const q = await neu(browser, { profil: () => (da ? [{ user_id: "u1", organisation_id: "o", rolle: "admin" }] : []),
    auth: { token: (_b, s) => { s.rolle = "admin"; return { body: { access_token: "t", user: DEMO_NUTZER } }; } },
    funktionen: { demo: () => { da = true; return { body: { ok: true } }; } } });
  await q.goto(ADRESSE);
  await q.fill("#anmelde-email", "mia@example.com");
  await q.fill("#anmelde-passwort", GUT);
  await q.click("#anmelde-formular button[type=submit]");
  await q.waitForSelector("#ansicht-programm:not([hidden])");
  pruefe(da, "Anmeldung ohne Firma: Demo wird nachgeholt");
  await q.close();

  // Echter Zugang ohne Firma: keine Demo, bisherige Meldung. Merkmal in user_metadata zählt nicht.
  let gefragt = 0;
  const e = await neu(browser, { profil: () => [], auth: { token: () => ({ body: { access_token: "t", user: { id: "u1", email: "x@y.at", user_metadata: { demo: true } } } }) },
    funktionen: { demo: () => { gefragt++; return { body: { ok: true } }; } } });
  await e.goto(ADRESSE);
  await e.fill("#anmelde-email", "x@y.at");
  await e.fill("#anmelde-passwort", "x");
  await e.click("#anmelde-formular button[type=submit]");
  await e.waitForFunction(() => document.querySelector("#anmelde-fehler").textContent.includes("noch keiner Firma"));
  pruefe(gefragt === 0 && (await sichtbar(e)) === "anmelden", "echter Zugang ohne Firma: Meldung wie bisher");
  await e.close();

  const a = await neu(browser, { funktionen: mailAn, auth: { verify: () => ABGELAUFEN, resend: () => ({ body: {} }) } });
  await a.goto(`${ADRESSE}#bestaetigen=${SCHLUESSEL}`);
  await a.click("#bestaetigen-knopf");
  await warten(a, "abgelaufen");
  pruefe((await a.textContent("#abgelaufen-text")).includes("schon bestätigt"), "abgelaufen: Hinweis, dass es schon bestätigt sein kann");
  await a.fill("#abgelaufen-email", "mia@example.com");
  await a.click("text=Neuen Link anfordern");
  await warten(a, "gesendet");
  pruefe(a.anfragen.some((x) => x.pfad === "/auth/v1/resend" && x.body.type === "signup"), "neue Bestätigungs-Mail angefordert");
  sauber(a, "Bestätigung abgelaufen");
  await a.close();
}

// Antwort, die der Test selbst freigibt: { frage() wartet auf den Aufruf, frei(antwort) }
function haengend() {
  let da, frei;
  const gefragt = new Promise((r) => { da = r; });
  const antwort = new Promise((r) => { frei = r; });
  return { gefragt, frei, handler: () => { da(); return antwort; } };
}
const sitzungIm = (p) => p.evaluate(() => JSON.parse(sessionStorage.getItem("staff-solutions-sitzung"))?.access_token ?? null);

// Abbrechen oder ein neuer Link, während noch etwas läuft: Die späte Antwort ändert nichts mehr
async function teilAbbruch(browser) {
  const NEU = { body: { access_token: "neu", user: DEMO_NUTZER } };
  const logout = (p) => p.anfragen.some((a) => a.pfad === "/auth/v1/logout" && a.suche === "?scope=local" && a.kopf.authorization === "Bearer neu");

  // Bestätigen abgebrochen, während jemand angemeldet ist
  const v = haengend();
  const p = await neu(browser, { auth: { verify: v.handler } });
  await anmelden(p, "hr@demo.invalid");
  await p.evaluate((h) => { location.hash = h; }, `#bestaetigen=${SCHLUESSEL}`);
  await p.click("#bestaetigen-knopf");
  await v.gefragt;
  await p.click('[data-zugang="bestaetigen"] >> text=Abbrechen');
  await p.waitForSelector("#ansicht-programm:not([hidden])");
  v.frei(NEU);
  await p.waitForTimeout(300);
  pruefe((await sitzungIm(p)) === "t" && logout(p), "Bestätigen abgebrochen: alte Sitzung bleibt, neue still beendet");
  pruefe(await p.isVisible("#ansicht-programm"), "Bestätigen abgebrochen: Programm bleibt offen");
  sauber(p, "Bestätigen abgebrochen");
  await p.close();

  // Neuer Link während „Demo wird vorbereitet“
  const d = haengend();
  const q = await neu(browser, { profil: () => [], auth: { verify: () => NEU }, funktionen: { demo: d.handler } });
  await q.goto(`${ADRESSE}#bestaetigen=${SCHLUESSEL}`);
  await q.click("#bestaetigen-knopf");
  await d.gefragt;
  await q.evaluate((h) => { location.hash = h; }, `#passwort=${SCHLUESSEL}`);
  await warten(q, "neu");
  d.frei({ status: 403, body: { meldung: "Deine Demo ist beendet." } });
  await q.waitForTimeout(300);
  pruefe((await sichtbar(q)) === "neu" && (await sitzungIm(q)) === "neu", "neuer Link während der Vorbereitung: Ansicht bleibt, niemand wird abgemeldet");
  await q.close();

  // Link anfordern abgebrochen
  for (const antwort of [{ body: {} }, { status: 500, body: {} }]) {
    const r = haengend();
    const l = await neu(browser, { funktionen: mailAn, auth: { recover: r.handler } });
    await l.goto(`${ADRESSE}#passwort-vergessen`);
    await l.fill("#vergessen-email", "mia@example.com");
    await l.click("#vergessen-formular button[type=submit]");
    await r.gefragt;
    await l.click('[data-zugang="vergessen"] >> text=Zurück zur Anmeldung');
    r.frei(antwort);
    await l.waitForTimeout(300);
    pruefe((await sichtbar(l)) === "anmelden" && await l.isHidden("#vergessen-fehler"), "Link anfordern abgebrochen: bleibt bei der Anmeldung");
    await l.close();
  }

  // Passwort-Link oder „Passwort vergessen“ während laufender Anmeldung
  for (const [ansicht, tun] of [["neu", (s) => s.evaluate((h) => { location.hash = h; }, `#passwort=${SCHLUESSEL}`)], ["vergessen", (s) => s.click("#passwort-vergessen")]]) {
    const t = haengend();
    const s = await neu(browser, { funktionen: mailAn, auth: { token: t.handler } });
    await s.goto(ADRESSE);
    await s.fill("#anmelde-email", "mia@example.com");
    await s.fill("#anmelde-passwort", "x");
    await s.click("#anmelde-formular button[type=submit]");
    await t.gefragt;
    await tun(s);
    await warten(s, ansicht);
    t.frei(NEU);
    await s.waitForTimeout(300);
    pruefe((await sichtbar(s)) === ansicht && (await sitzungIm(s)) === null && await s.isHidden("#ansicht-programm") && logout(s), `während der Anmeldung zu „${ansicht}“: Ansicht bleibt, nicht angemeldet`);
    await s.close();
  }

  // Neues Passwort: Abbrechen beim Einlösen lässt die andere Anmeldung stehen
  const e = haengend();
  const n = await neu(browser, { auth: { verify: e.handler } });
  await anmelden(n, "hr@demo.invalid");
  await n.evaluate((h) => { location.hash = h; }, `#passwort=${SCHLUESSEL}`);
  await n.fill("#neu-passwort", GUT);
  await n.click("#neu-formular button[type=submit]");
  await e.gefragt;
  await n.click("#neu-formular >> text=Abbrechen");
  e.frei(NEU);
  await n.waitForTimeout(300);
  pruefe((await sitzungIm(n)) === "t" && logout(n) && await n.isVisible("#ansicht-programm"), "Neues Passwort abgebrochen: alte Sitzung bleibt");
  await n.close();

  // Demo gescheitert: „Abmelden“ meldet wirklich ab
  const g = await neu(browser, { profil: () => [], auth: { verify: () => NEU }, funktionen: { demo: () => ({ status: 500, body: {} }) } });
  await g.goto(`${ADRESSE}#bestaetigen=${SCHLUESSEL}`);
  await g.click("#bestaetigen-knopf");
  await Promise.all([g.waitForEvent("load"), g.click("#vorbereiten-abmelden")]);   // nach dem Abmelden lädt die Seite neu
  await warten(g, "anmelden");
  pruefe((await sitzungIm(g)) === null && g.anfragen.some((a) => a.pfad === "/auth/v1/logout" && a.kopf.authorization === "Bearer neu"), "Vorbereiten gescheitert: Abmelden beendet die Sitzung");
  sauber(g, "Abmelden nach Fehler");
  await g.close();
}

// Link kommt, während jemand anderes im Programm angemeldet ist
async function teilAndereSitzung(browser) {
  const p = await neu(browser, { auth: { verify: () => ({ body: RESET }), user: () => ({ body: {} }) } });
  await anmelden(p, "hr@demo.invalid");
  await p.evaluate((h) => { location.hash = h; }, `#passwort=${SCHLUESSEL}`);
  await warten(p, "neu");
  pruefe(await p.isHidden("#ansicht-programm") && !p.url().includes("pkce_"), "Link bei offener App: Ansicht wechselt, Schlüssel weg");
  pruefe(await p.evaluate(() => sessionStorage.getItem("staff-solutions-sitzung") !== null), "andere Anmeldung bleibt, solange der Link nicht eingelöst ist");
  await p.click("#neu-formular >> text=Abbrechen");
  await p.waitForSelector("#ansicht-programm:not([hidden])");
  pruefe(true, "Abbrechen: zurück ins Programm");
  await p.evaluate((h) => { location.hash = h; }, `#passwort=${SCHLUESSEL}`);
  await warten(p, "neu");
  await p.fill("#neu-passwort", GUT);
  await p.click("#neu-formular button[type=submit]");
  await warten(p, "anmelden");
  pruefe(await p.evaluate(() => sessionStorage.length === 0) && await p.isHidden("#ansicht-programm"), "eingelöst: alte Anmeldung ist weg");
  sauber(p, "andere Sitzung");
  await p.close();

  // Abmelden: Feld leer, danach keine Programmseite im Hintergrund
  const q = await neu(browser);
  await anmelden(q, "hr@demo.invalid");
  await q.click("#abmelden");
  await q.waitForSelector("#ansicht-anmeldung:not([hidden])");
  await q.waitForTimeout(100);
  const vorher = q.anfragen.length;
  await q.evaluate(() => { location.hash = "#mitarbeiter"; });
  await q.waitForTimeout(100);
  pruefe(q.anfragen.length === vorher && (await q.inputValue("#anmelde-passwort")) === "", "abgemeldet: nichts wird mehr geladen, Passwortfeld leer");
  sauber(q, "Abmelden");
  await q.close();
}

// Kontrast eines Elements gegen seine Karte lässt sich bei Glas nur mit deckendem Grund rechnen; hier: Größe, Breite, Bilder
async function teilAussehen(browser) {
  const GERAETE = [["handy", { width: 390, height: 844 }], ["ipad", { width: 820, height: 1180 }], ["ipad-quer", { width: 1180, height: 820 }], ["buero", { width: 1440, height: 900 }]];
  const oeffnen = {
    anmelden: async (p) => { await p.goto(ADRESSE); },
    vergessen: async (p) => { await p.goto(`${ADRESSE}#passwort-vergessen`); await p.waitForSelector("#vergessen-formular:not([hidden])"); },
    gesendet: async (p) => { await oeffnen.vergessen(p); await p.fill("#vergessen-email", "mia@example.com"); await p.click("text=Link anfordern"); await warten(p, "gesendet"); },
    neu: async (p) => {
      await p.goto(`${ADRESSE}#passwort=${SCHLUESSEL}`);
      await p.fill("#neu-passwort", "Lampe"); await p.click("#neu-formular button[type=submit]"); await p.click("#neu-formular .auge");
    },
    bestaetigen: async (p) => { await p.goto(`${ADRESSE}#bestaetigen=${SCHLUESSEL}`); },
    abgelaufen: async (p) => { await p.goto(`${ADRESSE}#bestaetigen=x`); },
    vorbereiten: async (p) => { await p.goto(`${ADRESSE}#bestaetigen=${SCHLUESSEL}`); await p.click("#bestaetigen-knopf"); },
  };
  for (const [geraet, groesse] of GERAETE) {
    for (const [ansicht, tun] of Object.entries(oeffnen)) {
      const p = await neu(browser, { groesse, handy: geraet !== "buero", profil: () => [],
        funktionen: { demo: async (b) => { if (b.aktion === "status") return { body: { mail: true } }; await new Promise((f) => setTimeout(f, 2500)); return { status: 500, body: {} }; } },
        auth: { verify: () => ({ body: { access_token: "neu", user: DEMO_NUTZER } }), recover: () => ({ body: {} }) } });
      await tun(p);
      await warten(p, ansicht);
      pruefe((await sichtbar(p)) === ansicht, `${ansicht} ${geraet}: genau eine Ansicht`);
      for (const thema of ["light", "dark"]) {
        await p.evaluate((t) => document.documentElement.setAttribute("data-theme", t), thema);
        await p.screenshot({ path: `${OUT}/zugang-${ansicht}-${geraet}-${thema}.png`, fullPage: true });
      }
      const klein = await p.$$eval("#ansicht-anmeldung :is(button, input, .anmelde-recht a, .anmelde-demo a)", (k) => k.filter((e) => e.getClientRects().length)
        .map((e) => [e.id || e.textContent || e.className, e.getBoundingClientRect()]).filter(([, r]) => r.height < 47.5 || r.width < 47.5).map(([n]) => n));
      pruefe(klein.length === 0, `${ansicht} ${geraet}: alles mindestens 48 px (${klein.join(", ")})`);
      pruefe(!(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)), `${ansicht} ${geraet}: kein seitliches Scrollen`);
      sauber(p, `${ansicht} ${geraet}`);
      await p.close();
    }
  }
}

(async () => {
  const server = await starteServer(APP);
  const browser = await chromium.launch();
  for (const teil of [teilAnmelden, teilVergessen, teilNeuesPasswort, teilBestaetigen, teilAbbruch, teilAndereSitzung, teilAussehen]) {
    try { await teil(browser); } catch (e) { pruefe(false, `${teil.name}: Abbruch: ${e.message.split("\n").slice(0, 4).join(" | ")}`); }
  }
  await browser.close();
  server.close();
  ende("Zugangs-Tests bestanden");
})();
