// Edge Function „demo“: legt von der öffentlichen Startseite aus eine Demo-Firma für 7 Tage an
// und löscht abgelaufene Demos. Ohne Anmeldung aufrufbar (verify_jwt = false), darum prüft sie selbst:
// Eingaben, Lockfeld für Programme, Rechenaufgabe im Browser, ob die Domain der E-Mail Mails empfangen kann,
// Höchstzahl pro Tag und pro Anschluss (in der Datenbank).
// Aktionen: {} = Demo anlegen, "status" = ist der Mail-Versand an?, "starten" = Demo-Firma nach der bestätigten
// E-Mail anlegen (nur mit dem Token der angemeldeten Person), "aufraeumen" = abgelaufene Demos löschen.
// Neue Demos nur mit Zugangscode: Geheimnis DEMO_ZUGANGSCODE (mehrere mit Komma). Fehlt es, entsteht keine Demo.
// Schalter: Geheimnis MAIL_VERSAND = an → erst E-Mail bestätigen, dann entsteht die Firma. Alles andere = aus.
// Das Aufräumen braucht den geheimen Wert aus dem Vault „demo_aufraeumen“ (Kopfzeile x-demo-aufraeumen),
// geprüft von der Datenbank (Migration 049).
// Nach dem Anlegen bekommen alle, die schon arbeiten, eine fertige Akte (Migration 050: demo_akten_plan,
// demo_akten_eintragen; Dateien legt diese Funktion im Speicher ab). Fehlt 050 noch, läuft die Demo wie vorher.
// Beim Hochladen verify_jwt = false setzen (Besucher haben noch keinen Zugang), siehe Handbuch 11d.
// Die Schlüssel kommen nur aus Deno.env – nie aus dem Code.
import { bearbeiten, codesLesen, Meldung } from "./ablauf.js";

const URL_ = Deno.env.get("SUPABASE_URL")!;
const DIENST = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
// Freiwilliges Geheimnis: DEMO_HMAC_SCHLUESSEL – nur für den Prüfwert der Adresse; fehlt er, wird der Dienst-Schlüssel genommen
const HMAC = Deno.env.get("DEMO_HMAC_SCHLUESSEL") || DIENST;
const MAIL_VERSAND = (Deno.env.get("MAIL_VERSAND") || "").trim().toLowerCase() === "an";
// DNS-Dienst der Stiftung Quad9 (Schweiz), Adresse ohne Sperrliste. Verlangt HTTP/2 (macht fetch von selbst).
const DNS_DIENST = "https://dns10.quad9.net/dns-query";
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
  mailVersand: MAIL_VERSAND,
  zugangscodes: codesLesen(Deno.env.get("DEMO_ZUGANGSCODE")),
  dnsFragen: async (bytes: Uint8Array, frist: AbortSignal) => {
    const r = await fetch(DNS_DIENST, {
      method: "POST", headers: { "Content-Type": "application/dns-message", Accept: "application/dns-message" }, body: bytes, signal: frist,
    });
    if (!r.ok) throw new Error(`DNS-Dienst antwortet mit ${r.status}`);
    return new Uint8Array(await r.arrayBuffer());
  },
  benutzerAnlegen: async (n: { email: string; passwort: string; vorname: string; firma: string; bestaetigt: boolean }) => {
    const r = await fetch(`${URL_}/auth/v1/admin/users`, {
      method: "POST", headers: { ...dienstKopf, "Content-Type": "application/json" },
      body: JSON.stringify({
        email: n.email, password: n.passwort, email_confirm: n.bestaetigt,
        // Der Firmenname wird nur gemerkt, bis die Firma nach der Bestätigung entsteht
        user_metadata: n.bestaetigt ? { vorname: n.vorname } : { vorname: n.vorname, firma: n.firma },
        // app_metadata kann nur der Dienst-Schlüssel setzen: daran erkennt das Aufräumen Demo-Zugänge.
        // demo_gestartet: Dieser Zugang hat seine eine Demo schon bekommen (siehe demoStarten).
        app_metadata: n.bestaetigt ? { demo: true, demo_gestartet: true } : { demo: true },
      }),
    });
    const d = await r.json().catch(() => null);
    const code = d?.error_code || d?.code;
    if (["email_exists", "user_already_exists"].includes(code)
      || (r.status === 422 && /already|exists|registered/i.test(JSON.stringify(d)))) return { vorhanden: true };
    if (code === "weak_password") throw new Meldung("Dieses Passwort ist zu einfach. Bitte wähle ein anderes.", { feld: "passwort" });
    if (["email_address_invalid", "validation_failed"].includes(code)) throw new Meldung("Bitte gib eine gültige E-Mail-Adresse ein.", { feld: "email" });
    if (!r.ok) {
      console.error(`Zugang nicht angelegt (${r.status} ${code ?? ""})`);
      throw new Meldung("Der Zugang konnte nicht angelegt werden. Bitte versuche es später noch einmal.");
    }
    return { id: d.id };
  },
  // Bestätigungs-Mail über Supabase Auth (Vorlage „Confirm sign up“, siehe docs/mail-versand-einrichten.md)
  mailSenden: async (email: string) => {
    const r = await fetch(`${URL_}/auth/v1/resend`, {
      method: "POST", headers: { ...dienstKopf, "Content-Type": "application/json" }, body: JSON.stringify({ type: "signup", email }),
    });
    if (!r.ok) {
      const d = await r.json().catch(() => null);
      throw new Error(`Mail nicht verschickt (${r.status} ${d?.error_code || d?.code || ""})`);
    }
  },
  // Wem gehört das Token? Fragt Supabase Auth (prüft Unterschrift, Ablauf und Abmeldung). null = ungültig
  benutzerVonToken: async (token: string) => {
    const r = await fetch(`${URL_}/auth/v1/user`, { headers: { apikey: DIENST, Authorization: `Bearer ${token}` } });
    if ([401, 403, 404].includes(r.status)) return null;
    if (!r.ok) throw new Error(`Zugang nicht geprüft (${r.status})`);
    return await r.json();
  },
  hatFirma: async (id: string) => {
    // Kein Meldung-Fehler nach außen: Der Text der Datenbank ist hier nichts für Besucher
    try { return (await rpcAlsDienst("demo_hat_firma", { p_user: id })) === true; }
    catch (e) { throw new Error(`Firma nicht geprüft: ${(e as Error).message}`); }
  },
  alsGestartetMerken: async (id: string) => {
    const r = await fetch(`${URL_}/auth/v1/admin/users/${id}`, {
      method: "PUT", headers: { ...dienstKopf, "Content-Type": "application/json" },
      body: JSON.stringify({ app_metadata: { demo: true, demo_gestartet: true } }),
    });
    if (!r.ok) throw new Error(`Status ${r.status}`);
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
  const authorization = req.headers.get("authorization");
  const { status, body } = await bearbeiten({ daten, ip, schluessel, authorization }, abh);
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });
});
