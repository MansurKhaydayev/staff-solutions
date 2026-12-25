import { test } from "node:test";

const GEHEIM = "a".repeat(64); // Form wie der Vault-Wert: 64 Hex-Zeichen
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { inflateSync, crc32 } from "node:zlib";
import { bearbeiten, codesLesen, eingabeProblem, emailDomain, dnsFrage, dnsAntwort, domainNimmtMails, demoPdf, aufgabePruefen, nullBits, SCHWIERIGKEIT, Meldung, demoPng, aktenPdf, pdfText,
  aktenFertigstellen } from "../../supabase/functions/demo/ablauf.js";

const sha = async (b) => createHash("sha256").update(b).digest("hex");
// Rechenaufgabe lösen wie der Browser
function loesen(email, zeit = Date.now()) {
  for (let n = 0; ; n++) {
    if (nullBits(createHash("sha256").update(`${email}|${zeit}|${n}`).digest("hex")) >= SCHWIERIGKEIT) return { zeit, nonce: String(n) };
  }
}

// Nachgebaute DNS-Antwort: Kopf, wiederholte Frage, Einträge { typ, daten } mit Namens-Verweis (0xc00c)
function antwort(frage, code, eintraege = []) {
  return Uint8Array.from([0, 0, 0x81, 0x80 | code, 0, 1, 0, eintraege.length, 0, 0, 0, 0, ...frage.subarray(12),
    ...eintraege.flatMap((e) => [0xc0, 0x0c, 0, e.typ, 0, 1, 0, 0, 1, 0, 0, e.daten.length, ...e.daten])]);
}
const typVon = (frage) => frage.at(-3);
const MX = { typ: 15, daten: [0, 10, 4, 109, 97, 105, 108, 0xc0, 0x0c] };   // 10 mail.<Domain>
const MIT_MX = (f) => antwort(f, 0, [MX]);

// Nachgebaute Abhängigkeiten: merken sich jeden Aufruf
function abhFuer({ vorhanden = false, dbFehler = null, platzFehler = null, abgelaufen = [], plan = null, planFehler = null,
  mail = false, mailFehler = null, unbestaetigt = false, nutzer = null, firma = false, dns = MIT_MX, codes = ["MUSTER2345"] } = {}) {
  const a = { aufrufe: [], hochgeladen: [], typen: {}, geloeschteNutzer: [], geloeschteDateien: [], angelegt: [], mails: [], gestartet: [], reihenfolge: [], log: () => {} };
  Object.assign(a, {
    rpcAlsDienst: async (name, p) => {
      a.aufrufe.push([name, p]);
      a.reihenfolge.push(name);
      if (name === "demo_unbestaetigt_loeschen") { if (unbestaetigt) { vorhanden = false; } return unbestaetigt; }
      if (name === "demo_abgelaufen") return abgelaufen;
      if (name === "demo_akten_plan") { if (planFehler) throw new Meldung(planFehler); return plan; }
      if (name === "demo_akten_eintragen") return p.p_dateien.length;
      if (name === "demo_platz_reservieren" && platzFehler) throw new Meldung(platzFehler); // wie rpcAlsDienst
      if (name === "demo_firma_anlegen") {
        if (dbFehler) throw new Error(dbFehler);
        return [{ organisation_id: "org1", angemeldet: ["dv1", "dv2"] }];
      }
      return null;
    },
    mailVersand: mail,
    zugangscodes: codes,
    dnsFragen: async (bytes) => { a.reihenfolge.push("dns"); return dns(bytes); },
    benutzerAnlegen: async (n) => {
      a.reihenfolge.push("zugang");
      if (vorhanden) return { vorhanden: true };
      a.angelegt.push(n);
      return { id: `u-${n.email}` };
    },
    mailSenden: async (email) => { if (mailFehler) throw new Error(mailFehler); a.mails.push(email); },
    benutzerVonToken: async (t) => (t === "gut.es-token_1" ? nutzer : null),
    hatFirma: async () => (typeof firma === "function" ? firma() : firma),
    alsGestartetMerken: async (id) => { a.gestartet.push(id); },
    benutzerLoeschen: async (id) => { a.geloeschteNutzer.push(id); },
    hochladen: async (pfad, bytes, typ) => { a.hochgeladen.push(pfad); a.typen[pfad] = typ; },
    dateienLoeschen: async (p) => { a.geloeschteDateien.push(...p); },
    sha256: sha,
    ipHash: async (ip) => `hmac-${ip.length}`,
    aufraeumenErlaubt: async (s) => s === GEHEIM, // wie demo_aufraeumen_erlaubt in der Datenbank
  });
  return a;
}
const gut = { code: "muster-2345", vorname: "Mia", email: "Mia@Example.com ", passwort: "Blaue-Lampe-47", firma: "Muster Studios", website: "",
  aufgabe: loesen("mia@example.com") };

test("Eingaben werden geprüft", () => {
  const feld = (d) => eingabeProblem({ ...gut, ...d })?.feld ?? null;
  assert.equal(feld({}), null);
  assert.equal(feld({ vorname: " " }), "vorname");
  assert.equal(feld({ email: "kein-at" }), "email");
  assert.equal(feld({ passwort: "kurz" }), "passwort");
  assert.equal(feld({ passwort: "passwort123" }), "passwort");
  assert.equal(feld({ passwort: "mia1990-1990" }), "passwort", "Vorname als Kern");
  assert.equal(feld({ passwort: "ab7" + "ä".repeat(35) }), "passwort", "72 Bytes, nicht Zeichen");
  assert.equal(feld({ firma: "x".repeat(81) }), "firma");
});

test("E-Mail-Adresse: strenge Form, Umlaut-Domain, keine IP und kein Name ohne Punkt", () => {
  for (const [email, domain] of [["mia@example.com", "example.com"], ["m.i+a@mail.example.at", "mail.example.at"],
    ["mia@müller.at", "xn--mller-kva.at"], ["mia@BEISPIEL.AT", "beispiel.at"]]) assert.equal(emailDomain(email), domain, email);
  for (const email of ["", "mia", "mia@", "@example.com", "a@b@example.com", "mia@localhost", "mia@127.0.0.1", "mia@1.2", "mia@0x7f.1", "mia@[::1]",
    "mia@[127.0.0.1]", "mia@example.com/x", "mia@example.com:80", "mia@example.com?x", "mia@example..com", "mia@.example.com", "mia@example.com.",
    "mia@-x.at", ".mia@example.com", "mia.@example.com", "mi..a@example.com", "mi a@example.com", "mia@exa mple.com", "mia@example.123",
    `${"x".repeat(65)}@example.com`, `mia@${"x".repeat(64)}.at`, "mia@user:pw@example.com"]) assert.equal(emailDomain(email), null, email);
});

test("DNS-Frage: genau die Bytes nach RFC 1035", () => {
  assert.deepEqual([...dnsFrage("ab.at", 15)], [0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 2, 97, 98, 2, 97, 116, 0, 0, 15, 0, 1]);
  assert.deepEqual([...dnsFrage("ab.at", 28)].slice(-4), [0, 28, 0, 1]);
});

test("DNS-Antwort: Einträge lesen, Unvollständiges ablehnen", () => {
  const f = dnsFrage("ab.at", 15);
  const voll = antwort(f, 0, [MX, { typ: 5, daten: [0] }]);
  const a = dnsAntwort(voll);
  assert.equal(a.code, 0);
  assert.deepEqual(a.eintraege.map((e) => [e.typ, [...e.daten]]), [[15, MX.daten], [5, [0]]]);
  assert.equal(dnsAntwort(antwort(f, 3)).code, 3);
  for (let n = 0; n < voll.length; n++) assert.throws(() => dnsAntwort(voll.subarray(0, n)), undefined, `nach ${n} Bytes abgeschnitten`);
  assert.throws(() => dnsAntwort(f), /Keine DNS-Antwort/, "eine Frage ist keine Antwort");
});

test("Domain: abgelehnt nur, wenn sicher keine Mails ankommen", async () => {
  const je = (mx, a, aaaa) => (f) => ({ 15: mx, 1: a, 28: aaaa })[typVon(f)](f);
  const leer = (f) => antwort(f, 0);
  const nichts = (f) => antwort(f, 3);
  const kaputt = () => { throw new Error("weg"); };
  const NULL_MX = { typ: 15, daten: [0, 0, 0] };
  const faelle = [
    ["MX", MIT_MX, true], ["Domain gibt es nicht", nichts, false],
    ["Null-MX", (f) => antwort(f, 0, [NULL_MX]), false],
    ["Null-MX neben echtem MX", (f) => antwort(f, 0, [NULL_MX, MX]), true],
    ["kein MX, aber A", je(leer, (f) => antwort(f, 0, [{ typ: 1, daten: [1, 2, 3, 4] }]), leer), true],
    ["kein MX, aber AAAA", je(leer, leer, (f) => antwort(f, 0, [{ typ: 28, daten: Array(16).fill(1) }])), true],
    ["weder MX noch Adresse", leer, false],
    ["nur Umleitung (CNAME) ohne Adresse", (f) => antwort(f, 0, [{ typ: 5, daten: [0] }]), false],
    ["Dienst weg", kaputt, true], ["Dienst gestört (SERVFAIL)", (f) => antwort(f, 2), true],
    ["Unsinn", () => new Uint8Array(5), true],
    ["Adressfrage gestört", je(leer, leer, kaputt), true], ["Adressfrage SERVFAIL", je(leer, leer, (f) => antwort(f, 2)), true],
  ];
  for (const [name, dns, ok] of faelle) assert.equal(await domainNimmtMails("ab.at", async (f) => dns(f)), ok, name);
});

test("Domain: nach 3 Sekunden ohne Antwort geht es weiter", async () => {
  const start = Date.now();
  const wach = setTimeout(() => {}, 10000);
  assert.equal(await domainNimmtMails("ab.at", (_f, frist) => new Promise((_, nein) => frist.addEventListener("abort", () => nein(frist.reason)))), true);
  clearTimeout(wach);
  assert.ok(Date.now() - start < 4500);
});

test("Demo anlegen: Reihenfolge der Prüfungen", async () => {
  const a = abhFuer();
  await bearbeiten({ daten: gut, ip: "x" }, a);
  assert.deepEqual(a.reihenfolge.slice(0, 4), ["dns", "demo_platz_reservieren", "zugang", "demo_firma_anlegen"]);
  const b = abhFuer({ dns: (f) => antwort(f, 3) });
  const r = await bearbeiten({ daten: gut, ip: "x" }, b);
  assert.equal(r.status, 400);
  assert.equal(r.body.feld, "email");
  assert.match(r.body.meldung, /nach dem @/);
  assert.deepEqual(b.reihenfolge, ["dns"], "kein Platz verbraucht, kein Zugang");
  const c = abhFuer();
  await bearbeiten({ daten: { ...gut, aufgabe: undefined }, ip: "x" }, c);
  assert.deepEqual(c.reihenfolge, [], "ohne Rechenaufgabe keine DNS-Frage");
});

test("Zugangscode: ohne richtigen Code passiert nichts", async () => {
  const mit = async (code, codes) => {
    const a = abhFuer(codes ? { codes } : {});
    const r = await bearbeiten({ daten: { ...gut, code }, ip: "x" }, a);
    return { r, a };
  };
  for (const code of [undefined, "", " - ", "FALSCH2345", "MUSTER234", { a: 1 }, ["MUSTER2345", "x"]]) {
    const { r, a } = await mit(code);
    assert.deepEqual([r.status, r.body.feld, a.reihenfolge], [400, "code", []], String(code));
  }
  for (const code of ["MUSTER2345", " muster 2345 "]) assert.equal((await mit(code)).r.status, 200, code);
  assert.equal((await mit("zweiter-code", codesLesen("MUSTER-2345, Zweiter-Code"))).r.status, 200, "mehrere Codes");
  const { r, a } = await mit("MUSTER2345", []);
  assert.deepEqual([r.status, a.reihenfolge], [400, []], "kein Code hinterlegt: keine Demo");
  assert.match(r.body.meldung, /melde dich bei uns/);
  const ohneAufgabe = await bearbeiten({ daten: { ...gut, code: "FALSCH2345", aufgabe: undefined }, ip: "x" }, abhFuer());
  assert.equal(ohneAufgabe.body.feld, undefined, "Rechenaufgabe vor dem Code: Raten kostet Zeit");
  assert.deepEqual(codesLesen(" muster-2345 ,kurz,,"), ["MUSTER2345"]);
  assert.deepEqual(codesLesen(undefined), []);
});

test("Status sagt, ob der Mail-Versand an ist", async () => {
  assert.deepEqual(await bearbeiten({ daten: { aktion: "status" } }, abhFuer()), { status: 200, body: { mail: false } });
  assert.deepEqual(await bearbeiten({ daten: { aktion: "status" } }, abhFuer({ mail: true })), { status: 200, body: { mail: true } });
});

const ANTWORT_MAIL = { status: 200, body: { ok: true, bestaetigung: true } };

test("Mail-Versand an: Zugang unbestätigt, Mail, noch keine Firma", async () => {
  const a = abhFuer({ mail: true });
  assert.deepEqual(await bearbeiten({ daten: gut, ip: "x" }, a), ANTWORT_MAIL);
  assert.equal(a.angelegt[0].bestaetigt, false);
  assert.equal(a.angelegt[0].firma, "Muster Studios");
  assert.deepEqual(a.mails, ["mia@example.com"]);
  assert.ok(!a.reihenfolge.includes("demo_firma_anlegen"));
  const aus = abhFuer();
  await bearbeiten({ daten: gut, ip: "x" }, aus);
  assert.equal(aus.angelegt[0].bestaetigt, true);
  assert.deepEqual(aus.mails, []);
});

test("Mail-Versand an, Adresse schon bestätigt: gleiche Antwort, keine Mail", async () => {
  const a = abhFuer({ mail: true, vorhanden: true });
  assert.deepEqual(await bearbeiten({ daten: gut, ip: "x" }, a), ANTWORT_MAIL);
  assert.deepEqual([a.mails, a.angelegt, a.geloeschteNutzer], [[], [], []]);
});

test("Adresse nur unbestätigt vorhanden: alter Zugang weg, neu anlegen", async () => {
  const a = abhFuer({ mail: true, vorhanden: true, unbestaetigt: true });
  assert.deepEqual(await bearbeiten({ daten: gut, ip: "x" }, a), ANTWORT_MAIL);
  assert.deepEqual(a.aufrufe.find(([n]) => n === "demo_unbestaetigt_loeschen")[1], { p_email: "mia@example.com" });
  assert.equal(a.angelegt.length, 1);
  assert.deepEqual(a.mails, ["mia@example.com"]);
});

test("Umlaut-Domain: Aufgabe zur gesendeten Adresse, Supabase bekommt die Form mit xn--; Passwort einheitlich", async () => {
  for (const email of ["mia@müller.at", "mia@xn--mller-kva.at"]) {
    const a = abhFuer({ mail: true, vorhanden: true, unbestaetigt: true });
    const r = await bearbeiten({ daten: { ...gut, email, passwort: "Bla\u0308ue-Lampe-47", aufgabe: loesen(email) }, ip: "x" }, a);
    assert.deepEqual(r, ANTWORT_MAIL);
    assert.equal(a.angelegt[0].email, "mia@xn--mller-kva.at");
    assert.equal(a.angelegt[0].passwort, "Bl\u00e4ue-Lampe-47");
    assert.deepEqual(a.mails, ["mia@xn--mller-kva.at"]);
    assert.deepEqual(a.aufrufe.find(([n]) => n === "demo_unbestaetigt_loeschen")[1], { p_email: "mia@xn--mller-kva.at" });
  }
});

test("Mail lässt sich nicht verschicken: Zugang wieder weg, verständliche Meldung", async () => {
  const a = abhFuer({ mail: true, mailFehler: "SMTP geheim.example" });
  const r = await bearbeiten({ daten: gut, ip: "x" }, a);
  assert.equal(r.status, 400);
  assert.match(r.body.meldung, /Bestätigungs-Mail konnte gerade nicht/);
  assert.ok(!r.body.meldung.includes("SMTP"));
  assert.deepEqual(a.geloeschteNutzer, ["u-mia@example.com"]);
});

const NUTZER = { id: "u1", email_confirmed_at: "2026-12-23T10:00:00Z", app_metadata: { demo: true }, user_metadata: { firma: "Muster Studios" } };
const starten = (a, authorization = "Bearer gut.es-token_1", daten = {}) => bearbeiten({ daten: { aktion: "starten", ...daten }, ip: "x", authorization }, a);

test("Starten: bestätigter Demo-Zugang bekommt seine Firma", async () => {
  const a = abhFuer({ mail: true, nutzer: NUTZER });
  const r = await starten(a, undefined, { p_user: "fremd", id: "fremd", firma: "fremd" });
  assert.deepEqual(r, { status: 200, body: { ok: true, organisation_id: "org1" } });
  assert.deepEqual(a.aufrufe.find(([n]) => n === "demo_firma_anlegen")[1], { p_user: "u1", p_firma: "Muster Studios" }, "nur das Token zählt, nicht der Inhalt");
  assert.deepEqual(a.gestartet, ["u1"]);
});

test("Starten: nur mit gültigem Token, bestätigter E-Mail und Demo-Merkmal vom Server", async () => {
  for (const [nutzer, kopf, status] of [
    [NUTZER, null, 401], [NUTZER, "", 401], [NUTZER, "Bearer falsch", 401], [NUTZER, "gut.es-token_1", 401],
    [{ ...NUTZER, email_confirmed_at: null }, undefined, 403],
    [{ ...NUTZER, app_metadata: {}, user_metadata: { demo: true } }, undefined, 403],
    [{ ...NUTZER, app_metadata: { demo: "true" } }, undefined, 403],
    [{ ...NUTZER, app_metadata: { demo: true, demo_gestartet: true } }, undefined, 403],
  ]) {
    const a = abhFuer({ nutzer });
    const r = await bearbeiten({ daten: { aktion: "starten" }, authorization: kopf === undefined ? "Bearer gut.es-token_1" : kopf }, a);
    assert.equal(r.status, status, `${kopf} ${JSON.stringify(nutzer.app_metadata)}`);
    assert.equal(a.aufrufe.length, 0);
  }
});

test("Starten: Firma gibt es schon oder entsteht gerade im anderen Tab → ok", async () => {
  const a = abhFuer({ nutzer: { ...NUTZER, app_metadata: { demo: true, demo_gestartet: true } }, firma: true });
  assert.deepEqual(await starten(a), { status: 200, body: { ok: true } });
  assert.equal(a.aufrufe.length, 0);
  let gefragt = 0;
  const b = abhFuer({ nutzer: NUTZER, dbFehler: "Dieser Zugang gehört schon zu einer Firma.", firma: () => gefragt++ > 0 });
  assert.deepEqual(await starten(b), { status: 200, body: { ok: true } });
});

test("Starten scheitert: bestätigter Zugang bleibt stehen", async () => {
  const a = abhFuer({ nutzer: NUTZER, dbFehler: "interner Text" });
  const r = await starten(a);
  assert.equal(r.status, 500);
  assert.match(r.body.meldung, /noch einmal/);
  assert.ok(!r.body.meldung.includes("intern"));
  assert.deepEqual([a.geloeschteNutzer, a.gestartet], [[], []]);
});

test("Starten: Firmenname aus user_metadata wird gekürzt und bereinigt", async () => {
  for (const [firma, soll] of [["x".repeat(500), "x".repeat(80)], [{ a: 1 }, ""], [undefined, ""], [" A\n\u0000B ", "A  B"]]) {
    const a = abhFuer({ nutzer: { ...NUTZER, user_metadata: { firma } } });
    await starten(a);
    assert.equal(a.aufrufe.find(([n]) => n === "demo_firma_anlegen")[1].p_firma, soll);
  }
});

test("Demo anlegen: Zugang, Firma, Anmeldebestätigungen", async () => {
  const a = abhFuer();
  const r = await bearbeiten({ daten: gut, ip: "1.2.3.4" }, a);
  assert.equal(r.status, 200);
  assert.equal(r.body.organisation_id, "org1");
  const anlegen = a.aufrufe.find(([n]) => n === "demo_firma_anlegen")[1];
  assert.equal(anlegen.p_user, "u-mia@example.com", "E-Mail klein und ohne Leerzeichen");
  assert.equal(anlegen.p_firma, "Muster Studios");
  assert.ok(!("p_ip_hash" in anlegen) && !("p_vorname" in anlegen));
  const namen = a.aufrufe.map(([n]) => n);
  assert.ok(namen.indexOf("demo_platz_reservieren") < namen.indexOf("demo_firma_anlegen"));
  assert.equal(a.aufrufe.find(([n]) => n === "demo_platz_reservieren")[1].p_ip_hash, "hmac-7", "Adresse nur als geheimer Hash");
  assert.ok(!JSON.stringify(a.aufrufe).includes("1.2.3.4"), "Adresse nie im Klartext");
  assert.deepEqual(a.hochgeladen, ["org1/dv1/anmeldung/anmeldebestaetigung-demo.pdf", "org1/dv2/anmeldung/anmeldebestaetigung-demo.pdf"]);
  const eintragen = a.aufrufe.find(([n]) => n === "demo_anmeldungen_eintragen")[1];
  assert.deepEqual(eintragen.p_dienstverhaeltnisse, ["dv1", "dv2"]);
  assert.equal(eintragen.p_groesse, demoPdf().length);
});

test("E-Mail schon vergeben → freundliche Meldung, keine Firma", async () => {
  const a = abhFuer({ vorhanden: true });
  const r = await bearbeiten({ daten: gut, ip: "x" }, a);
  assert.equal(r.status, 400);
  assert.match(r.body.meldung, /schon einen Zugang/);
  assert.ok(!a.aufrufe.some(([n]) => n === "demo_firma_anlegen"));
});

test("Tageslimit erreicht → Meldung, und es entsteht gar kein Zugang", async () => {
  let angelegt = 0;
  const a = abhFuer({ platzFehler: "Heute wurden schon sehr viele Demos angelegt." });
  a.benutzerAnlegen = async () => { angelegt++; return { id: "u" }; };
  const r = await bearbeiten({ daten: gut, ip: "x" }, a);
  assert.equal(r.status, 400);
  assert.match(r.body.meldung, /sehr viele Demos/);
  assert.equal(angelegt, 0);
});

test("Anschluss unbekannt → nur die Gesamtgrenze (Prüfwert null)", async () => {
  const a = abhFuer();
  await bearbeiten({ daten: gut, ip: null }, a);
  assert.equal(a.aufrufe.find(([n]) => n === "demo_platz_reservieren")[1].p_ip_hash, null);
});

test("Firma anlegen scheitert → Zugang wird wieder gelöscht", async () => {
  const a = abhFuer({ dbFehler: "Die Vorlage für Demo-Firmen fehlt." });
  const r = await bearbeiten({ daten: gut, ip: "x" }, a);
  assert.equal(r.status, 400);
  assert.deepEqual(a.geloeschteNutzer, ["u-mia@example.com"]);
});

test("Lockfeld ausgefüllt → abgelehnt, nichts angelegt", async () => {
  const a = abhFuer();
  const r = await bearbeiten({ daten: { ...gut, website: "spam" }, ip: "x" }, a);
  assert.equal(r.status, 400);
  assert.equal(a.aufrufe.length, 0);
});

test("Aufräumen: Dateien zuerst, Zugänge löscht die Datenbank; ein Antrag löst kein Aufräumen aus", async () => {
  const a = abhFuer({ abgelaufen: [{ organisation_id: "alt", benutzer: ["u-alt"], dateien: ["alt/dv/anmeldung/a.pdf"] }] });
  await bearbeiten({ daten: gut, ip: "x" }, a);
  assert.ok(!a.aufrufe.some(([n]) => n === "demo_abgelaufen"), "Anträge (auch massenhafte) räumen nicht auf");
  await bearbeiten({ daten: { aktion: "aufraeumen" }, schluessel: GEHEIM }, a);
  assert.deepEqual(a.geloeschteDateien, ["alt/dv/anmeldung/a.pdf"]);
  assert.ok(a.aufrufe.some(([n, p]) => n === "demo_loeschen" && p.p_org === "alt"));
});

test("Aufräumen nur mit dem geheimen Wert des Zeitplans", async () => {
  for (const schluessel of [undefined, "", "falsch", GEHEIM.replace(/.$/, "x"), "b".repeat(64)]) {
    const a = abhFuer({ abgelaufen: [{ organisation_id: "alt", dateien: [] }] });
    const r = await bearbeiten({ daten: { aktion: "aufraeumen" }, schluessel }, a);
    assert.equal(r.status, 403);
    assert.equal(a.aufrufe.length, 0);
  }
  const ohne = abhFuer();
  let gefragt = 0;
  ohne.aufraeumenErlaubt = async () => { gefragt++; return true; };
  assert.equal((await bearbeiten({ daten: { aktion: "aufraeumen" }, schluessel: "" }, ohne)).status, 403, "ohne Wert nie");
  assert.equal(gefragt, 0, "leerer Wert wird gar nicht erst geprüft");
  assert.equal((await bearbeiten({ daten: { aktion: "aufraeumen" }, schluessel: "kurz" }, ohne)).status, 403);
  assert.equal(gefragt, 0, "falsche Form wird gar nicht erst geprüft");
});

test("Aufräumen: viele Dateien in Paketen zu 1000", async () => {
  const dateien = Array.from({ length: 2500 }, (_, i) => `alt/${i}`);
  const a = abhFuer({ abgelaufen: [{ organisation_id: "alt", dateien }] });
  const pakete = [];
  a.dateienLoeschen = async (p) => { pakete.push(p.length); };
  const r = await bearbeiten({ daten: { aktion: "aufraeumen" }, schluessel: GEHEIM }, a);
  assert.deepEqual(pakete, [1000, 1000, 500]);
  assert.deepEqual(r.body, { geloescht: 1 });
});

test("Stündliches Aufräumen: ein Fehler hält die anderen nicht auf", async () => {
  const a = abhFuer({ abgelaufen: [{ organisation_id: "kaputt", dateien: ["k/1"] }, { organisation_id: "alt", dateien: [] }] });
  a.dateienLoeschen = async () => { throw new Error("Speicher weg"); };
  const r = await bearbeiten({ daten: { aktion: "aufraeumen" }, schluessel: GEHEIM }, a);
  assert.deepEqual(r.body, { geloescht: 1 });
  assert.ok(!a.aufrufe.some(([n, p]) => n === "demo_loeschen" && p.p_org === "kaputt"), "Daten bleiben, bis die Dateien weg sind");
});

test("Rechenaufgabe: fehlt, falsch oder zu alt → abgelehnt", async () => {
  for (const aufgabe of [undefined, { zeit: Date.now(), nonce: "1" }, loesen("mia@example.com", Date.now() - 11 * 60 * 1000),
    loesen("andere@example.com")]) {
    const a = abhFuer();
    const r = await bearbeiten({ daten: { ...gut, aufgabe }, ip: "x" }, a);
    assert.equal(r.status, 400);
    assert.match(r.body.meldung, /Sicherheitsprüfung/);
    assert.ok(!a.aufrufe.some(([n]) => n === "demo_firma_anlegen"));
  }
  assert.ok(await aufgabePruefen("mia@example.com", loesen("mia@example.com"), sha));
  assert.equal(nullBits("000f"), 12);
  assert.equal(nullBits("8000"), 0);
});

test("Demo-PDF ist eine gültige kleine PDF", () => {
  const t = new TextDecoder().decode(demoPdf());
  assert.ok(t.startsWith("%PDF-1.4") && t.trimEnd().endsWith("%%EOF"));
  const xref = Number(t.match(/startxref\n(\d+)/)[1]);
  assert.equal(t.slice(xref, xref + 4), "xref", "Verweistabelle steht an der angegebenen Stelle");
  assert.ok(t.includes("DEMO"));
});

// Plan wie demo_akten_plan (Migration 050): ein Dienstverhältnis mit allen Arten
const PLAN = [
  { dienstverhaeltnis_id: "dv1", art: "dienstzettel", pfad: "org1/dv1/vereinbarung/dienstzettel-demo.pdf", titel: "Dienstzettel",
    name: "Ivana Kovačević", datum: "2025-04-21", ergebnis: "unterschrieben" },
  { dienstverhaeltnis_id: "dv1", art: "onboarding", unterlage_id: "u1", pfad: "org1/dv1/onboarding/u1-demo.pdf", titel: "Bildaufnahme",
    name: "Ivana Kovačević", datum: "2025-04-21", ergebnis: "abgelehnt" },
  { dienstverhaeltnis_id: "dv1", art: "unterschrift_mitarbeiter", pfad: "org1/dv1/unterschrift/mitarbeiter-demo.png", name: "Ivana Kovačević" },
  { dienstverhaeltnis_id: "dv1", art: "unterschrift_arbeitgeber", pfad: "org1/dv1/unterschrift/arbeitgeber-demo.png", name: "Ivana Kovačević" },
];

test("Demo anlegen: fertige Akten für alle, die schon arbeiten", async () => {
  const a = abhFuer({ plan: PLAN });
  const r = await bearbeiten({ daten: gut, ip: "x" }, a);
  assert.equal(r.status, 200);
  for (const z of PLAN) assert.ok(a.hochgeladen.includes(z.pfad), `abgelegt: ${z.pfad}`);
  assert.equal(a.typen["org1/dv1/unterschrift/mitarbeiter-demo.png"], "image/png");
  assert.equal(a.typen["org1/dv1/onboarding/u1-demo.pdf"], "application/pdf");
  const namen = a.aufrufe.map(([n]) => n);
  assert.ok(namen.indexOf("demo_anmeldungen_eintragen") < namen.indexOf("demo_akten_plan"), "erst die Anmeldungen, dann die Akten");
  const eintragen = a.aufrufe.find(([n]) => n === "demo_akten_eintragen")[1];
  assert.equal(eintragen.p_org, "org1");
  assert.equal(eintragen.p_dateien.length, 4);
  const png = eintragen.p_dateien.find((d) => d.pfad.endsWith("mitarbeiter-demo.png"));
  assert.equal(png.hash, await sha(demoPng("mitarbeiter")));
  assert.equal(png.groesse, demoPng("mitarbeiter").length);
  assert.ok(eintragen.p_dateien.every((d) => /^[0-9a-f]{64}$/.test(d.hash) && d.groesse > 0));
});

test("Fertige Akten: fehlt die Datenbank-Änderung, bleibt die Demo benutzbar", async () => {
  const a = abhFuer({ planFehler: "Could not find the function public.demo_akten_plan" });
  const meldungen = [];
  a.log = (t) => meldungen.push(t);
  const r = await bearbeiten({ daten: gut, ip: "x" }, a);
  assert.equal(r.status, 200);
  assert.ok(!a.aufrufe.some(([n]) => n === "demo_akten_eintragen"));
  assert.match(meldungen.join(" "), /nicht vorbereitet/);
});

test("Fertige Akten: eine Datei scheitert → nur die abgelegten werden gemeldet; Eintragen scheitert → Demo trotzdem da", async () => {
  const a = abhFuer({ plan: PLAN });
  a.hochladen = async (pfad) => { if (pfad.endsWith("arbeitgeber-demo.png")) throw new Error("voll"); a.hochgeladen.push(pfad); };
  await bearbeiten({ daten: gut, ip: "x" }, a);
  const eintragen = a.aufrufe.find(([n]) => n === "demo_akten_eintragen")[1];
  assert.deepEqual(eintragen.p_dateien.map((d) => d.pfad).sort(), PLAN.map((z) => z.pfad).filter((p) => !p.endsWith("arbeitgeber-demo.png")).sort());

  const b = abhFuer({ plan: PLAN });
  const rpc = b.rpcAlsDienst;
  b.rpcAlsDienst = async (name, p) => { if (name === "demo_akten_eintragen") throw new Meldung("kaputt"); return rpc(name, p); };
  const r = await bearbeiten({ daten: gut, ip: "x" }, b);
  assert.equal(r.status, 200);
  assert.equal(r.body.organisation_id, "org1");
});

test("Fertige Akten: höchstens 8 Dateien gleichzeitig", async () => {
  const plan = Array.from({ length: 40 }, (_, i) => ({ art: "onboarding", pfad: `org1/dv${i}/onboarding/u-demo.pdf`, titel: "X" }));
  const a = abhFuer({ plan });
  let laufend = 0, hoechst = 0;
  a.hochladen = async () => { laufend++; hoechst = Math.max(hoechst, laufend); await new Promise((f) => setTimeout(f, 2)); laufend--; };
  assert.equal(await aktenFertigstellen("org1", a), 40);
  assert.ok(hoechst > 1 && hoechst <= 8, `gleichzeitig: ${hoechst}`);
});

test("Demo-Unterschrift ist ein gültiges kleines PNG", () => {
  const png = demoPng("arbeitgeber");
  assert.deepEqual([...png.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
  const sicht = new DataView(png.buffer, png.byteOffset);
  let i = 8; const bloecke = {};
  while (i < png.length) {
    const laenge = sicht.getUint32(i);
    const typ = new TextDecoder().decode(png.subarray(i + 4, i + 8));
    assert.equal(sicht.getUint32(i + 8 + laenge), crc32(png.subarray(i + 4, i + 8 + laenge)), `Prüfsumme ${typ}`);
    bloecke[typ] = png.subarray(i + 8, i + 8 + laenge);
    i += 12 + laenge;
  }
  assert.deepEqual(Object.keys(bloecke), ["IHDR", "PLTE", "tRNS", "IDAT", "IEND"]);
  const kopf = new DataView(bloecke.IHDR.buffer, bloecke.IHDR.byteOffset);
  assert.equal(kopf.getUint32(0), 240);
  assert.equal(kopf.getUint32(4), 80);
  const roh = inflateSync(bloecke.IDAT);
  assert.equal(roh.length, 80 * (1 + 240 / 8), "Bilddaten vollständig");
  assert.ok(roh.some((b, j) => j % 31 !== 0 && b !== 0), "es ist eine Linie zu sehen");
  assert.notDeepEqual(demoPng("mitarbeiter"), png, "Mitarbeiter und Arbeitgeber unterscheiden sich");
  assert.ok(png.length < 4000, "klein");
});

test("Akten-PDF: als DEMO beschriftet, Umlaute und Klammern sicher", () => {
  const t = new TextDecoder().decode(aktenPdf(PLAN[1]));
  assert.ok(t.includes("(Bildaufnahme \\(DEMO\\)) Tj"));
  assert.ok(t.includes("Ivana Kovacevic"));
  assert.ok(t.includes("21.04.2025"));
  assert.ok(t.includes("abgelehnt"));
  assert.ok(new TextDecoder().decode(aktenPdf(PLAN[0])).includes("Mitarbeiter/in und Arbeitgeber"));
  // Jede Seite trägt „DEMO, erfunden“: Die Demo-PDFs haben genau eine Seite, darauf der feste Vermerk unten
  for (const pdf of [aktenPdf(PLAN[0]), aktenPdf(PLAN[1]), demoPdf()]) {
    const inhalt = new TextDecoder().decode(pdf);
    assert.equal((inhalt.match(/\/Type \/Page\b/g) || []).length, 1, "genau eine Seite");
    assert.ok(inhalt.includes("/Count 1"));
    assert.ok(inhalt.includes("(DEMO, erfunden - keine echten Personen, Unterschriften oder Unterlagen) Tj"), "Vermerk auf der Seite");
  }
  assert.equal(pdfText("Größe (ä) \\ Yılmaz"), "Groesse \\(ae\\) \\\\ Yilmaz");
  assert.ok(!/[^\x00-\x7f]/.test(t), "nur ASCII");
  const xref = Number(t.match(/startxref\n(\d+)/)[1]);
  assert.equal(t.slice(xref, xref + 4), "xref");
});
