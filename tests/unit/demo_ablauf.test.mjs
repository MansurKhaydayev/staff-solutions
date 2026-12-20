import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { bearbeiten, eingabePruefen, demoPdf } from "../../supabase/functions/demo/ablauf.js";

// Nachgebaute Abhängigkeiten: merken sich jeden Aufruf
function abhFuer({ vorhanden = false, dbFehler = null, abgelaufen = [] } = {}) {
  const a = { aufrufe: [], hochgeladen: [], geloeschteNutzer: [], geloeschteDateien: [] };
  Object.assign(a, {
    rpcAlsDienst: async (name, p) => {
      a.aufrufe.push([name, p]);
      if (name === "demo_abgelaufen") return abgelaufen;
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
    sha256: async (b) => createHash("sha256").update(b).digest("hex"),
  });
  return a;
}
const gut = { vorname: "Mia", email: "Mia@Example.com ", passwort: "geheim123", firma: "Muster Studios", website: "" };

test("Eingaben werden geprüft", () => {
  assert.equal(eingabePruefen(gut), null);
  assert.match(eingabePruefen({ ...gut, vorname: " " }), /Vornamen/);
  assert.match(eingabePruefen({ ...gut, email: "kein-at" }), /E-Mail/);
  assert.match(eingabePruefen({ ...gut, passwort: "kurz" }), /8 Zeichen/);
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
  assert.match(anlegen.p_ip_hash, /^[0-9a-f]{64}$/, "Adresse nur als Hash");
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

test("Datenbank lehnt ab (z. B. Tageslimit) → Zugang wird wieder gelöscht", async () => {
  const a = abhFuer({ dbFehler: "Heute wurden schon sehr viele Demos angelegt." });
  const r = await bearbeiten({ daten: gut, ip: "x" }, a);
  assert.equal(r.status, 400);
  assert.match(r.body.meldung, /sehr viele Demos/);
  assert.deepEqual(a.geloeschteNutzer, ["u-mia@example.com"]);
});

test("Lockfeld ausgefüllt → abgelehnt, nichts angelegt", async () => {
  const a = abhFuer();
  const r = await bearbeiten({ daten: { ...gut, website: "spam" }, ip: "x" }, a);
  assert.equal(r.status, 400);
  assert.equal(a.aufrufe.length, 0);
});

test("Abgelaufene Demos werden beim Anlegen mit aufgeräumt", async () => {
  const a = abhFuer({ abgelaufen: [{ organisation_id: "alt", benutzer: ["u-alt"], dateien: ["alt/dv/anmeldung/a.pdf"] }] });
  await bearbeiten({ daten: gut, ip: "x" }, a);
  assert.deepEqual(a.geloeschteDateien, ["alt/dv/anmeldung/a.pdf"]);
  assert.ok(a.aufrufe.some(([n, p]) => n === "demo_loeschen" && p.p_org === "alt"));
  assert.ok(a.geloeschteNutzer.includes("u-alt"));
});

test("Aufräumen von außen nur mit Dienst-Schlüssel", async () => {
  const a = abhFuer({ abgelaufen: [{ organisation_id: "alt", benutzer: [], dateien: [] }] });
  assert.equal((await bearbeiten({ daten: { aktion: "aufraeumen" }, istDienst: false }, a)).status, 403);
  const r = await bearbeiten({ daten: { aktion: "aufraeumen" }, istDienst: true }, a);
  assert.deepEqual(r.body, { geloescht: 1 });
});

test("Demo-PDF ist eine gültige kleine PDF", () => {
  const t = new TextDecoder().decode(demoPdf());
  assert.ok(t.startsWith("%PDF-1.4") && t.trimEnd().endsWith("%%EOF"));
  const xref = Number(t.match(/startxref\n(\d+)/)[1]);
  assert.equal(t.slice(xref, xref + 4), "xref", "Verweistabelle steht an der angegebenen Stelle");
  assert.ok(t.includes("DEMO"));
});
