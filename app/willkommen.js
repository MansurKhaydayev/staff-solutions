// Öffentliche Startseite: Demo-Dialog, „Zum Programm“ für Angemeldete, alte Links ins Programm weiterleiten.
import * as api from "./api.js";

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
    $("#demo-fehler").hidden = true;
    if (!dialog.open) dialog.showModal();
    form.elements.vorname.focus();
  };
  document.querySelectorAll("[data-demo]").forEach((a) => a.addEventListener("click", oeffnen));
  $("#demo-schliessen").addEventListener("click", () => dialog.close());
  dialog.addEventListener("click", (e) => { if (e.target === dialog) dialog.close(); });
  dialog.addEventListener("close", () => { if (location.hash === "#demo") history.replaceState(null, "", location.pathname); });
  form.addEventListener("submit", demoStarten);

  if (location.hash === "#demo") oeffnen();
});

export function demoPruefen(d) {
  if (!d.vorname) return ["vorname", "Bitte gib deinen Vornamen ein."];
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email)) return ["email", "Bitte gib eine gültige E-Mail-Adresse ein."];
  if (d.passwort.length < 8) return ["passwort", "Das Passwort braucht mindestens 8 Zeichen."];
  if (!d.einverstanden) return ["einverstanden", "Bitte bestätige, dass du nur erfundene Daten eingibst."];
  return null;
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
  if (problem) {
    fehler.textContent = problem[1];
    fehler.hidden = false;
    f[problem[0]].focus();
    return;
  }
  const knopf = form.querySelector('button[type="submit"]');
  knopf.disabled = true;
  knopf.textContent = "Demo-Firma wird angelegt …";
  try {
    await api.demoAnlegen({ vorname: d.vorname, email: d.email, passwort: d.passwort, firma: d.firma, website: d.website });
    await api.anmelden(d.email, d.passwort);
    location.href = "app.html#start";
  } catch (err) {
    fehler.textContent = err.message;
    fehler.hidden = false;
    knopf.disabled = false;
    knopf.textContent = "Demo starten";
  }
}
