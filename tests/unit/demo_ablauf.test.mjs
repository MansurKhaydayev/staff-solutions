import { test } from "node:test";

const GEHEIM = "a".repeat(64); // Form wie der Vault-Wert: 64 Hex-Zeichen
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { bearbeiten, eingabePruefen, demoPdf, aufgabePruefen, nullBits, SCHWIERIGKEIT, Meldung } from "../../supabase/functions/demo/ablauf.js";

const sha = async (b) => createHash("sha256").update(b).digest("hex");
// Rechenaufgabe lösen wie der Browser
function loesen(email, zeit = Date.now()) {
  for (let n = 0; ; n++) {
    if (nullBits(createHash("sha256").update(`${email}|${zeit}|${n}`).digest("hex")) >= SCHWIERIGKEIT) return { zeit, nonce: String(n) };
  }
}

// Nachgebaute Abhängigkeiten: merken sich jeden Aufruf
function abhFuer({ vorhanden = false, dbFehler = null, platzFehler = null, abgelaufen = [] } = {}) {
  const a = { aufrufe: [], hochgeladen: [], geloeschteNutzer: [], geloeschteDateien: [] };
  Object.assign(a, {
    rpcAlsDienst: async (name, p) => {
      a.aufrufe.push([name, p]);
      if (name === "demo_abgelaufen") return abgelaufen;
      if (name === "demo_platz_reservieren" && platzFehler) throw new Meldung(platzFehler); // wie rpcAlsDienst
      if (name === "demo_firma_anlegen") {
        if (dbFehler) throw new Error(dbFehler);
        return [{ organisation_id: "org1", angemeldet: ["dv1", "dv2"] }];
      }
      return null;
    },
    benutzerAnlegen: async (email) => (vorhanden ? { vorhanden: true } : { id: `u-${email}` }),
    benutzerLoeschen: async (id) => { a.geloeschteNutzer.push(id); },
    hochladen: async (pfad) => { a.hochgeladen.push(pfad); },
    dateienLoeschen: async (p) => { a.geloeschteDateien.push(...p); },
    sha256: sha,
    ipHash: async (ip) => `hmac-${ip.length}`,
    aufraeumenErlaubt: async (s) => s === GEHEIM, // wie demo_aufraeumen_erlaubt in der Datenbank
  });
  return a;
}
const gut = { vorname: "Mia", email: "Mia@Example.com ", passwort: "geheim123", firma: "Muster Studios", website: "",
  aufgabe: loesen("mia@example.com") };

test("Eingaben werden geprüft", () => {
  assert.equal(eingabePruefen(gut), null);
  assert.match(eingabePruefen({ ...gut, vorname: " " }), /Vornamen/);
  assert.match(eingabePruefen({ ...gut, email: "kein-at" }), /E-Mail/);
  assert.match(eingabePruefen({ ...gut, passwort: "kurz" }), /8 bis 72 Zeichen/);
  assert.match(eingabePruefen({ ...gut, passwort: "x".repeat(73) }), /8 bis 72 Zeichen/);
  assert.match(eingabePruefen({ ...gut, passwort: "ä".repeat(40) }), /8 bis 72 Zeichen/, "72 Bytes, nicht Zeichen");
  assert.equal(eingabePruefen({ ...gut, passwort: "x".repeat(72) }), null);
  assert.match(eingabePruefen({ ...gut, firma: "x".repeat(81) }), /zu lang/);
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
