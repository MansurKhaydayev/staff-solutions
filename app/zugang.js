// Alles vor dem Programm (app.html): Anmelden, Passwort vergessen, Neues Passwort, E-Mail bestätigen,
// Link abgelaufen, Demo wird vorbereitet. Alle Ansichten liegen in derselben Karte, immer genau eine ist sichtbar.
//
// Links aus Mails:  app.html#bestaetigen=SCHLÜSSEL  und  app.html#passwort=SCHLÜSSEL
// Der Schlüssel verschwindet sofort aus der Adresszeile und wird erst eingelöst, wenn jemand auf den Knopf drückt
// (sonst verbrauchen ihn Programme, die Mails prüfen). Bis dahin bleibt auch eine andere Anmeldung bestehen.
import * as api from "./api.js";
import { augeEinrichten, passwortProblem, passwortVerbergen, regelnEinrichten } from "./passwort.js";
import { authFehlerText, emailGueltig, feldMeldung, mailKnopfEinrichten } from "./anmeldehilfen.js";

const $ = (sel) => document.querySelector(sel);

let programm = null;       // { start, abmelden, anmeldungZeigen } aus app.js
let schluessel = null;     // aus dem Link in der Mail, noch nicht eingelöst
let reset = null;          // eingelöster Link „Passwort zurücksetzen“: Sitzung nur im Speicher, nie als normale Anmeldung
let abgelaufenArt = "passwort";
let gesendet = null;       // { art, email } der zuletzt angeforderten Mail
let mailGesendet = null;
let vorgang = 0;           // zählt hoch, wenn jemand abbricht oder ein neuer Link kommt: Laufendes hört dann auf
// Zu Beginn einer Anfrage aufrufen; die zurückgegebene Frage sagt später, ob der Vorgang noch gilt
const vorgangMerken = () => { const meiner = vorgang; return () => meiner === vorgang; };

// ------------------------------------------------------------------ Ansichten

// name = data-zugang im HTML. fokus: Element, das den Fokus bekommt (Standard: Überschrift), null = keiner
export function zugangZeigen(name, fokus) {
  document.querySelectorAll("[data-zugang]").forEach((el) => { el.hidden = el.dataset.zugang !== name; });
  if (fokus === null) return;
  (fokus || $(`[data-zugang="${name}"] h2`)).focus();
}

function fehlerZeigen(sel, text) {
  const el = $(sel);
  el.textContent = text || "";
  el.hidden = !text;
}
export const anmeldeFehler = (text) => fehlerZeigen("#anmelde-fehler", text);

// Knopf während einer Anfrage sperren und danach mit seinem Text zurückgeben
async function beschaeftigt(knopf, text, arbeit) {
  const vorher = knopf.textContent;
  const hatteFokus = document.activeElement === knopf;
  knopf.disabled = true;
  knopf.textContent = text;
  try {
    return await arbeit();
  } finally {
    knopf.disabled = false;
    knopf.textContent = vorher;
    // Gesperrte Knöpfe verlieren den Fokus: zurückgeben, wenn er nirgends sonst hingegangen ist
    if (hatteFokus && document.activeElement === document.body) knopf.focus();
  }
}

export const anmeldeInfo = (text) => fehlerZeigen("#anmelde-info", text);

function anmeldungLeeren() {
  anmeldeFehler("");
  fehlerZeigen("#anmelde-info", "");
  $("#anmelde-unbestaetigt").hidden = true;
  feldMeldung($("#anmelde-email"), "");
  feldMeldung($("#anmelde-passwort"), "");
}

// Nach dem An- oder Abmelden bleibt kein Passwort im Feld stehen (mit dem Auge könnte es die nächste Person ansehen)
export function passwoerterLeeren() {
  document.querySelectorAll('.passwort-zeile input').forEach((f) => { f.value = ""; f.dispatchEvent(new Event("input", { bubbles: true })); });
  passwortVerbergen(document);
}

// Zurück aus einer Ansicht: wer noch angemeldet ist, landet wieder im Programm
function abbrechen() {
  vorgang++;
  schluessel = null;
  if (reset) { api.sitzungBeenden(reset.access_token, "local").catch(() => {}); reset = null; }
  passwoerterLeeren();
  anmeldungLeeren();
  if (api.angemeldet()) return programm.start();
  zugangZeigen("anmelden");
}

// ------------------------------------------------------------------ Einrichten

export function zugangEinrichten(haken) {
  programm = haken;
  document.querySelectorAll("#ansicht-anmeldung .passwort-zeile input").forEach(augeEinrichten);
  document.querySelectorAll("[data-zugang-abbrechen]").forEach((k) => k.addEventListener("click", abbrechen));

  $("#anmelde-formular").addEventListener("submit", anmelden);
  $("#passwort-vergessen").addEventListener("click", vergessenZeigen);
  mailKnopfEinrichten($("#anmelde-unbestaetigt"), () => api.bestaetigungErneutSenden($("#anmelde-email").value.trim()));

  $("#vergessen-formular").addEventListener("submit", (e) => { e.preventDefault(); linkAnfordern(e.target, "passwort"); });
  $("#vergessen-noch-einmal").addEventListener("click", vergessenZeigen);
  $("#abgelaufen-formular").addEventListener("submit", (e) => { e.preventDefault(); linkAnfordern(e.target, abgelaufenArt); });
  mailGesendet = mailKnopfEinrichten($("#gesendet-erneut"), () => mailAnfordern(gesendet.art, gesendet.email));

  const neu = $("#neu-passwort");
  regelnEinrichten(neu, $("#neu-regeln"), resetPerson);
  $("#neu-formular").addEventListener("submit", neuesPasswortSpeichern);
  $("#bestaetigen-knopf").addEventListener("click", emailBestaetigen);
  $("#vorbereiten-noch-einmal").addEventListener("click", demoVorbereiten);
  $("#vorbereiten-abmelden").addEventListener("click", async () => {
    vorgang++;
    anmeldungLeeren();
    await programm.abmelden();   // zeigt danach die Anmeldung
  });

  $("#ansicht-anmeldung").addEventListener("input", (e) => {
    if (e.target.getAttribute("aria-invalid") === "true") feldMeldung(e.target, "");
  });
}

// Adresse auswerten: true = es war ein Link für die Anmeldung, das Programm soll nicht normal starten.
// Läuft beim Laden der Seite und wenn ein Link bei offener App in der Adresszeile landet (hashchange).
export function linkAusAdresse() {
  const teil = /^#(bestaetigen|passwort)=(.*)$/.exec(location.hash);
  if (!teil && location.hash !== "#passwort-vergessen") return false;
  history.replaceState(null, "", location.pathname + location.search);
  vorigesVergessen();
  programm.anmeldungZeigen();
  if (!teil) { vergessenZeigen(); return true; }
  const [, art, wert] = teil;
  if (!/^[\w-]{8,256}$/.test(wert)) { abgelaufenZeigen(art); return true; }
  schluessel = wert;
  if (art === "passwort") zugangZeigen("neu", $("#neu-passwort"));
  else { fehlerZeigen("#bestaetigen-fehler", ""); zugangZeigen("bestaetigen"); }
  return true;
}

// Neuer Link: alles vom vorigen vergessen
function vorigesVergessen() {
  vorgang++;
  schluessel = null;
  reset = null;
  passwoerterLeeren();
  anmeldungLeeren();
  fehlerZeigen("#neu-fehler", "");
}

// ------------------------------------------------------------------ Anmelden

async function anmelden(ereignis) {
  ereignis.preventDefault();
  const form = ereignis.target;
  const daten = new FormData(form);
  const email = String(daten.get("email")).trim(), passwort = daten.get("passwort");
  passwortVerbergen(form);
  anmeldungLeeren();
  if (!passwort) { feldMeldung($("#anmelde-passwort"), "Bitte gib dein Passwort ein."); $("#anmelde-passwort").focus(); }
  if (!email) { feldMeldung($("#anmelde-email"), "Bitte gib deine E-Mail-Adresse ein."); $("#anmelde-email").focus(); }
  if (!email || !passwort) return;
  const gilt = vorgangMerken();
  await beschaeftigt(form.querySelector('button[type="submit"]'), "Anmelden …", async () => {
    try {
      if (!(await api.anmelden(email, passwort, gilt))) return;
    } catch (fehler) {
      if (!gilt()) return;
      const unbestaetigt = fehler.code === "email_not_confirmed";
      anmeldeFehler(fehler.status === 400 && !unbestaetigt ? "E-Mail oder Passwort stimmen nicht." : authFehlerText(fehler));
      $("#anmelde-unbestaetigt").hidden = !unbestaetigt;
      return;
    }
    passwoerterLeeren();
    await programm.start();
  });
}

// ------------------------------------------------------------------ Mail anfordern

async function vergessenZeigen() {
  vorgang++;   // eine noch laufende Anmeldung zählt nicht mehr
  const gilt = vorgangMerken();
  const form = $("#vergessen-formular"), aus = $("#vergessen-aus"), stoerung = $("#vergessen-stoerung"), warten = $("#vergessen-warten");
  const nur = (el) => [form, aus, stoerung, warten].forEach((x) => { x.hidden = x !== el; });
  const email = $("#anmelde-email").value.trim();
  if (email) $("#vergessen-email").value = email;
  fehlerZeigen("#vergessen-fehler", "");
  feldMeldung($("#vergessen-email"), "");
  nur(warten);
  zugangZeigen("vergessen");
  let an;
  try {
    an = await api.mailVersandAn();
  } catch (fehler) {
    if (!gilt()) return;
    $("#vergessen-stoerung-text").textContent = authFehlerText(fehler);
    nur(stoerung);
    return;
  }
  if (!gilt()) return;
  nur(an ? form : aus);
  // Nur wenn die Ansicht noch offen ist und niemand inzwischen weitergeklickt hat
  if (an && document.activeElement?.closest('[data-zugang="vergessen"]')) $("#vergessen-email").focus();
}

async function mailAnfordern(art, email) {
  try {
    await (art === "passwort" ? api.passwortVergessen(email) : api.bestaetigungErneutSenden(email));
  } catch (fehler) {
    // Diese Grenze meldet Supabase nur bei Adressen mit Zugang. Darum dieselbe Antwort wie sonst;
    // der Text sagt, dass man es in einer Stunde noch einmal versuchen kann.
    if (fehler.code !== "over_email_send_rate_limit") throw fehler;
  }
}

async function linkAnfordern(form, art) {
  const feld = form.elements.email;
  const fehlerSel = `#${form.dataset.fehler}`;
  const email = feld.value.trim();
  fehlerZeigen(fehlerSel, "");
  if (!emailGueltig(email)) {
    feldMeldung(feld, "Bitte gib eine gültige E-Mail-Adresse ein.");
    feld.focus();
    return;
  }
  const gilt = vorgangMerken();
  await beschaeftigt(form.querySelector('button[type="submit"]'), "Einen Moment …", async () => {
    try {
      await mailAnfordern(art, email);
    } catch (fehler) {
      if (gilt()) fehlerZeigen(fehlerSel, authFehlerText(fehler));
      return;
    }
    if (!gilt()) return;
    gesendet = { art, email };
    $("#gesendet-text").textContent = art === "passwort"
      ? "Wenn es zu dieser Adresse einen Zugang gibt, bekommst du gleich eine Mail. Mit dem Link darin legst du ein neues Passwort fest."
      : "Wenn diese Adresse noch nicht bestätigt ist, bekommst du gleich eine Mail mit einem neuen Link.";
    $("#gesendet-email").textContent = email;
    $("#anmelde-email").value = email;
    mailGesendet.sperren();
    zugangZeigen("gesendet");
  });
}

function abgelaufenZeigen(art) {
  abgelaufenArt = art;
  $("#abgelaufen-text").textContent = art === "passwort"
    ? "Der Link zum Zurücksetzen gilt eine Stunde und nur einmal. Fordere einfach einen neuen an."
    : "Der Link zum Bestätigen gilt eine Stunde und nur einmal. Hast du deine E-Mail-Adresse schon bestätigt, melde dich einfach an. Sonst fordere einen neuen Link an.";
  $("#abgelaufen-email").value ||= $("#anmelde-email").value;
  fehlerZeigen("#abgelaufen-fehler", "");
  feldMeldung($("#abgelaufen-email"), "");
  zugangZeigen("abgelaufen");
}

// Supabase lehnt unbekannte, benutzte und abgelaufene Schlüssel mit 4xx ab (meist 403 otp_expired); 429 heißt nur „warten“
const linkVerbraucht = (fehler) => [400, 401, 403, 404, 422].includes(fehler.status);

// ------------------------------------------------------------------ Neues Passwort

const resetPerson = () => ({ email: reset?.user?.email, vorname: reset?.user?.user_metadata?.vorname });

async function neuesPasswortSpeichern(ereignis) {
  ereignis.preventDefault();
  const form = ereignis.target;
  const feld = $("#neu-passwort");
  const passwort = feld.value;
  const amFeld = (text) => { feldMeldung(feld, text); feld.focus(); };
  fehlerZeigen("#neu-fehler", "");
  feldMeldung(feld, "");
  const problem = passwortProblem(passwort, resetPerson());
  if (problem) return amFeld(problem);
  passwortVerbergen(form);

  const gilt = vorgangMerken();
  let zumFeld = null;   // erst nach dem Entsperren des Knopfs setzen, sonst springt der Fokus
  await beschaeftigt(form.querySelector('button[type="submit"]'), "Wird gespeichert …", async () => {
    const verbraucht = () => {
      reset = null;
      schluessel = null;
      passwoerterLeeren();
      abgelaufenZeigen("passwort");
    };
    if (!reset) {
      let sitzung;
      try {
        sitzung = await api.passwortLinkEinloesen(schluessel, gilt);
      } catch (fehler) {
        if (!gilt()) return;
        return linkVerbraucht(fehler) ? verbraucht() : fehlerZeigen("#neu-fehler", authFehlerText(fehler));
      }
      if (!sitzung) return;
      reset = sitzung;
      schluessel = null;
      // Jetzt ist bekannt, wem der Zugang gehört: Name und E-Mail als Passwort ausschließen
      zumFeld = passwortProblem(passwort, resetPerson());
      if (zumFeld) return;
    }
    const { access_token: token, user } = reset;
    try {
      await api.passwortSetzen(token, passwort);
    } catch (fehler) {
      if (!gilt()) return;
      // Der Link ist eingelöst, die Sitzung bleibt: anderes Passwort ohne neuen Link
      if (["weak_password", "same_password"].includes(fehler.code)) { zumFeld = authFehlerText(fehler); return; }
      return [401, 403].includes(fehler.status) ? verbraucht() : fehlerZeigen("#neu-fehler", authFehlerText(fehler));
    }
    // Überall abmelden, falls jemand anderes das alte Passwort kannte
    await api.sitzungBeenden(token, "global").catch(() => {});
    if (!gilt()) return;
    reset = null;
    passwoerterLeeren();
    anmeldungLeeren();
    if (user?.email) $("#anmelde-email").value = user.email;
    zugangZeigen("anmelden", $("#anmelde-passwort"));
    fehlerZeigen("#anmelde-info", "Dein Passwort ist geändert. Melde dich jetzt mit dem neuen Passwort an.");
  });
  if (zumFeld) amFeld(zumFeld);
}

// ------------------------------------------------------------------ E-Mail bestätigen und Demo starten

async function emailBestaetigen() {
  fehlerZeigen("#bestaetigen-fehler", "");
  const gilt = vorgangMerken();
  await beschaeftigt($("#bestaetigen-knopf"), "Wird bestätigt …", async () => {
    try {
      if (!(await api.emailBestaetigen(schluessel, gilt))) return;
    } catch (fehler) {
      if (!gilt()) return;
      if (!linkVerbraucht(fehler)) return fehlerZeigen("#bestaetigen-fehler", authFehlerText(fehler));
      schluessel = null;
      return abgelaufenZeigen("bestaetigen");
    }
    schluessel = null;
    await programm.start();
  });
}

// Bestätigter Demo-Zugang ohne Firma: Die Edge Function legt sie an, dann startet das Programm normal
export async function demoVorbereiten() {
  const gilt = vorgangMerken();
  $("#vorbereiten-titel").textContent = "Deine Demo wird vorbereitet";
  $("#vorbereiten-laeuft").hidden = false;
  $("#vorbereiten-gescheitert").hidden = true;
  zugangZeigen("vorbereiten");
  try {
    await api.demoStarten();
  } catch (fehler) {
    if (!gilt()) return;
    if ([401, 403].includes(fehler.status)) {
      await api.abmelden().catch(() => {});
      if (!gilt()) return;
      zugangZeigen("anmelden");
      return anmeldeFehler(fehler.message);
    }
    $("#vorbereiten-titel").textContent = "Das hat noch nicht geklappt";
    $("#vorbereiten-laeuft").hidden = true;
    fehlerZeigen("#vorbereiten-fehler", fehler.message);
    $("#vorbereiten-gescheitert").hidden = false;
    return;
  }
  if (gilt()) await programm.start(true);
}
