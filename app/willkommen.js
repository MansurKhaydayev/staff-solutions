// Öffentliche Startseite: Demo-Dialog, „Zum Programm“ für Angemeldete, alte Links ins Programm weiterleiten.
import * as api from "./api.js";
import { augeEinrichten, passwortProblem, passwortVerbergen, regelnEinrichten } from "./passwort.js";
import { authFehlerText, emailGueltig, emailNormal, feldMeldung, mailKnopfEinrichten } from "./anmeldehilfen.js";

const $ = (sel) => document.querySelector(sel);
const ABSCHNITTE = new Set(["", "#oben", "#inhalt", "#funktionen", "#ablauf", "#sicherheit", "#fragen", "#demo"]);

// Frühere Links wie /#akte/… oder /#mitarbeiter gehören zum Programm
// Link für Interessenten: /#demo=CODE öffnet das Fenster mit ausgefülltem Zugangscode
const codeAusLink = (/^#demo=(.+)$/.exec(location.hash)?.[1] || "").replace(/%20/g, " ").replace(/[^\w -]/g, "").trim().slice(0, 40);
if (!location.hash.startsWith("#demo=") && !ABSCHNITTE.has(location.hash)) location.replace(`app.html${location.hash}`);

document.addEventListener("DOMContentLoaded", () => {
  const jahr = $("#jahr");
  if (jahr) jahr.textContent = String(new Date().getFullYear());

  if (api.angemeldet()) {
    const k = $("#knopf-anmelden");
    k.textContent = "Zum Programm";
    k.href = "app.html#start";
  }

  const dialog = $("#demo-dialog");
  const form = $("#demo-formular");
  const oeffnen = (e) => {
    e?.preventDefault();
    if (!dialog.open) dialog.showModal();
    if (!form.hidden) form.elements[form.elements.code.value ? "vorname" : "code"].focus();
  };
  document.querySelectorAll("[data-demo]").forEach((a) => a.addEventListener("click", oeffnen));
  // Das Fenster schließt nur mit X, „Abbrechen“ oder Esc, nie durch einen Klick daneben: Beim Markieren mit der
  // Maus landet man leicht außerhalb. Alle Eingaben bleiben stehen.
  dialog.querySelectorAll("[data-demo-schliessen]").forEach((k) => k.addEventListener("click", () => dialog.close()));
  // Solange die Demo angelegt wird, bleibt es offen. Chrome lässt sich „cancel“ nur einmal verbieten, darum auch die Taste.
  dialog.addEventListener("cancel", (e) => { if (laeuft) e.preventDefault(); });
  document.addEventListener("keydown", (e) => { if (laeuft && e.key === "Escape") e.preventDefault(); });
  // Zurück-Taste nach der Weiterleitung: Der Browser zeigt die Seite, wie sie verlassen wurde
  window.addEventListener("pageshow", (e) => { if (e.persisted) sperren(form, false); });
  dialog.addEventListener("close", () => {
    passwortVerbergen(form);
    if (/^#demo(=|$)/.test(location.hash)) history.replaceState(null, "", location.pathname);
  });

  const f = form.elements;
  augeEinrichten(f.passwort);
  const regelnZeigen = regelnEinrichten(f.passwort, $("#demo-regeln"), () => ({ email: emailNormal(f.email.value), vorname: f.vorname.value.trim() }));
  form.addEventListener("submit", demoStarten);
  form.addEventListener("input", (e) => {
    if (e.target.getAttribute("aria-invalid") === "true") feldMeldung(e.target, "");
    if (e.target === f.email || e.target === f.vorname) regelnZeigen();
  });

  mailErneut = mailKnopfEinrichten($("#demo-mail-erneut"), () => api.bestaetigungErneutSenden(gesendetAn));
  $("#demo-andere-email").addEventListener("click", () => { dialogAnsicht("formular"); f.email.focus(); f.email.select(); });

  if (codeAusLink) f.code.value = codeAusLink;
  if (/^#demo(=|$)/.test(location.hash)) oeffnen();
});

let mailErneut = null;
let gesendetAn = "";    // Adresse, an die die Bestätigungs-Mail ging (steht im Fenster)
let laeuft = false;     // die Demo wird gerade angelegt

// Während des Anlegens ist das ganze Formular gesperrt, auch X und „Abbrechen“
function sperren(form, an) {
  laeuft = an;
  passwortVerbergen(form);
  for (const el of form.elements) el.disabled = an;
  const knopf = form.querySelector('button[type="submit"]');
  knopf.textContent = an ? "Demo-Firma wird angelegt …" : "Demo-Firma anlegen";
  if (!an && document.activeElement === document.body) knopf.focus();   // gesperrte Knöpfe verlieren den Fokus
}

// Im Fenster ist entweder das Formular oder „Schau in dein Postfach“ zu sehen
function dialogAnsicht(name) {
  const postfach = name === "postfach";
  $("#demo-formular").hidden = postfach;
  $("#demo-postfach").hidden = !postfach;
  $("#demo-dialog").setAttribute("aria-labelledby", postfach ? "demo-postfach-titel" : "demo-titel");
}

// Kleine Rechenaufgabe gegen Massen-Anmeldungen (gleich wie supabase/functions/demo/ablauf.js):
// eine Zahl finden, sodass SHA-256 von „E-Mail|Zeitpunkt|Zahl“ mit 16 Null-Bits beginnt.
export const SCHWIERIGKEIT = 16;
const nullBits = (b) => {
  let n = 0;
  for (const x of b) { if (x === 0) { n += 8; continue; } return n + Math.clz32(x) - 24; }
  return n;
};
export async function aufgabeLoesen(email, zeit = Date.now()) {
  const enc = new TextEncoder();
  for (let start = 0; ; start += 256) {
    const versuche = [];
    for (let n = start; n < start + 256; n++) versuche.push(crypto.subtle.digest("SHA-256", enc.encode(`${email}|${zeit}|${n}`)));
    const hashes = await Promise.all(versuche);
    const i = hashes.findIndex((h) => nullBits(new Uint8Array(h)) >= SCHWIERIGKEIT);
    if (i >= 0) return { zeit, nonce: String(start + i) };
  }
}

export function demoPruefen(d) {
  if (!d.code) return ["code", "Bitte gib deinen Zugangscode ein."];
  if (!d.vorname) return ["vorname", "Bitte gib deinen Vornamen ein."];
  if (!emailGueltig(d.email)) return ["email", "Bitte gib eine gültige E-Mail-Adresse ein."];
  const passwort = passwortProblem(d.passwort, d);
  if (passwort) return ["passwort", passwort];
  if (!d.einverstanden) return ["einverstanden", "Bitte bestätige, dass du nur erfundene Daten eingibst."];
  return null;
}

// Fehlermeldung direkt unter dem betroffenen Feld, wie im Programm. problem: [Feldname, Text] oder null
const FELDER = ["code", "vorname", "email", "passwort", "firma", "einverstanden"];
function feldFehler(form, problem) {
  for (const name of FELDER) feldMeldung(form.elements[name], problem?.[0] === name ? problem[1] : "");
  if (problem) form.elements[problem[0]].focus();
}

async function demoStarten(e) {
  e.preventDefault();
  const form = e.target;
  const f = form.elements;
  const d = {
    code: f.code.value.trim(), vorname: f.vorname.value.trim(), email: emailNormal(f.email.value), passwort: f.passwort.value,
    firma: f.firma.value.trim(), einverstanden: f.einverstanden.checked, website: f.website.value,
  };
  const fehler = $("#demo-fehler");
  fehler.hidden = true;
  const problem = demoPruefen(d);
  feldFehler(form, problem);
  if (problem) return;
  sperren(form, true);
  const bereit = () => sperren(form, false);
  const melden = (text) => { fehler.textContent = text; fehler.hidden = false; };
  let antwort;
  try {
    const aufgabe = await aufgabeLoesen(d.email);
    antwort = await api.demoAnlegen({ code: d.code, vorname: d.vorname, email: d.email, passwort: d.passwort, firma: d.firma, website: d.website, aufgabe });
  } catch (err) {
    bereit();
    if (FELDER.includes(err.feld)) feldFehler(form, [err.feld, err.message]);
    else melden(err.message);
    return;
  }
  if (antwort?.bestaetigung) {
    bereit();
    gesendetAn = d.email;
    $("#demo-postfach-email").textContent = d.email;
    mailErneut.sperren();
    dialogAnsicht("postfach");
    $("#demo-postfach-titel").focus();
    return;
  }
  // Hat der Browser das Fenster trotzdem geschlossen, niemanden ungefragt anmelden und weiterleiten
  const offen = () => $("#demo-dialog").open;
  try {
    if (!offen() || !(await api.anmelden(d.email, d.passwort, offen))) {
      bereit();
      return melden("Deine Demo ist angelegt. Du findest „Anmelden“ oben auf der Startseite.");
    }
    f.passwort.value = "";
    location.href = "app.html#start";
  } catch (err) {
    bereit();
    melden(`Deine Demo ist angelegt, nur die Anmeldung hat nicht geklappt. ${authFehlerText(err)} Du findest „Anmelden“ oben auf der Startseite.`);
  }
}
