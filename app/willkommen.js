// Öffentliche Startseite: Demo-Dialog, „Zum Programm“ für Angemeldete, alte Links ins Programm weiterleiten.
import * as api from "./api.js";
import { augeEinrichten, passwortProblem, passwortVerbergen, regelnEinrichten } from "./passwort.js";
import { authFehlerText, emailGueltig, feldMeldung, mailKnopfEinrichten } from "./anmeldehilfen.js";

const $ = (sel) => document.querySelector(sel);
const ABSCHNITTE = new Set(["", "#oben", "#inhalt", "#funktionen", "#ablauf", "#sicherheit", "#fragen", "#demo"]);

// Frühere Links wie /#akte/… oder /#mitarbeiter gehören zum Programm
if (!ABSCHNITTE.has(location.hash)) location.replace(`app.html${location.hash}`);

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
    if (!form.hidden) form.elements.vorname.focus();
  };
  document.querySelectorAll("[data-demo]").forEach((a) => a.addEventListener("click", oeffnen));
  // Das Fenster schließt nur mit X, „Abbrechen“ oder Esc, nie durch einen Klick daneben: Beim Markieren mit der
  // Maus landet man leicht außerhalb. Alle Eingaben bleiben stehen.
  dialog.querySelectorAll("[data-demo-schliessen]").forEach((k) => k.addEventListener("click", () => dialog.close()));
  dialog.addEventListener("close", () => {
    passwortVerbergen(form);
    if (location.hash === "#demo") history.replaceState(null, "", location.pathname);
  });

  const f = form.elements;
  augeEinrichten(f.passwort);
  const regelnZeigen = regelnEinrichten(f.passwort, $("#demo-regeln"), () => ({ email: f.email.value.trim(), vorname: f.vorname.value.trim() }));
  form.addEventListener("submit", demoStarten);
  form.addEventListener("input", (e) => {
    if (e.target.getAttribute("aria-invalid") === "true") feldMeldung(e.target, "");
    if (e.target === f.email || e.target === f.vorname) regelnZeigen();
  });

  mailErneut = mailKnopfEinrichten($("#demo-mail-erneut"), () => api.bestaetigungErneutSenden(f.email.value.trim().toLowerCase()));
  $("#demo-andere-email").addEventListener("click", () => { dialogAnsicht("formular"); f.email.focus(); f.email.select(); });

  if (location.hash === "#demo") oeffnen();
});

let mailErneut = null;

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
  if (!d.vorname) return ["vorname", "Bitte gib deinen Vornamen ein."];
  if (!emailGueltig(d.email)) return ["email", "Bitte gib eine gültige E-Mail-Adresse ein."];
  const passwort = passwortProblem(d.passwort, d);
  if (passwort) return ["passwort", passwort];
  if (!d.einverstanden) return ["einverstanden", "Bitte bestätige, dass du nur erfundene Daten eingibst."];
  return null;
}

// Fehlermeldung direkt unter dem betroffenen Feld, wie im Programm. problem: [Feldname, Text] oder null
const FELDER = ["vorname", "email", "passwort", "firma", "einverstanden"];
function feldFehler(form, problem) {
  for (const name of FELDER) feldMeldung(form.elements[name], problem?.[0] === name ? problem[1] : "");
  if (problem) form.elements[problem[0]].focus();
}

async function demoStarten(e) {
  e.preventDefault();
  const form = e.target;
  const f = form.elements;
  const d = {
    vorname: f.vorname.value.trim(), email: f.email.value.trim().toLowerCase(), passwort: f.passwort.value,
    firma: f.firma.value.trim(), einverstanden: f.einverstanden.checked, website: f.website.value,
  };
  const fehler = $("#demo-fehler");
  fehler.hidden = true;
  const problem = demoPruefen(d);
  feldFehler(form, problem);
  if (problem) return;
  passwortVerbergen(form);
  const knopf = form.querySelector('button[type="submit"]');
  knopf.disabled = true;
  knopf.textContent = "Demo-Firma wird angelegt …";
  const bereit = () => { knopf.disabled = false; knopf.textContent = "Demo-Firma anlegen"; };
  const melden = (text) => { fehler.textContent = text; fehler.hidden = false; };
  let antwort;
  try {
    const aufgabe = await aufgabeLoesen(d.email);
    antwort = await api.demoAnlegen({ vorname: d.vorname, email: d.email, passwort: d.passwort, firma: d.firma, website: d.website, aufgabe });
  } catch (err) {
    bereit();
    if (FELDER.includes(err.feld)) feldFehler(form, [err.feld, err.message]);
    else melden(err.message);
    return;
  }
  if (antwort?.bestaetigung) {
    bereit();
    $("#demo-postfach-email").textContent = d.email;
    mailErneut.sperren();
    dialogAnsicht("postfach");
    $("#demo-postfach-titel").focus();
    return;
  }
  try {
    await api.anmelden(d.email, d.passwort);
    f.passwort.value = "";
    location.href = "app.html#start";
  } catch (err) {
    bereit();
    melden(`Deine Demo ist angelegt, nur die Anmeldung hat nicht geklappt. ${authFehlerText(err)} Du findest „Anmelden“ oben auf der Startseite.`);
  }
}
