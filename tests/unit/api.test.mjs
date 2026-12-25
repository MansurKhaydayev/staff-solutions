// app/api.js ohne Browser: verständliche Fehlermeldungen, Adresse und Passwort in einheitlicher Form,
// Sitzung erst merken, wenn der Vorgang noch gilt.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as api from "../../app/api.js";
import { authFehlerText, emailNormal } from "../../app/anmeldehilfen.js";

const anfragen = [];
let antwort;
globalThis.fetch = async (url, o) => {
  anfragen.push({ pfad: new URL(url).pathname + new URL(url).search, body: o.body ? JSON.parse(o.body) : null, kopf: o.headers });
  return antwort();
};
const json = (status, body) => () => new Response(JSON.stringify(body), { status });
const html = (status) => () => new Response("<html>Bad Gateway</html>", { status });
const weg = () => { throw new TypeError("Failed to fetch"); };
const fehlerVon = (p) => p.then(() => assert.fail("kein Fehler"), (e) => e);

test("Störungen: verständlicher deutscher Text statt Technik", async () => {
  antwort = weg;
  for (const tun of [() => api.lesen("x"), () => api.funktion("x"), () => api.hochladen("a/b", { type: "text/plain" })]) {
    const e = await fehlerVon(tun());
    assert.equal(e.status, 0);
    assert.match(e.message, /^Keine Verbindung/);
  }
  for (const [a, status] of [[html(502), 502], [json(500, { message: "internal" }), 500], [json(503, { message: "upstream" }), 503], [html(404), 404], [html(200), 0]]) {
    antwort = a;
    const e = await fehlerVon(api.lesen("x"));
    assert.equal(e.status, status);
    assert.match(e.message, /^Das hat gerade nicht geklappt/);
  }
});

test("Verbindung bricht mitten in der Antwort ab: Fehler statt leerer Daten", async () => {
  antwort = () => ({ ok: true, status: 200, text: () => Promise.reject(new TypeError("terminated")) });
  for (const tun of [() => api.lesen("x"), () => api.aendern("x", "id=eq.1", {})]) {
    const e = await fehlerVon(tun());
    assert.equal(e.status, 0);
    assert.match(e.message, /^Keine Verbindung/);
  }
});

test("Fachliche Meldungen der Datenbank bleiben unverändert", async () => {
  for (const [status, message] of [[400, "Der Eintritt liegt zu knapp."], [403, "Nicht erlaubt."], [409, "Gibt es schon."]]) {
    antwort = json(status, { message, code: "P0001" });
    const e = await fehlerVon(api.funktion("x"));
    assert.deepEqual([e.message, e.status, e.code], [message, status, "P0001"]);
  }
  antwort = () => new Response(null, { status: 204 });
  assert.equal(await api.funktion("x"), null);
});

test("E-Mail-Adresse: klein, ohne Leerzeichen, Umlaut-Domain als xn--", () => {
  for (const [ein, aus] of [[" Mia@Müller.AT ", "mia@xn--mller-kva.at"], ["mia@example.com", "mia@example.com"],
    ["mia@mu\u0308ller.at", "mia@xn--mller-kva.at"], ["mia", "mia"], ["", ""], ["mia@ü ü.at", "mia@ü ü.at"], ["mia@ü.at/x", "mia@ü.at/x"]]) assert.equal(emailNormal(ein), aus);
});

test("Anmelden, Bestätigung und Zurücksetzen schicken Adresse und Passwort in einheitlicher Form", async () => {
  const nfd = "Bla\u0308ue-Lampe-47";
  antwort = json(200, { access_token: "t", user: { id: "u" } });
  anfragen.length = 0;
  await api.anmelden("Mia@Müller.at", nfd);
  await api.bestaetigungErneutSenden("mia@müller.at");
  await api.passwortVergessen("mia@müller.at");
  await api.passwortSetzen("t", nfd);
  await api.demoAnlegen({ email: "x@y.at", passwort: nfd });
  assert.deepEqual(anfragen.slice(0, 3).map((a) => a.body.email), Array(3).fill("mia@xn--mller-kva.at"));
  assert.deepEqual([0, 3].map((i) => anfragen[i].body.password), Array(2).fill("Bl\u00e4ue-Lampe-47"));
  assert.equal(anfragen[4].body.passwort, "Bl\u00e4ue-Lampe-47");
  await api.abmelden();
});

test("Abgebrochen: neue Sitzung still beenden, die alte bleibt", async () => {
  antwort = json(200, { access_token: "alt", user: { id: "alt" } });
  await api.anmelden("a@b.at", "x");
  antwort = json(200, { access_token: "neu", user: { id: "neu" } });
  for (const tun of [() => api.emailBestaetigen("s", () => false), () => api.anmelden("n@b.at", "x", () => false), () => api.passwortLinkEinloesen("s", () => false)]) {
    anfragen.length = 0;
    assert.ok(!(await tun()));
    assert.equal(api.benutzer().id, "alt");
    assert.equal(anfragen.at(-1).pfad, "/auth/v1/logout?scope=local");
    assert.equal(anfragen.at(-1).kopf.Authorization, "Bearer neu");
  }
  assert.ok(await api.emailBestaetigen("s", () => true));
  assert.equal(api.benutzer().id, "neu");
});

// Passwort ändern: Antwort je Schritt; davor() läuft, bevor die Antwort kommt (z. B. Abmelden mittendrin)
async function aendernMit({ token, user, logout, davor = {}, gilt } = {}) {
  antwort = json(200, { access_token: "alt", user: { id: "u", email: "Mia@Müller.at" } });
  await api.anmelden("a@b.at", "x");
  anfragen.length = 0;
  const schritte = {
    token: token || json(200, { access_token: "frisch", user: { id: "u", email: "mia@xn--mller-kva.at" } }),
    user: user || json(200, { id: "u" }),
    logout: logout || (() => new Response(null, { status: 204 })),
  };
  antwort = async () => {
    const name = /v1\/(\w+)/.exec(anfragen.at(-1).pfad)[1];
    const vorher = antwort;
    if (davor[name]) { const tun = davor[name]; delete davor[name]; await tun(); }
    antwort = vorher;
    return schritte[name]();
  };
  try {
    return { ergebnis: await api.passwortAendern("Alt-a\u0308-1", "Neu-a\u0308-2", gilt) };
  } catch (fehler) { return { fehler }; }
}
const anfrageListe = () => anfragen.map((a) => `${a.pfad.replace("/auth/v1/", "")} ${a.kopf.Authorization || "-"}`);
const angemeldetAls = async () => { antwort = json(200, []); await api.lesen("x"); return anfragen.at(-1).kopf.Authorization; };

test("Passwort ändern: prüfen, setzen, andere abmelden, frische Sitzung merken", async () => {
  const { ergebnis } = await aendernMit();
  assert.deepEqual(ergebnis, { andereAbgemeldet: true });
  assert.deepEqual(anfrageListe(), ["token?grant_type=password -", "user Bearer frisch", "logout?scope=others Bearer frisch"]);
  assert.deepEqual(anfragen[0].body, { email: "mia@xn--mller-kva.at", password: "Alt-\u00e4-1" });
  assert.deepEqual(anfragen[1].body, { password: "Neu-\u00e4-2" });
  assert.equal(await angemeldetAls(), "Bearer frisch");
});

test("Passwort ändern: falsches aktuelles Passwort, die bisherige Sitzung bleibt", async () => {
  const { fehler } = await aendernMit({ token: json(400, { error_code: "invalid_credentials", msg: "Invalid login credentials" }) });
  assert.deepEqual([fehler.schritt, fehler.code, anfragen.length], ["pruefen", "invalid_credentials", 1]);
  assert.equal(await angemeldetAls(), "Bearer alt");
});

test("Passwort ändern: unlesbare Antwort beim Prüfen ist eine Störung, kein Absturz", async () => {
  const { fehler } = await aendernMit({ token: html(200) });
  assert.deepEqual([fehler.schritt, fehler.status, anfragen.length], ["pruefen", 0, 1]);
  assert.match(fehler.message, /^Das hat gerade nicht geklappt/);
});

test("Passwort ändern: Setzen scheitert, frische Sitzung endet, die alte bleibt", async () => {
  for (const user of [json(422, { error_code: "weak_password" }), weg]) {
    const { fehler } = await aendernMit({ user });
    assert.equal(fehler.schritt, "setzen");
    assert.equal(anfrageListe().at(-1), "logout?scope=local Bearer frisch");
    assert.equal(await angemeldetAls(), "Bearer alt");
  }
});

test("Passwort ändern: nur das Abmelden der anderen Geräte scheitert", async () => {
  for (const logout of [json(500, {}), weg]) {
    assert.deepEqual((await aendernMit({ logout })).ergebnis, { andereAbgemeldet: false });
    assert.equal(await angemeldetAls(), "Bearer frisch");
  }
});

test("Passwort ändern: inzwischen abgemeldet, andere Person oder abgebrochen: nichts merken", async () => {
  const ab = async () => { antwort = json(200, {}); await api.abmelden(); };
  const andere = async () => { antwort = json(200, { access_token: "andere", user: { id: "z" } }); await api.anmelden("z@b.at", "x"); };
  for (const [wer, wann, soll] of [[ab, "token", undefined], [ab, "user", undefined], [ab, "logout", undefined],
    [andere, "token", "Bearer andere"], [andere, "user", "Bearer andere"], [andere, "logout", "Bearer andere"]]) {
    assert.equal((await aendernMit({ davor: { [wann]: wer } })).ergebnis, null);
    assert.equal(anfrageListe().at(-1), "logout?scope=local Bearer frisch");
    // Vor dem Setzen bemerkt: Das Passwort bleibt unverändert
    if (wann === "token") assert.ok(!anfragen.some((a) => a.pfad.endsWith("/user")));
    assert.equal(await angemeldetAls(), soll);
  }
  assert.equal((await aendernMit({ gilt: () => false })).ergebnis, null);
  assert.ok(!anfragen.some((a) => a.pfad.endsWith("/user")));
  assert.equal(await angemeldetAls(), "Bearer alt");
});

test("Passwort ändern ohne gültige Sitzung: nichts senden, sondern neu anmelden lassen", async () => {
  antwort = json(401, { message: "JWT expired" });
  await fehlerVon(api.lesen("x"));   // die App merkt so, dass die Sitzung abgelaufen ist
  anfragen.length = 0;
  const fehler = await fehlerVon(api.passwortAendern("alt", "neu"));
  assert.deepEqual([fehler.status, fehler.code, anfragen.length], [401, "keine_sitzung", 0]);
  assert.match(authFehlerText(fehler), /Anmeldung ist abgelaufen/);
});

test("Verspäteter 401 der alten Sitzung löscht eine neue Anmeldung nicht", async () => {
  antwort = json(200, { access_token: "alt", user: { email: "mia@example.com" } });
  await api.anmelden("mia@example.com", "x");
  let spaet;
  antwort = () => new Promise((r) => { spaet = () => r(new Response("{}", { status: 401 })); });
  const alt = fehlerVon(api.lesen("x"));
  antwort = json(200, { access_token: "neu", user: { email: "mia@example.com" } });
  await api.anmelden("mia@example.com", "x");
  spaet();
  assert.equal((await alt).status, 401);
  assert.equal(await angemeldetAls(), "Bearer neu");
});
