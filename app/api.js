// Kleine Verbindung zu Supabase ohne zusätzliche Bibliothek.
// Anmeldung: Supabase Auth. Daten: Supabase REST (PostgREST).
import { SUPABASE_URL, SUPABASE_KEY } from "./config.js";
import { emailNormal, passwortNormal } from "./anmeldehilfen.js";

const SPEICHER = "staff-solutions-sitzung";
let sitzung = null;

try {
  sitzung = JSON.parse(sessionStorage.getItem(SPEICHER)) || null;
} catch {
  sitzung = null;
}

function merken(s) {
  sitzung = s;
  try {
    if (s) sessionStorage.setItem(SPEICHER, JSON.stringify(s));
    else sessionStorage.removeItem(SPEICHER);
  } catch {
    /* ohne Browser-Speicher bleibt die Sitzung nur bis zum Neuladen */
  }
}

export class ApiFehler extends Error {
  // code: Fehlerkürzel von Supabase, z. B. "email_not_confirmed"
  constructor(text, status, code = null) {
    super(text);
    this.status = status;
    this.code = code;
  }
}

const STOERUNG = "Das hat gerade nicht geklappt. Bitte versuche es in ein paar Minuten noch einmal.";

// fetch mit verständlicher Meldung, wenn keine Verbindung zustande kommt (Status 0)
async function holen(url, optionen) {
  try {
    return await fetch(url, optionen);
  } catch {
    throw new ApiFehler("Keine Verbindung. Bitte Internet prüfen und noch einmal versuchen.", 0);
  }
}

// 401 heißt: Die Sitzung dieser Anfrage gilt nicht mehr. Kommt die Antwort verspätet, kann inzwischen eine neue
// gemerkt sein (Passwort geändert, neu angemeldet); die bleibt.
function sitzungAbgelaufen(meine) {
  if (meine && sitzung === meine) merken(null);
}

async function anfrage(pfad, { methode = "GET", koerper, kopf = {} } = {}) {
  const meine = sitzung;
  const antwort = await holen(SUPABASE_URL + pfad, {
    method: methode,
    headers: {
      apikey: SUPABASE_KEY,
      "Content-Type": "application/json",
      ...(sitzung ? { Authorization: `Bearer ${sitzung.access_token}` } : {}),
      ...kopf,
    },
    body: koerper ? JSON.stringify(koerper) : undefined,
  });
  // Bricht die Verbindung mitten in einer erfolgreichen Antwort ab, darf das nicht wie „leer“ aussehen
  const text = await antwort.text().catch(() => {
    if (antwort.ok) throw new ApiFehler("Keine Verbindung. Bitte Internet prüfen und noch einmal versuchen.", 0);
    return "";
  });
  let daten = null, lesbar = true;
  try { daten = text ? JSON.parse(text) : null; } catch { lesbar = false; }   // z. B. Fehlerseite eines Zwischen-Servers
  if (antwort.ok && !lesbar) throw new ApiFehler(STOERUNG, 0);
  if (!antwort.ok) {
    if (antwort.status === 401) sitzungAbgelaufen(meine);
    // Unter 500 kommt der Text aus unserer Datenbank und ist für Menschen geschrieben, ab 500 ist es Technik
    const meldung = (antwort.status < 500 && (daten?.message || daten?.msg || daten?.error_description)) || STOERUNG;
    throw new ApiFehler(meldung, antwort.status, daten?.error_code || daten?.code);
  }
  return daten;
}

// Anfrage an die Anmeldung, unabhängig von der gemerkten Sitzung (eine andere Person kann noch angemeldet sein).
// token: nur für Anfragen, die einem bestimmten Zugang gehören
async function authAnfrage(pfad, koerper, { methode = "POST", token } = {}) {
  const antwort = await holen(`${SUPABASE_URL}/auth/v1/${pfad}`, {
    method: methode,
    headers: { apikey: SUPABASE_KEY, "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: koerper ? JSON.stringify(koerper) : undefined,
  });
  const d = await antwort.json().catch(() => null);
  if (!antwort.ok) throw new ApiFehler(d?.msg || d?.message || STOERUNG, antwort.status, d?.error_code || d?.code);
  return d;
}

export const angemeldet = () => Boolean(sitzung);
export const benutzer = () => sitzung?.user || null;

// gilt(): Will die Person das noch? Wer inzwischen abgebrochen oder einen anderen Link geöffnet hat, soll nicht
// nachträglich angemeldet werden: Die neue Sitzung endet still, eine frühere bleibt. Rückgabe: true = gemerkt.
const immer = () => true;
function gehoertNochDazu(s, gilt) {
  if (gilt()) return true;
  sitzungBeenden(s.access_token, "local").catch(() => {});
  return false;
}

export async function anmelden(email, passwort, gilt = immer) {
  const s = await authAnfrage("token?grant_type=password", { email: emailNormal(email), password: passwortNormal(passwort) });
  if (!gehoertNochDazu(s, gilt)) return false;
  merken(s);
  return true;
}

// Mails von Supabase Auth: Bestätigung noch einmal, Passwort zurücksetzen
export const bestaetigungErneutSenden = (email) => authAnfrage("resend", { type: "signup", email: emailNormal(email) });
export const passwortVergessen = (email) => authAnfrage("recover", { email: emailNormal(email) });

// Link aus der Bestätigungs-Mail einlösen: ersetzt eine andere Anmeldung in diesem Fenster
export async function emailBestaetigen(schluessel, gilt = immer) {
  const s = await authAnfrage("verify", { type: "email", token_hash: schluessel });
  if (!gehoertNochDazu(s, gilt)) return false;
  merken(s);
  return true;
}

// Link „Passwort zurücksetzen“ einlösen. Die Sitzung gilt nur für passwortSetzen und wird nicht gemerkt:
// Wer danach abbricht, ist nicht angemeldet. null = schon während des Einlösens abgebrochen.
export async function passwortLinkEinloesen(schluessel, gilt = immer) {
  const s = await authAnfrage("verify", { type: "recovery", token_hash: schluessel });
  if (!gehoertNochDazu(s, gilt)) return null;
  merken(null);
  return s;
}
export const passwortSetzen = (token, passwort) => authAnfrage("user", { password: passwortNormal(passwort) }, { methode: "PUT", token });
// bereich: "global" = auf allen Geräten, "local" = nur diese Sitzung, "others" = alle außer dieser
export const sitzungBeenden = (token, bereich) => authAnfrage(`logout?scope=${bereich}`, null, { token });

// Angemeldete Person ändert ihr eigenes Passwort. Das aktuelle wird geprüft, indem es eine frische Sitzung holt; nur mit
// ihr wird das neue gesetzt. Supabase beendet beim Setzen alle anderen Sitzungen, auch die bisherige hier. Darum wird
// danach die frische gemerkt. gilt(): Vor dem Setzen kann noch abgebrochen werden.
// Rückgabe: { andereAbgemeldet } oder null, wenn abgebrochen wurde oder inzwischen jemand anderes (oder niemand)
// angemeldet ist. Fehler tragen schritt = "pruefen" oder "setzen"; die bisherige Sitzung bleibt dann.
export async function passwortAendern(aktuell, neu, gilt = immer) {
  const vorher = sitzung;
  // Nach etwa einer Stunde ist die Anmeldung abgelaufen, das Programm ist aber noch zu sehen
  if (!vorher?.user?.email) throw new ApiFehler("Keine Sitzung", 401, "keine_sitzung");
  const nochDieselbe = () => sitzung === vorher;
  const amSchritt = (schritt) => (fehler) => { fehler.schritt = schritt; throw fehler; };
  const frisch = await authAnfrage("token?grant_type=password", { email: emailNormal(vorher.user.email), password: passwortNormal(aktuell) })
    .then((s) => { if (!s?.access_token) throw new ApiFehler(STOERUNG, 0); return s; })
    .catch(amSchritt("pruefen"));
  if (!gehoertNochDazu(frisch, () => nochDieselbe() && gilt())) return null;
  try {
    await passwortSetzen(frisch.access_token, neu);
  } catch (fehler) {
    sitzungBeenden(frisch.access_token, "local").catch(() => {});
    amSchritt("setzen")(fehler);
  }
  // Das Setzen beendet die anderen Sitzungen schon; hier noch einmal ausdrücklich, damit wir es sicher sagen können
  const andereAbgemeldet = await sitzungBeenden(frisch.access_token, "others").then(() => true, () => false);
  if (!gehoertNochDazu(frisch, nochDieselbe)) return null;
  merken(frisch);
  return { andereAbgemeldet };
}

export async function abmelden() {
  try {
    await anfrage("/auth/v1/logout", { methode: "POST" });
  } finally {
    merken(null);
  }
}

export const lesen = (tabelle, abfrage = "select=*") => anfrage(`/rest/v1/${tabelle}?${abfrage}`);

export const funktion = (name, parameter = {}) =>
  anfrage(`/rest/v1/rpc/${name}`, { methode: "POST", koerper: parameter });

// Ändert Zeilen und gibt sie zurück. Kommt nichts zurück, hat die Datenbank
// die Änderung nicht erlaubt (Zugriffsregeln) – das melden wir als Fehler.
export async function aendern(tabelle, filter, werte) {
  const zeilen = await anfrage(`/rest/v1/${tabelle}?${filter}`, {
    methode: "PATCH",
    koerper: werte,
    kopf: { Prefer: "return=representation" },
  });
  if (!zeilen?.length) throw new ApiFehler("Diese Änderung ist für deinen Zugang nicht erlaubt.", 403);
  return zeilen;
}

export async function anlegen(tabelle, werte) {
  return anfrage(`/rest/v1/${tabelle}`, { methode: "POST", koerper: werte, kopf: { Prefer: "return=representation" } });
}

// Dateien der Personalakte (privater Speicher "personalakte")
const BUCKET = "personalakte";

// Lädt eine Datei hoch. Vorhandene Dateien werden nie überschrieben (x-upsert: false).
export async function hochladen(pfad, datei) {
  const antwort = await holen(`${SUPABASE_URL}/storage/v1/object/${BUCKET}/${pfad}`, {
    method: "POST",
    headers: {
      apikey: SUPABASE_KEY,
      Authorization: `Bearer ${sitzung?.access_token}`,
      "Content-Type": datei.type,
      "x-upsert": "false",
    },
    body: datei,
  });
  if (!antwort.ok) {
    let meldung = "Hochladen hat nicht geklappt.";
    try { const d = await antwort.json(); if (d?.message) meldung = `Hochladen hat nicht geklappt: ${d.message}`; } catch { /* leer */ }
    // Abgelehnt: In einer Demo kann der Speicher voll sein (höchstens 50 Dateien, 100 MB). Das klar sagen.
    if ([400, 403].includes(antwort.status) && await funktion("demo_speicher_voll").catch(() => false) === true) {
      meldung = "In der Demo ist der Speicher voll (höchstens 50 Dateien oder 100 MB). Weitere Dateien sind nicht möglich.";
    }
    throw new ApiFehler(meldung, antwort.status);
  }
}

// Zeitlich begrenzter Link (5 Minuten) zum Ansehen oder Herunterladen
export async function dateiLink(pfad, herunterladen = false) {
  const d = await anfrage(`/storage/v1/object/sign/${BUCKET}/${pfad}`, {
    methode: "POST",
    koerper: { expiresIn: 300 },
  });
  const url = `${SUPABASE_URL}/storage/v1${d.signedURL}`;
  return herunterladen ? `${url}&download` : url;
}

// Unterschriftsmappe: die Edge Function erzeugt das PDF und legt es ab.
// Fehler mit fehler.frist = true heißen: Dienstantritt zu knapp, Grund für dringende Anmeldung nötig.
export async function mappe(aktion, daten) {
  const meine = sitzung;
  let antwort;
  try {
    antwort = await fetch(`${SUPABASE_URL}/functions/v1/mappe`, {
      method: "POST",
      headers: { apikey: SUPABASE_KEY, "Content-Type": "application/json", Authorization: `Bearer ${sitzung?.access_token}` },
      body: JSON.stringify({ aktion, ...daten }),
    });
  } catch {
    throw new ApiFehler("Keine Verbindung. Bitte Internet prüfen und noch einmal unterschreiben.", 0);
  }
  let d = null;
  try { d = await antwort.json(); } catch { /* leer */ }
  if (!antwort.ok) {
    if (antwort.status === 401) sitzungAbgelaufen(meine);
    const f = new ApiFehler(d?.meldung || d?.message || "Das Ablegen hat nicht geklappt.", antwort.status);
    f.frist = Boolean(d?.frist);
    throw f;
  }
  return d;
}

// Personalanalyse als PDF: die Edge Function prüft das Recht, vermerkt den Download und liefert die Datei.
export async function analysePdf(daten) {
  const meine = sitzung;
  let antwort;
  try {
    antwort = await fetch(`${SUPABASE_URL}/functions/v1/analyse`, {
      method: "POST",
      headers: { apikey: SUPABASE_KEY, "Content-Type": "application/json", Authorization: `Bearer ${sitzung?.access_token}` },
      body: JSON.stringify(daten),
    });
  } catch {
    throw new ApiFehler("Keine Verbindung. Bitte Internet prüfen und noch einmal versuchen.", 0);
  }
  if (!antwort.ok) {
    let d = null;
    try { d = await antwort.json(); } catch { /* leer */ }
    if (antwort.status === 401) sitzungAbgelaufen(meine);
    throw new ApiFehler(d?.meldung || d?.message || "Das PDF konnte nicht erstellt werden.", antwort.status);
  }
  const name = /filename="([^"]+)"/.exec(antwort.headers.get("content-disposition") || "")?.[1] || "Personalanalyse.pdf";
  return { datei: await antwort.blob(), name };
}

// Edge Function "demo": Demo-Firma für 7 Tage. token nur für „starten“
async function demo(daten, token) {
  let antwort;
  try {
    antwort = await fetch(`${SUPABASE_URL}/functions/v1/demo`, {
      method: "POST",
      headers: { apikey: SUPABASE_KEY, "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(daten),
    });
  } catch {
    throw new ApiFehler("Keine Verbindung. Bitte Internet prüfen und noch einmal versuchen.", 0);
  }
  let d = null;
  try { d = await antwort.json(); } catch { /* leer */ }
  if (!antwort.ok) {
    const f = new ApiFehler(d?.meldung || "Die Demo konnte gerade nicht angelegt werden. Bitte später noch einmal versuchen.", antwort.status);
    f.feld = d?.feld || null;   // Formularfeld, zu dem die Meldung gehört
    throw f;
  }
  return d;
}

// Öffentliche Startseite, ohne Anmeldung. Antwort mit bestaetigung = true: zuerst muss die E-Mail bestätigt werden,
// sonst kann man sich gleich anmelden.
export const demoAnlegen = (daten) => demo({ ...daten, passwort: passwortNormal(daten.passwort) });

// Ist der Mail-Versand eingeschaltet (Schalter MAIL_VERSAND der Edge Function)?
// 400 = ältere Edge Function, die diese Frage noch nicht kennt: aus.
export async function mailVersandAn() {
  try {
    return (await demo({ aktion: "status" }))?.mail === true;
  } catch (fehler) {
    if (fehler.status === 400) return false;
    throw fehler;
  }
}

// Nach der bestätigten E-Mail: eigene Demo-Firma anlegen lassen
export const demoStarten = () => demo({ aktion: "starten" }, sitzung?.access_token);
