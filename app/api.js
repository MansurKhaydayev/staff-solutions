// Kleine Verbindung zu Supabase ohne zusätzliche Bibliothek.
// Anmeldung: Supabase Auth. Daten: Supabase REST (PostgREST).
import { SUPABASE_URL, SUPABASE_KEY } from "./config.js";
import { aktivVergessen } from "./untaetig.js";
import { emailNormal, passwortNormal } from "./anmeldehilfen.js";

const SPEICHER = "staff-solutions-sitzung";
let sitzung = null;

try {
  sitzung = JSON.parse(sessionStorage.getItem(SPEICHER)) || null;
} catch {
  sitzung = null;
}

function merken(s) {
  // Ablauf nach der Uhr dieses Geräts: Geht sie falsch, stimmt expires_at vom Server hier nicht
  if (s?.expires_in) s.laeuftAb = Date.now() + s.expires_in * 1000;
  // Endet die Sitzung von selbst, läuft die Zeit weiter: Das Programm kann noch offen sein
  if (s && s !== sitzung) aktivVergessen();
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

const ABGELAUFEN = "Deine Anmeldung ist abgelaufen. Bitte lade die Seite neu und melde dich noch einmal an.";
const STOERUNG = "Das hat gerade nicht geklappt. Bitte versuche es in ein paar Minuten noch einmal.";

const OFFLINE = "Keine Verbindung. Bitte Internet prüfen und noch einmal versuchen.";
const ZU_LANGE = "Das dauert zu lange. Bitte Internet prüfen und noch einmal versuchen.";

// Zeitgrenzen in Millisekunden. PDFs und Demo-Firmen brauchen auf dem Server länger, Dateien im Handynetz am längsten.
const GRENZE = 60 * 1000;
const GRENZE_PDF = 120 * 1000;
const GRENZE_DATEI = 5 * 60 * 1000;

// fetch samt Inhalt der Antwort, mit Zeitgrenze und verständlicher Meldung (Status 0), wenn nichts ankommt.
// Rückgabe: { ok, status, headers, inhalt }. inhalt = null: Die Verbindung brach mitten in der Antwort ab.
// als(antwort) sagt, wie der Inhalt gelesen wird.
async function holen(url, optionen, { grenze = GRENZE, als = (a) => a.text(), offline = OFFLINE } = {}) {
  const abbruch = new AbortController();   // nicht AbortSignal.timeout: das fehlt auf älteren Geräten
  let uhr;
  const zuSpaet = new Promise((_, nein) => {
    uhr = setTimeout(() => { nein(new ApiFehler(ZU_LANGE, 0, "zeit")); abbruch.abort(); }, grenze);
  });
  const arbeit = async () => {
    const antwort = await fetch(url, { ...optionen, signal: abbruch.signal }).catch(() => { throw new ApiFehler(offline, 0); });
    const { ok, status, headers } = antwort;
    return { ok, status, headers, inhalt: await als(antwort).catch(() => null) };
  };
  try {
    return await Promise.race([arbeit(), zuSpaet]);
  } finally {
    clearTimeout(uhr);
  }
}

// JSON lesen; null, wenn es leer oder keines ist (z. B. Fehlerseite eines Zwischen-Servers)
function alsJson(text) {
  try { return JSON.parse(text); } catch { return null; }
}

// ------------------------------------------------------------------ Angemeldet bleiben
// Das Zugangstoken gilt etwa eine Stunde. Vor einer Anfrage wird es rechtzeitig mit dem refresh_token erneuert.
// Wer eine Stunde nichts tut, wird abgemeldet (untaetig.js).

const RESERVE_MS = 5 * 60 * 1000;
const tokenHolen = (s) => authAnfrage("token?grant_type=refresh_token", { refresh_token: s.refresh_token });
// Ein kopierter Tab hat dieselbe Sitzung. Supabase beendet sie ganz, wenn ein Tab einen schon länger verbrauchten
// refresh_token schickt. Darum bekommen Tabs mit derselben Sitzung den neuen gleich mit (nur im selben Browser).
const kanal = typeof BroadcastChannel === "function" ? new BroadcastChannel("staff-solutions-token") : null;
kanal?.unref?.();   // nur in Node: hält die Tests nicht offen
kanal?.addEventListener("message", ({ data }) => {
  if (data?.alt && sitzung?.refresh_token === data.alt) merken(Object.assign(sitzung, data.neu));
  if (data?.abgemeldet && sitzung?.user?.id === data.abgemeldet) {
    merken(null);
    aktivVergessen();
    woandersAbgemeldet();
  }
});

// Dieselbe Person hat sich in einem anderen Tab abgemeldet: Dann gilt das auch hier (app.js)
let woandersAbgemeldet = () => {};
export const beiAbmeldungWoanders = (fn) => { woandersAbgemeldet = fn; };

let erneuerung = null;   // { fuer, lauf }: Gleichzeitige Anfragen warten auf dieselbe Erneuerung

function erneuern(meine) {
  if (erneuerung?.fuer === meine) return erneuerung.lauf;
  const diese = { fuer: meine };
  diese.lauf = (async () => {
    try {
      const neu = await tokenHolen(meine);
      if (!neu?.access_token) return;
      if (sitzung !== meine) return;   // inzwischen abgemeldet oder jemand anderes
      // Dasselbe Objekt behalten: Daran erkennt der Rest, dass es noch dieselbe Anmeldung ist
      const { refresh_token: alt } = meine;
      merken(Object.assign(meine, neu));
      kanal?.postMessage({ alt, neu });
    } catch (fehler) {
      // Supabase lehnt ab (z. B. überall abgemeldet): vorbei. Bei Störung oder „zu viele Anfragen“ bleibt die Sitzung.
      if ([400, 401, 403, 404].includes(fehler.status)) sitzungAbgelaufen(meine);
    } finally {
      if (erneuerung === diese) erneuerung = null;
    }
  })();
  erneuerung = diese;
  return diese.lauf;
}

const baldAbgelaufen = (s) => Boolean(s?.refresh_token && s.laeuftAb) && s.laeuftAb - Date.now() < RESERVE_MS;

function sitzungAbgelaufen(meine) {
  if (meine && sitzung === meine) merken(null);
}

// Schickt eine Anfrage mit gültiger Anmeldung. senden(token) liefert die Antwort. Ein 401 kommt, bevor der Server
// etwas getan hat: Dann einmal erneuern und noch einmal senden. Klappt auch das nicht, ist die Sitzung vorbei.
// Wechselt inzwischen die Person, bleibt deren Sitzung, und die Anfrage der alten wird nicht wiederholt.
async function mitSitzung(senden) {
  const meine = sitzung;
  if (baldAbgelaufen(meine)) {
    await erneuern(meine);
    if (sitzung !== meine) throw new ApiFehler(ABGELAUFEN, 401, "keine_sitzung");
  }
  const token = meine?.access_token;
  const antwort = await senden(token);
  if (antwort.status !== 401 || !meine || sitzung !== meine) return antwort;
  if (meine.refresh_token && meine.access_token === token) await erneuern(meine);
  if (sitzung !== meine) return antwort;
  if (meine.access_token === token) {
    // Nicht erneuert. Mit refresh_token war es nur eine Störung: Die Sitzung bleibt für den nächsten Versuch.
    if (!meine.refresh_token) sitzungAbgelaufen(meine);
    return antwort;
  }
  const neues = meine.access_token;
  const zweite = await senden(neues);
  if (zweite.status === 401 && meine.access_token === neues) sitzungAbgelaufen(meine);
  return zweite;
}

// 401 nach mitSitzung: Entweder ist die Sitzung vorbei, oder das Erneuern war gerade gestört. Der Text vom Server
// („JWT expired“) hilft niemandem.
function text401(antwort) {
  if (antwort.status !== 401) return null;
  if (!sitzung) return ABGELAUFEN;
  return sitzung.refresh_token ? STOERUNG : null;
}

async function anfrage(pfad, { methode = "GET", koerper, kopf = {} } = {}) {
  const antwort = await mitSitzung((token) => holen(SUPABASE_URL + pfad, {
    method: methode,
    headers: {
      apikey: SUPABASE_KEY,
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...kopf,
    },
    body: koerper ? JSON.stringify(koerper) : undefined,
  }));
  // Bricht die Verbindung mitten in einer erfolgreichen Antwort ab, darf das nicht wie „leer“ aussehen
  if (antwort.ok && antwort.inhalt === null) throw new ApiFehler(OFFLINE, 0);
  const daten = alsJson(antwort.inhalt);
  const lesbar = !antwort.inhalt || daten !== null || antwort.inhalt.trim() === "null";
  if (antwort.ok && !lesbar) throw new ApiFehler(STOERUNG, 0);
  if (!antwort.ok) {
    // Unter 500 kommt der Text aus unserer Datenbank und ist für Menschen geschrieben, ab 500 ist es Technik
    const meldung = text401(antwort) || (antwort.status < 500 && (daten?.message || daten?.msg || daten?.error_description)) || STOERUNG;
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
  const d = alsJson(antwort.inhalt);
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
  aktivVergessen();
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
  // Zuerst erneuern, falls nötig: Danach ruht das Erneuern einige Minuten und kommt dem Ändern nicht in die Quere
  if (baldAbgelaufen(sitzung)) await erneuern(sitzung);
  const vorher = sitzung;
  // Die Anmeldung kann inzwischen beendet sein (z. B. auf einem anderen Gerät), das Programm ist aber noch zu sehen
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

// Hier sofort abgemeldet, danach beim Server. bereich wie bei sitzungBeenden
export async function abmelden(bereich = "global") {
  const s = sitzung;
  merken(null);
  aktivVergessen();
  if (!s) return;
  // Nach einer Pause („local“) nicht: Im anderen Tab kann noch gearbeitet werden
  if (bereich === "global" && s.user?.id) kanal?.postMessage({ abgemeldet: s.user.id });
  // Mit abgelaufenem Token nimmt Supabase das Abmelden nicht an: vorher erneuern
  const token = baldAbgelaufen(s) ? (await tokenHolen(s)).access_token : s.access_token;
  await sitzungBeenden(token, bereich);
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
// schonGesendet: Derselbe Pfad mit derselben Datei wurde schon einmal gesendet, nur die Antwort kam nicht an.
// Dann heißt „gibt es schon“: Sie ist oben. (Supabase meldet das mit HTTP 400 oder 409.)
export async function hochladen(pfad, datei, { schonGesendet = false } = {}) {
  const antwort = await mitSitzung((token) => holen(`${SUPABASE_URL}/storage/v1/object/${BUCKET}/${pfad}`, {
    method: "POST",
    headers: {
      apikey: SUPABASE_KEY,
      Authorization: `Bearer ${token}`,
      "Content-Type": datei.type,
      "x-upsert": "false",
    },
    body: datei,
  }, { grenze: GRENZE_DATEI }));
  if (!antwort.ok) {
    const d = alsJson(antwort.inhalt);
    const gibtEsSchon = antwort.status === 409 || (antwort.status === 400
      && (String(d?.statusCode) === "409" || d?.error === "Duplicate" || /already exists/i.test(d?.message || "")));
    if (schonGesendet && gibtEsSchon) return;
    let meldung = d?.message ? `Hochladen hat nicht geklappt: ${d.message}` : "Hochladen hat nicht geklappt.";
    // Abgelehnt: In einer Demo kann der Speicher voll sein (höchstens 50 Dateien, 100 MB). Das klar sagen.
    if ([400, 403].includes(antwort.status) && await funktion("demo_speicher_voll").catch(() => false) === true) {
      meldung = "In der Demo ist der Speicher voll (höchstens 50 Dateien oder 100 MB). Weitere Dateien sind nicht möglich.";
    }
    throw new ApiFehler(text401(antwort) || meldung, antwort.status);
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
  const antwort = await mitSitzung((token) => holen(`${SUPABASE_URL}/functions/v1/mappe`, {
    method: "POST",
    headers: { apikey: SUPABASE_KEY, "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ aktion, ...daten }),
  }, { grenze: GRENZE_PDF, offline: "Keine Verbindung. Bitte Internet prüfen und noch einmal unterschreiben." }));
  const d = alsJson(antwort.inhalt);
  if (!antwort.ok) {
    const f = new ApiFehler(text401(antwort) || d?.meldung || d?.message || "Das Ablegen hat nicht geklappt.", antwort.status);
    f.frist = Boolean(d?.frist);
    throw f;
  }
  return d;
}

// Personalanalyse als PDF: die Edge Function prüft das Recht, vermerkt den Download und liefert die Datei.
export async function analysePdf(daten) {
  const antwort = await mitSitzung((token) => holen(`${SUPABASE_URL}/functions/v1/analyse`, {
    method: "POST",
    headers: { apikey: SUPABASE_KEY, "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify(daten),
  }, { grenze: GRENZE_PDF, als: (a) => (a.ok ? a.blob() : a.text()) }));
  if (!antwort.ok) {
    const d = alsJson(antwort.inhalt);
    throw new ApiFehler(text401(antwort) || d?.meldung || d?.message || "Das PDF konnte nicht erstellt werden.", antwort.status);
  }
  if (!antwort.inhalt) throw new ApiFehler(OFFLINE, 0);
  const name = /filename="([^"]+)"/.exec(antwort.headers.get("content-disposition") || "")?.[1] || "Personalanalyse.pdf";
  return { datei: antwort.inhalt, name };
}

// Edge Function "demo": Demo-Firma für 7 Tage. token nur für „starten“
async function demo(daten, token) {
  const antwort = await holen(`${SUPABASE_URL}/functions/v1/demo`, {
    method: "POST",
    headers: { apikey: SUPABASE_KEY, "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(daten),
  }, { grenze: GRENZE_PDF });
  const d = alsJson(antwort.inhalt);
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
