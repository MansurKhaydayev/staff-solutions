// Fenster „Passwort ändern“ für angemeldete Personen (Knopf in der Seitenleiste). Braucht keinen Mail-Versand.
import * as api from "./api.js";
import { augeEinrichten, passwortProblem, passwortVerbergen, regelnEinrichten } from "./passwort.js";
import { authFehlerText, feldMeldung, passwortNormal } from "./anmeldehilfen.js";

const $ = (sel) => document.querySelector(sel);

let laeuft = false;   // wird gerade gespeichert: Fenster gesperrt
let vorgang = 0;      // zählt beim Schließen hoch: Laufendes ändert dann nichts mehr
let regelnZeigen = () => {};

const person = () => ({ email: api.benutzer()?.email, vorname: api.benutzer()?.user_metadata?.vorname });

function fehlerZeigen(text) {
  $("#pw-fehler").textContent = text;
  $("#pw-fehler").hidden = !text;
}

export function passwortAendernEinrichten() {
  const dialog = $("#passwort-dialog"), form = $("#passwort-formular"), knopf = $("#passwort-aendern");
  const { aktuell, neu } = form.elements;
  augeEinrichten(aktuell);
  augeEinrichten(neu);
  regelnZeigen = regelnEinrichten(neu, $("#pw-regeln"), person);

  knopf.addEventListener("click", () => {
    $("#passwort-status").textContent = "";
    form.elements.email.value = person().email || "";
    regelnZeigen();
    dialog.showModal();
    aktuell.focus();
  });
  dialog.querySelectorAll("[data-passwort-schliessen]").forEach((k) => k.addEventListener("click", () => dialog.close()));
  // Während des Speicherns bleibt es offen. Chrome lässt sich „cancel“ nur einmal verbieten, darum auch die Taste.
  // stopPropagation: Esc schließt nur das Fenster, nicht auch das Menü am Handy (dort liegt der Knopf für den Fokus).
  dialog.addEventListener("cancel", (e) => { if (laeuft) e.preventDefault(); });
  // Am Dokument und vor allen anderen (true), weil gesperrte Felder keinen Fokus mehr haben.
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || !dialog.open) return;
    e.stopPropagation();
    if (laeuft) e.preventDefault();
  }, true);
  dialog.addEventListener("close", () => {
    leeren();
    if (!$("#ansicht-programm").hidden) knopf.focus();
  });
  form.addEventListener("submit", speichern);
  form.addEventListener("input", (e) => {
    if (e.target.getAttribute("aria-invalid") === "true") feldMeldung(e.target, "");
  });
  // Auf der nächsten Seite ist die Bestätigung erledigt
  window.addEventListener("hashchange", () => { $("#passwort-status").textContent = ""; });
}

function leeren() {
  const form = $("#passwort-formular");
  vorgang++;
  for (const feld of [form.elements.aktuell, form.elements.neu]) {
    feld.value = "";
    feldMeldung(feld, "");
  }
  form.elements.neu.dispatchEvent(new Event("input", { bubbles: true }));   // Regel-Liste zurücksetzen
  form.elements.email.value = "";
  passwortVerbergen(form);
  fehlerZeigen("");
}

// Das Programm ist nicht mehr zu sehen (abgemeldet oder Link aus einer Mail geöffnet): nichts bleibt stehen
export function passwortDialogBeenden() {
  $("#passwort-dialog").close();
  leeren();
  $("#passwort-status").textContent = "";
}

function sperren(form, an) {
  laeuft = an;
  for (const el of form.elements) el.disabled = an;
  form.querySelector('button[type="submit"]').textContent = an ? "Wird gespeichert …" : "Passwort speichern";
}

async function speichern(ereignis) {
  ereignis.preventDefault();
  if (laeuft) return;
  const form = ereignis.target, dialog = $("#passwort-dialog");
  const { aktuell, neu } = form.elements;
  const amFeld = (feld, text) => { feldMeldung(feld, text); feld.focus(); };
  passwortVerbergen(form);
  fehlerZeigen("");
  feldMeldung(aktuell, "");
  feldMeldung(neu, "");

  const gleich = aktuell.value && passwortNormal(aktuell.value) === passwortNormal(neu.value);
  const problem = gleich ? authFehlerText({ code: "same_password" }) : passwortProblem(neu.value, person());
  if (problem) amFeld(neu, problem);
  if (!aktuell.value) amFeld(aktuell, "Bitte gib dein aktuelles Passwort ein.");
  if (problem || !aktuell.value) return;

  const meiner = vorgang;
  const gilt = () => meiner === vorgang;
  let ergebnis;
  sperren(form, true);
  try {
    ergebnis = await api.passwortAendern(aktuell.value, neu.value, gilt);
  } catch (fehler) {
    sperren(form, false);
    if (gilt()) fehlerMelden(fehler, amFeld, aktuell, neu);
    return;
  }
  sperren(form, false);
  if (dialog.open) dialog.close();
  if (!ergebnis) return;
  $("#passwort-status").textContent = ergebnis.andereAbgemeldet
    ? "Dein Passwort ist geändert. Auf anderen Geräten wurdest du abgemeldet."
    : "Dein Passwort ist geändert. Ob du auf anderen Geräten abgemeldet bist, wissen wir gerade nicht. Melde dich dort bitte selbst ab.";
}

function fehlerMelden(fehler, amFeld, aktuell, neu) {
  if (fehler.schritt === "pruefen" && fehler.status === 400 && fehler.code !== "email_not_confirmed") {
    return amFeld(aktuell, "Das aktuelle Passwort stimmt nicht.");
  }
  if (["weak_password", "same_password"].includes(fehler.code)) return amFeld(neu, authFehlerText(fehler));
  // Ohne Antwort beim Setzen kann das neue Passwort trotzdem schon gelten
  const unklar = fehler.schritt === "setzen" && (fehler.status === 0 || fehler.status >= 500);
  fehlerZeigen(unklar
    ? "Wir sind nicht sicher, ob dein neues Passwort gespeichert ist. Versuche es noch einmal. Stimmt dein aktuelles Passwort dann nicht mehr, gilt schon das neue."
    : authFehlerText(fehler));
  $('#passwort-formular button[type="submit"]').focus();
}
