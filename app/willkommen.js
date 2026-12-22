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
    feldFehler(form, null);
    if (!dialog.open) dialog.showModal();
    form.elements.vorname.focus();
  };
  document.querySelectorAll("[data-demo]").forEach((a) => a.addEventListener("click", oeffnen));
  $("#demo-schliessen").addEventListener("click", () => dialog.close());
  dialog.addEventListener("click", (e) => { if (e.target === dialog) dialog.close(); });
  dialog.addEventListener("close", () => { if (location.hash === "#demo") history.replaceState(null, "", location.pathname); });
  form.addEventListener("submit", demoStarten);
  form.addEventListener("input", (e) => {
    if (e.target.getAttribute("aria-invalid") === "true") feldFehler(form, null);
  });

  if (location.hash === "#demo") oeffnen();
});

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
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email)) return ["email", "Bitte gib eine gültige E-Mail-Adresse ein."];
  if (d.passwort.length < 8 || new TextEncoder().encode(d.passwort).length > 72) return ["passwort", "Das Passwort braucht 8 bis 72 Zeichen."];
  if (!d.einverstanden) return ["einverstanden", "Bitte bestätige, dass du nur erfundene Daten eingibst."];
  return null;
}

// Fehlermeldung direkt unter dem betroffenen Feld (roter Rahmen, für Vorleseprogramme verknüpft), wie im Programm
const FELDER = ["vorname", "email", "passwort", "einverstanden"];
function feldFehler(form, problem) {
  for (const name of FELDER) {
    const feld = form.elements[name];
    const meldung = document.getElementById(`demo-fehler-${name}`);
    const trifft = problem && problem[0] === name;
    if (meldung) meldung.textContent = trifft ? problem[1] : "";
    if (trifft) {
      feld.setAttribute("aria-invalid", "true");
      feld.setAttribute("aria-describedby", `demo-fehler-${name}`);
    } else {
      feld.removeAttribute("aria-invalid");
      feld.removeAttribute("aria-describedby");
    }
  }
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
  if (problem) {
    f[problem[0]].focus();
    return;
  }
  const knopf = form.querySelector('button[type="submit"]');
  knopf.disabled = true;
  knopf.textContent = "Demo-Firma wird angelegt …";
  try {
    const aufgabe = await aufgabeLoesen(d.email);
    await api.demoAnlegen({ vorname: d.vorname, email: d.email, passwort: d.passwort, firma: d.firma, website: d.website, aufgabe });
    await api.anmelden(d.email, d.passwort);
    location.href = "app.html#start";
  } catch (err) {
    fehler.textContent = err.message;
    fehler.hidden = false;
    knopf.disabled = false;
    knopf.textContent = "Demo-Firma anlegen";
  }
}
