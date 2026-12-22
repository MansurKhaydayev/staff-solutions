// Edge Function „demo“: legt von der öffentlichen Startseite aus eine Demo-Firma für 7 Tage an
// und löscht abgelaufene Demos. Ohne Anmeldung aufrufbar (verify_jwt = false), darum prüft sie selbst:
// Eingaben, Lockfeld für Programme, Rechenaufgabe im Browser, Höchstzahl pro Tag und pro Anschluss (in der Datenbank).
// Das Aufräumen braucht den geheimen Wert aus dem Vault „demo_aufraeumen“ (Kopfzeile x-demo-aufraeumen),
// geprüft von der Datenbank (Migration 049).
// Nach dem Anlegen bekommen alle, die schon arbeiten, eine fertige Akte (Migration 050: demo_akten_plan,
// demo_akten_eintragen; Dateien legt diese Funktion im Speicher ab). Fehlt 050 noch, läuft die Demo wie vorher.
// Beim Hochladen verify_jwt = false setzen (Besucher haben noch keinen Zugang), siehe Handbuch 11d.
// Die Schlüssel kommen nur aus Deno.env – nie aus dem Code.
import { bearbeiten, Meldung } from "./ablauf.js";

const URL_ = Deno.env.get("SUPABASE_URL")!;
const DIENST = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
// Freiwilliges Geheimnis: DEMO_HMAC_SCHLUESSEL – nur für den Prüfwert der Adresse; fehlt er, wird der Dienst-Schlüssel genommen
const HMAC = Deno.env.get("DEMO_HMAC_SCHLUESSEL") || DIENST;
const BUCKET = "personalakte";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const dienstKopf = { apikey: DIENST, Authorization: `Bearer ${DIENST}` };

async function rpcAlsDienst(name: string, params: unknown) {
  const r = await fetch(`${URL_}/rest/v1/rpc/${name}`, {
    method: "POST", headers: { ...dienstKopf, "Content-Type": "application/json" }, body: JSON.stringify(params),
  });
  const text = await r.text();
  const daten = text ? JSON.parse(text) : null;
  if (!r.ok) throw new Meldung(daten?.message || "Die Datenbank hat die Anfrage abgelehnt.");
  return daten;
}

const abh = {
  rpcAlsDienst,
  // Fehler der Datenbank nie nach außen geben: im Zweifel „nicht erlaubt“
  aufraeumenErlaubt: async (schluessel: string) => {
    try { return (await rpcAlsDienst("demo_aufraeumen_erlaubt", { p_schluessel: schluessel })) === true; }
    catch (e) { console.error(`Aufräum-Prüfung: ${(e as Error).message}`); return false; }
  },
  benutzerAnlegen: async (email: string, passwort: string, vorname: string) => {
    const r = await fetch(`${URL_}/auth/v1/admin/users`, {
      method: "POST", headers: { ...dienstKopf, "Content-Type": "application/json" },
      // app_metadata kann nur der Dienst-Schlüssel setzen: daran erkennt das Aufräumen Demo-Zugänge
      body: JSON.stringify({ email, password: passwort, email_confirm: true, user_metadata: { vorname }, app_metadata: { demo: true } }),
    });
    const d = await r.json().catch(() => null);
    if (r.status === 422 && /already|exists|registered/i.test(JSON.stringify(d))) return { vorhanden: true };
    if (!r.ok) throw new Meldung(d?.msg || d?.message || "Der Zugang konnte nicht angelegt werden.");
    return { id: d.id };
  },
  // Adresse nur als HMAC mit geheimem Schlüssel und Tagesdatum: nicht zurückrechenbar, nicht über Tage verknüpfbar
  ipHash: async (ip: string) => {
    const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(HMAC), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    const tag = new Date().toISOString().slice(0, 10);
    const s = await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(`${tag}|${ip}`));
    return Array.from(new Uint8Array(s), (b) => b.toString(16).padStart(2, "0")).join("");
  },
  benutzerLoeschen: async (id: string) => {
    const r = await fetch(`${URL_}/auth/v1/admin/users/${id}`, { method: "DELETE", headers: dienstKopf });
    if (!r.ok && r.status !== 404) throw new Error(`Zugang nicht gelöscht (${r.status})`);
  },
  hochladen: async (pfad: string, bytes: Uint8Array, typ: string) => {
    const r = await fetch(`${URL_}/storage/v1/object/${BUCKET}/${pfad.split("/").map(encodeURIComponent).join("/")}`, {
      method: "POST", headers: { ...dienstKopf, "Content-Type": typ, "x-upsert": "false" }, body: bytes,
    });
    if (!r.ok) throw new Error(`Hochladen fehlgeschlagen (${r.status})`);
  },
  dateienLoeschen: async (pfade: string[]) => {
    const r = await fetch(`${URL_}/storage/v1/object/${BUCKET}`, {
      method: "DELETE", headers: { ...dienstKopf, "Content-Type": "application/json" }, body: JSON.stringify({ prefixes: pfade }),
    });
    if (!r.ok) throw new Error(`Dateien nicht gelöscht (${r.status})`);
  },
  sha256: async (bytes: Uint8Array) =>
    Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)), (b) => b.toString(16).padStart(2, "0")).join(""),
  log: (t: string) => console.error(t),
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return new Response("Nur POST", { status: 405, headers: CORS });
  // Echte Adresse: cf-connecting-ip setzt der Vorschalt-Dienst selbst. Bei x-forwarded-for kann der Anfang
  // vom Absender erfunden sein, verlässlich ist nur der letzte, vom Proxy angehängte Eintrag.
  const ip = req.headers.get("cf-connecting-ip")?.trim()
    || (req.headers.get("x-forwarded-for") || "").split(",").map((t) => t.trim()).filter(Boolean).pop() || null;
  let daten = {};
  try { daten = await req.json(); } catch { /* leer */ }
  const schluessel = req.headers.get("x-demo-aufraeumen");
  const { status, body } = await bearbeiten({ daten, ip, schluessel }, abh);
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });
});
