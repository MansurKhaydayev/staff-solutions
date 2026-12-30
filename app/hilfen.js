// Kleine Hilfen für alle Seiten der App.
import { datumAT, euro } from "./fristen.js";
import { heuteWien } from "./frist.js";

export const $ = (sel, wurzel = document) => wurzel.querySelector(sel);

// Text sicher in HTML einsetzen
export function text(wert) {
  return String(wert ?? "").replace(/[&<>"']/g, (z) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[z]);
}

export const ART = { vollzeit: "Vollzeit", teilzeit: "Teilzeit", geringfuegig: "Geringfügig" };
export const stunden = (n) => `${Number(n).toLocaleString("de-DE")} Stunden`;
export const geld = (n) => (n === null || n === undefined ? "offen" : `€ ${euro(n)}`);
// Datum anzeigen. Ein Zeitstempel (mit Uhrzeit und Zeitzone) zählt mit seinem Tag in Wien: 23:30 UTC ist dort schon morgen.
export function datum(iso) {
  if (!iso) return "–";
  const wert = String(iso);
  const zeitpunkt = /T\d\d:.*(Z|[+-]\d\d(:?\d\d)?)$/.test(wert) ? new Date(wert.replace(/([+-]\d\d)$/, "$1:00")) : null;
  return datumAT(zeitpunkt && !Number.isNaN(zeitpunkt.getTime()) ? heuteWien(zeitpunkt) : wert.slice(0, 10));
}

// Knopf sperren, solange die Arbeit läuft: ein Doppelklick sendet nur einmal
export async function einmal(knopf, arbeit) {
  if (knopf.disabled) return;
  knopf.disabled = true;
  try {
    await arbeit();
  } finally {
    knopf.disabled = false;
  }
}

// Tage von a bis b (ISO-Daten)
export const tageZwischen = (a, b) => Math.round((new Date(`${b}T00:00:00Z`) - new Date(`${a}T00:00:00Z`)) / 86400000);

// Definitionsliste aus [Bezeichnung, Wert-HTML]-Paaren
export const liste = (paare) =>
  `<dl class="angaben">${paare.filter(Boolean).map(([b, w]) => `<div><dt>${text(b)}</dt><dd>${w}</dd></div>`).join("")}</dl>`;

// Anfangsbuchstaben für den Avatar: von jedem Namen das ganze erste Zeichen (ein Emoji besteht aus zwei Teilen)
export const initialen = (...namen) => namen.map((n) => [...String(n ?? "").trim()][0] || "").join("").toUpperCase();

// Mail-Adresse als HTML: Umbruch vor @ erlaubt, bei langen Teilen auch vor Punkten. <wbr> ist unsichtbar und wird nicht mitkopiert.
export const mailUmbruch = (email) =>
  String(email).split("@").map((teil) => (teil.length > 20 ? teil.split(".").map(text).join("<wbr>.") : text(teil))).join("<wbr>@");

// Jede Person bekommt dauerhaft ihre eigene Avatar-Farbe (aus dem Namen berechnet), das macht Listen lebendiger
export function avatarFarbe(name) {
  let n = 0;
  for (const z of String(name || "")) n = (n * 31 + z.charCodeAt(0)) % 997;
  return `av-${(n % 6) + 1}`;
}

// Tageszeit-Gruß
export function tagesgruss(stunde = new Date().getHours()) {
  if (stunde < 5) return "Gute Nacht";
  if (stunde < 11) return "Guten Morgen";
  if (stunde < 18) return "Schönen Tag";
  return "Guten Abend";
}
