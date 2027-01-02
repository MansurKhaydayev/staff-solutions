import * as api from "./api.js";
import { fristende, datumAT, euro } from "./fristen.js";
import { dienstzettelPruefen, heuteIso, normalisiert, saeubern, tageVersetzt } from "./pruefungen.js";
import { einstellungenZeigen } from "./einstellungen.js";
import { akteZeigen, akteVergessen } from "./akte.js";
import { offenePunkteZeigen } from "./offene_punkte.js";
import { mappeZeigen } from "./mappe.js";
import { arbeitgeberZeigen } from "./arbeitgeber.js";
import { startseiteZeigen } from "./startseite.js";
import { auswertungZeigen } from "./auswertung.js";
import { organigrammZeigen } from "./organigramm.js";
import { menueEinrichten } from "./menue.js";
import { avatarFarbe, initialen, mailUmbruch, tagesgruss, text } from "./hilfen.js";
import { statusEtikett, imDienst } from "./akte_austritt.js";
import { fehlerzeilenAnlegen, feldMeldungSetzen } from "./feldfehler.js";
import { sucheEinrichten, normalisieren } from "./suche.js";
import { csvAus, exportDateiname, telefonText } from "./export.js";
import { passwortAendernEinrichten, passwortDialogBeenden } from "./passwort_aendern.js";
import { untaetigEinrichten } from "./untaetig.js";
import { anmeldeFehler, anmeldeInfo, demoVorbereiten, linkAusAdresse, passwoerterLeeren, zugangEinrichten, zugangZeigen } from "./zugang.js";

const $ = (sel) => document.querySelector(sel);

// Daten, die beim Start geladen werden
const stand = {
  profil: null,
  organisation: null,
  standorte: [],          // alle sichtbaren Standorte
  erfassbareStandorte: [],// wo diese Person Mitarbeiter anlegen darf
  gesellschaften: new Map(),
  tarifzonen: new Map(),
  funktionen: [],         // alle
  erfassbareFunktionen: [],
  bruttoTabelle: [],      // nur für das Büro sichtbar
  liste: [],              // Mitarbeiterliste (geladen)
};

// Gruppe der eigenen Rolle (Datenbank: rollen_recht.gruppe = zentrale | leitung | sonstige)
const istZentrale = () => stand.recht?.gruppe === "zentrale";
const istLeitung = () => stand.recht?.gruppe === "leitung";

// Felder, die der Nutzer schon verlassen hat: nur dort zeigen wir Fehler sofort
const beruehrt = new Set();
let absendenVersucht = false;

// ------------------------------------------------------------------ Start

document.addEventListener("DOMContentLoaded", () => {
  if (api.angemeldet()) warteansicht("Wird geladen …");   // bei langsamem Netz keine leere Seite
  // Ein Link aus einer Mail hat Vorrang: ein noch laufender Start darf ihn nicht überdecken
  zugangEinrichten({ start, abmelden, anmeldungZeigen: () => { startLauf++; personVergessen(); ansicht("anmeldung"); } });
  $("#abmelden").addEventListener("click", abmelden);
  passwortAendernEinrichten();
  menueEinrichten();
  const gruss = $("#tagesgruss");
  if (gruss) gruss.textContent = tagesgruss();

  const form = $("#dienstzettel");
  fehlerzeilenAnlegen(form);
  form.addEventListener("input", () => { doppeltZeigen(null); aktualisieren(); });
  form.addEventListener("reset", () => { doppeltZeigen(null); vorgang = null; });
  form.addEventListener("change", (e) => {
    doppeltZeigen(null);
    beruehrt.add(e.target.name);
    if (e.target.name === "funktion") standorteFuellen();
    aktualisieren();
  });
  form.addEventListener("focusout", (e) => {
    if (e.target.name) beruehrt.add(e.target.name);
    aktualisieren();
  });
  form.addEventListener("submit", (e) => { e.preventDefault(); speichern(); });
  $("#liste-export").addEventListener("click", listeExportieren);
  $("#naechster").addEventListener("click", neuesFormular);
  document.querySelector('[data-ziel="erfassen"]').addEventListener("click", () => {
    if (!$("#seite-erfassen").hidden) formularBereit();   // Seite schon offen: Die Adresse ändert sich nicht
  });

  // Enter in Such- und Auswahlfeldern lädt die Seite nicht neu (onsubmit im HTML sperrt die Sicherheitsregel)
  for (const id of ["#filter", "#aw-steuerung", "#organigramm-filter"]) $(id).addEventListener("submit", (e) => e.preventDefault());
  const filter = $("#filter");
  filter.addEventListener("input", listeZeigen);
  // Das Suchfeld meldet beim Verlassen noch einmal „change“: Neu zeichnen nähme dem Klick auf einen Namen sein Ziel weg
  filter.addEventListener("change", (e) => { if (e.target.name !== "suche") listeZeigen(); });

  window.addEventListener("hashchange", () => {
    if (linkAusAdresse()) return;
    if (!$("#ansicht-programm").hidden) seiteZeigen();   // vor der Anmeldung gibt es keine Seiten
  });
  // Auch wenn die Sitzung schon anders geendet hat: Solange Daten zu sehen sind, zählt die Zeit
  untaetigEinrichten({ aktiv: () => api.angemeldet() || !$("#ansicht-programm").hidden, person: () => api.benutzer()?.id, beenden: wegenPauseAbmelden });
  api.beiAbmeldungWoanders(() => (linkOffen() ? personVergessen() : allesLeeren(async () => {})));
  pausenHinweis();
  // „Zurück“ nach dem Abmelden: Der Browser könnte die alte Seite samt Daten aus dem Zwischenspeicher zeigen
  window.addEventListener("pageshow", (e) => { if (e.persisted) location.reload(); });
  if (!linkAusAdresse()) start();
});

let startLauf = 0;
let gezeigtFuer;   // wessen Daten diese Seite schon gezeigt hat

// vorbereitet = true: Die Demo-Firma wurde gerade angelegt (nicht noch einmal versuchen)
async function start(vorbereitet = false) {
  const lauf = ++startLauf;
  const ueberholt = () => lauf !== startLauf;
  if (!api.angemeldet()) return ansicht("anmeldung");
  // Jetzt jemand anderes, ohne dass abgemeldet wurde (z. B. Sitzung abgelaufen): Die Anmeldung übersteht das Neuladen
  if (gezeigtFuer && gezeigtFuer !== api.benutzer()?.id) return neuLaden();
  try {
    const demoBis = await demoEnde();
    if (ueberholt()) return;
    if (!api.angemeldet()) return ansicht("anmeldung");   // Sitzung ist inzwischen abgelaufen
    if (demoBis && demoBis <= new Date()) {
      await api.abmelden().catch(() => {});
      anmeldeFehler(`Deine Demo ist am ${tagInWien(demoBis)} abgelaufen. ` +
        "Die Demo-Firma wird gelöscht. Eine neue Demo mit derselben E-Mail-Adresse ist etwa eine Stunde nach dem Ablauf möglich. " +
        "Für einen echten Zugang melde dich bitte bei uns.");
      return ansicht("anmeldung");
    }
    await stammdatenLaden();
    if (ueberholt()) return;
    stand.demoBis = demoBis;   // Startseite zeigt in Demos, wo man die Mappe ausprobieren kann
    demoHinweisZeigen(demoBis);
    gezeigtFuer = api.benutzer()?.id;
    ansicht("programm");
    seiteZeigen();
  } catch (fehler) {
    if (ueberholt()) return;
    if (fehler.status === 401) return ansicht("anmeldung");
    // E-Mail bestätigt, aber noch keine Demo-Firma (app_metadata setzt nur der Server)
    if (fehler.code === "kein_profil" && !vorbereitet && api.benutzer()?.app_metadata?.demo === true) {
      ansicht("anmeldung");
      return demoVorbereiten();
    }
    anmeldeFehler(fehler.message);
    ansicht("anmeldung");
  }
}

// Demo-Zugang von der öffentlichen Startseite: bis wann er gilt (null = echter Zugang)
async function demoEnde() {
  try {
    const bis = await api.funktion("mein_demo_ende");
    return bis ? new Date(bis) : null;
  } catch {
    return null; // ältere Datenbank ohne Demo-Funktion: wie ein echter Zugang
  }
}

const tagInWien = (zeitpunkt) => zeitpunkt.toLocaleDateString("de-AT", { timeZone: "Europe/Vienna" });

function demoHinweisZeigen(bis) {
  const el = $("#demo-hinweis");
  el.hidden = !bis;
  if (!bis) return;
  const tage = Math.max(1, Math.ceil((bis - new Date()) / 86400000));
  el.textContent = `Demo bis ${tagInWien(bis)} · noch ${tage === 1 ? "1 Tag" : `${tage} Tage`}`;
}

// Solange weder Anmeldung noch Programm zu sehen sind, sagt eine Zeile, was gerade passiert
function warteansicht(hinweis) {
  $("#ansicht-anmeldung").hidden = true;
  $("#ansicht-programm").hidden = true;
  $("#warteansicht")?.remove();
  const el = document.createElement("main");
  el.id = "warteansicht";
  el.className = "seite";
  el.innerHTML = `<p class="leer-zustand wartet" role="status">${text(hinweis)}</p>`;
  document.body.append(el);
}

function ansicht(name) {
  $("#warteansicht")?.remove();
  $("#ansicht-anmeldung").hidden = name !== "anmeldung";
  $("#ansicht-programm").hidden = name !== "programm";
  if (name !== "anmeldung") return;
  document.title = "Staff-Solutions";
  passwortDialogBeenden();
  zugangZeigen("anmelden", null);
}

// ------------------------------------------------------------------ Abmelden (Anmelden: zugang.js)

// Die nächste Person sieht nichts von der vorigen (Liste, Export, Suche)
function personVergessen() {
  stand.liste = [];
  stand.angezeigt = null;
  stand.listeGeladenAm = 0;
  sucheZuruecksetzen();
  document.querySelectorAll("#ansicht-programm form").forEach((f) => f.reset());
}

// Auf Wunsch abmelden: auf allen Geräten
function abmelden() {
  return allesLeeren(() => api.abmelden());
}

// Eine Stunde ohne Eingabe (untaetig.js): nur dieses Gerät abmelden und nach dem Neuladen sagen, warum
const PAUSE = "staff-solutions-pause";
const PAUSE_TEXT = "Du warst eine Stunde nicht aktiv, darum haben wir dich abgemeldet. Nicht Gespeichertes gib bitte noch einmal ein.";
function wegenPauseAbmelden() {
  return allesLeeren(() => api.abmelden("local"), true);
}

// Zuerst die Daten vom Bildschirm, dann beim Server abmelden, dann die Seite frisch laden: So bleibt nichts von der
// vorigen Person in einem Formular oder im Speicher.
async function allesLeeren(beimServer, pause = false) {
  startLauf++;
  personVergessen();
  passwoerterLeeren();
  ansicht("anmeldung");
  if (pause) anmeldeInfo(PAUSE_TEXT);
  const karte = $(".anmelde-karte");
  karte.inert = true;   // was man jetzt eintippt, ginge beim Neuladen verloren
  // Höchstens 4 Sekunden warten: Hier im Browser ist man schon abgemeldet
  await Promise.race([beimServer().catch(() => {}), new Promise((r) => setTimeout(r, 4000))]);
  karte.inert = false;
  if (linkOffen()) $("#neu-formular").hidden ? $("#bestaetigen-knopf").focus() : $("#neu-passwort").focus();
  neuLadenSobaldErreichbar(pause);
}

// Ohne Internet käme beim Neuladen die Fehlerseite des Browsers. Darum zuerst nachsehen und sonst alle 5 Sekunden wieder.
// Kommt inzwischen ein Link aus einer Mail (sein Schlüssel ginge verloren) oder meldet sich jemand an, entfällt es:
// Bei einer anderen Person lädt start() die Seite neu.
async function neuLadenSobaldErreichbar(pause) {
  const erreichbar = await Promise.race([
    fetch(location.pathname, { method: "HEAD", cache: "no-store" }).then(() => true, () => false),
    new Promise((r) => setTimeout(r, 3000, false)),
  ]);
  if ($("#anmelde-formular").hidden || api.angemeldet()) return;
  if (!erreichbar) return setTimeout(neuLadenSobaldErreichbar, 5000, pause);
  if (pause) try { sessionStorage.setItem(PAUSE, "1"); } catch { /* dann ohne Hinweis */ }
  neuLaden();
}

// Ist gerade ein Link aus einer Mail offen (neues Passwort oder E-Mail bestätigen)?
const linkOffen = () => !$("#ansicht-anmeldung").hidden && !($("#neu-formular").hidden && $('[data-zugang="bestaetigen"]').hidden);

function neuLaden() {
  location.replace(location.pathname);
}

function pausenHinweis() {
  try {
    if (!sessionStorage.getItem(PAUSE)) return;
    sessionStorage.removeItem(PAUSE);
  } catch { return; }
  setTimeout(() => anmeldeInfo(PAUSE_TEXT), 100);   // erst wenn die Anmeldung zu sehen ist, sonst wird es nicht vorgelesen
}

// ------------------------------------------------------------------ Stammdaten

async function stammdatenLaden() {
  const user = api.benutzer();
  const profile = await api.lesen("profil", `select=*&user_id=eq.${user.id}`);
  if (!profile.length) {
    throw new api.ApiFehler("Dein Zugang ist noch keiner Firma zugeordnet. Bitte das Personalbüro, dir eine Rolle zu geben.", 403, "kein_profil");
  }
  stand.profil = profile[0];

  // Rechte der eigenen Rolle (und aller Rollen, für die Einstellungen)
  stand.rechte = await api.lesen("rollen_recht", "select=*");
  stand.recht = stand.rechte.find((r) => r.rolle === stand.profil.rolle) || {};
  const leitung = istLeitung();

  const [orgs, standorte, gesellschaften, zonen, funktionen, brutto, zust, begriffe] = await Promise.all([
    api.lesen("organisation", "select=id,name,probezeit_monate,befristung_monate,vollzeit_stunden,geringfuegig_grenze,max_stunden_tag," +
      "anmeldung_stichzeit,tage_dazwischen_vor,tage_dazwischen_nach,abmeldefrist_tage,buero_email,vertrag_in_mappe,vertrag_ab"),
    api.lesen("standort", "select=id,name,art,vertragsbezeichnung,gesellschaft_id,tarifzone_id&order=name"),
    api.lesen("gesellschaft", "select=id,name,strasse,plz,ort"),
    api.lesen("tarifzone", "select=id,name"),
    // Spalte organigramm gibt es erst mit Migration 047: ohne sie wie bisher laden
    api.lesen("funktion", "select=id,name,bereich,anlegen_durch,leiterzulage_moeglich,taetigkeit,organigramm&order=name")
      .catch(() => api.lesen("funktion", "select=id,name,bereich,anlegen_durch,leiterzulage_moeglich,taetigkeit&order=name")),
    stand.recht.sieht_entgelt ? api.lesen("brutto_tabelle", "select=tarifzone_id,netto,brutto,gueltig_ab&order=gueltig_ab.desc")
               : Promise.resolve([]),
    leitung ? api.lesen("zustaendigkeit", "select=standort_id") : Promise.resolve(null),
    api.lesen("begriff", "select=schluessel,einzahl,mehrzahl").catch(() => []),
  ]);

  stand.organisation = orgs[0];
  stand.gesellschaften = new Map(gesellschaften.map((g) => [g.id, g]));
  stand.tarifzonen = new Map(zonen.map((z) => [z.id, z]));
  stand.funktionen = funktionen;
  stand.standorte = standorte;
  stand.bruttoTabelle = brutto;
  stand.begriffe = begriffeAus(begriffe);

  if (!stand.recht.darf_anlegen) {
    stand.erfassbareStandorte = [];
    stand.erfassbareFunktionen = [];
  } else if (istZentrale()) {
    stand.erfassbareStandorte = standorte;
    stand.erfassbareFunktionen = funktionen;
  } else if (leitung) {
    const meine = new Set(zust.map((z) => z.standort_id));
    stand.erfassbareStandorte = standorte.filter((s) => meine.has(s.id) && s.art === "standort");
    stand.erfassbareFunktionen = funktionen.filter((f) => (f.anlegen_durch || []).includes(stand.profil.rolle));
  } else {
    stand.erfassbareStandorte = [];
    stand.erfassbareFunktionen = [];
  }

  stand.meineStandorte = zust ? zust.map((z) => z.standort_id) : null;
  stand.zentrale = istZentrale();
  stand.leitung = leitung;
  stand.rollenText = rolleText(stand.profil.rolle);
  $("#wer").textContent = `${user.email}, ${stand.rollenText}`;
  const darfErfassen = stand.erfassbareFunktionen.length > 0;
  document.querySelector('[data-ziel="erfassen"]').hidden = !darfErfassen;
  $("#liste-neu").hidden = !darfErfassen;
  document.querySelector('[data-ziel="einstellungen"]').hidden = !einstellungenErlaubt();
  document.querySelector('[data-ziel="offen"]').hidden = !darfOffenePunkte();
  document.querySelector('[data-ziel="organigramm"]').hidden = !darfOrganigramm();
  document.querySelector('[data-ziel="unterschreiben"]').hidden = !stand.recht.darf_arbeitgeber_unterschreiben;
  $('#filter option[value="befristung"]').hidden = !stand.recht.sieht_personendaten;
  $("#liste-export").hidden = !stand.recht.darf_liste_export;

  funktionenFuellen();
  standorteFuellen();
  filterFuellen();
  sucheZuruecksetzen = sucheEinrichten({
    liste: () => stand.liste || [],
    laden: verzeichnisLaden,
    veraltet: () => Date.now() - (stand.listeGeladenAm || 0) > 60000,
    aktiv: (z) => imDienst(z.status, z.austritt, heuteIso()),
    beschreiben: trefferText,
    oeffnen: (id) => { location.hash = `#akte/${id}/uebersicht`; },
  });
}

let sucheZuruecksetzen = () => {};

// Zweite Zeile eines Suchtreffers: Funktion · Arbeitsort · Status
function trefferText(z) {
  const heute = heuteIso();
  const s = stand.standorte.find((x) => x.id === z.heimstandort_id);
  const etikett = statusEtikett(z.status, z, heute);
  const status = etikett ? etikett.text
    : z.austritt && z.austritt < heute ? `Austritt ${datumAT(z.austritt)}`
      : z.angemeldet === false ? "noch nicht angemeldet" : "";
  return [stand.funktionen.find((f) => f.id === z.funktion_id)?.name, s?.name || s?.vertragsbezeichnung, status]
    .filter(Boolean).join(" · ");
}

// Anzeigewörter der Firma (Tabelle begriff); fehlt eine Zeile, gelten die bisherigen Wörter
const BEGRIFFE_STANDARD = { standort: { einzahl: "Studio", mehrzahl: "Studios" }, zentrale: { einzahl: "Büro", mehrzahl: "Büro" } };
function begriffeAus(zeilen) {
  const b = structuredClone(BEGRIFFE_STANDARD);
  for (const z of zeilen || []) b[z.schluessel] = { einzahl: z.einzahl, mehrzahl: z.mehrzahl };
  return b;
}

function rolleText(rolle) {
  return stand.rechte?.find((r) => r.rolle === rolle)?.bezeichnung || rolle;
}

function funktionenFuellen() {
  const select = $('select[name="funktion"]');
  const vorher = select.value;
  select.innerHTML = '<option value="">Bitte wählen</option>' +
    stand.erfassbareFunktionen.map((f) => `<option value="${f.id}">${text(f.name)}</option>`).join("");
  // Nach einer Änderung in den Einstellungen wird neu gefüllt: die Wahl im angefangenen Dienstzettel bleibt
  if (stand.erfassbareFunktionen.some((f) => f.id === vorher)) select.value = vorher;
}

// Arbeitsorte passend zur gewählten Funktion (Funktionen der Zentrale nur in der Zentrale und umgekehrt)
function standorteFuellen() {
  const select = $('select[name="standort"]');
  const vorher = select.value;
  const funktion = stand.funktionen.find((f) => f.id === $('select[name="funktion"]').value);
  const passend = stand.erfassbareStandorte.filter((s) =>
    !funktion || (funktion.bereich === "zentrale" ? s.art === "zentrale" : s.art !== "zentrale"));
  select.innerHTML = `<option value="">${funktion ? "Bitte wählen" : "Zuerst Funktion wählen"}</option>` +
    passend.map((s) => `<option value="${s.id}">${text(s.vertragsbezeichnung || s.name)}</option>`).join("");
  if (passend.some((s) => s.id === vorher)) select.value = vorher;
  else if (passend.length === 1) select.value = passend[0].id;
  select.disabled = !funktion;
}

// ------------------------------------------------------------------ Seiten

const SEITEN = ["start", "auswertung", "erfassen", "mitarbeiter", "organigramm", "offen", "unterschreiben", "akte", "mappe", "einstellungen"];
const darfOffenePunkte = () => istZentrale() || istLeitung();
// Organigramm: jede Rolle. Die Datenbank liefert nur, was die Rolle sehen darf
// (Mitarbeiter: die eigene Studio- und Regionalleitung).
const darfOrganigramm = () => Boolean(stand.recht.reichweite);

// Einstellungen: wer verwaltet, oder wer das Recht „Analyse herunterladen“ vergeben darf (sieht dann nur diesen Teil)
const einstellungenErlaubt = () => Boolean(stand.recht.darf_verwalten || stand.recht.vergibt_analyse_export);

// Titel im Browser-Reiter je Seite (nie Personennamen: Reiter und Verlauf sieht auch, wer daneben steht)
const SEITENTITEL = { start: "Startseite", auswertung: "Auswertung", erfassen: "Dienstzettel erfassen", mitarbeiter: "Mitarbeiter",
  organigramm: "Organigramm", offen: "Offene Punkte", unterschreiben: "Zu unterschreiben", akte: "Personalakte",
  mappe: "Unterschriftsmappe", einstellungen: "Einstellungen" };
let offeneSeite = null;   // zuletzt gezeigte Seite, bei Akte und Mappe mit der Person

function seiteZeigen() {
  const [teil, ...rest] = (location.hash.replace("#", "") || "start").split("/");
  let ziel = teil;
  if (!SEITEN.includes(ziel)) ziel = "start";
  if (ziel === "erfassen" && !stand.erfassbareFunktionen.length) ziel = "mitarbeiter";
  if (ziel === "einstellungen" && !einstellungenErlaubt()) ziel = "mitarbeiter";
  if ((ziel === "akte" || ziel === "mappe") && !rest[0]) ziel = "mitarbeiter";
  if (ziel === "offen" && !darfOffenePunkte()) ziel = "mitarbeiter";
  if (ziel === "organigramm" && !darfOrganigramm()) ziel = "mitarbeiter";
  if (ziel === "unterschreiben" && !stand.recht.darf_arbeitgeber_unterschreiben) ziel = "mitarbeiter";
  for (const name of SEITEN) $(`#seite-${name}`).hidden = name !== ziel;
  // In der Akte bleibt "Mitarbeiter" in der Navigation markiert
  const navZiel = ziel === "akte" || ziel === "mappe" ? "mitarbeiter" : ziel;
  document.querySelectorAll(".navigation a").forEach((a) => {
    if (a.dataset.ziel === navZiel) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  });
  let geladen = null;
  if (ziel === "akte") geladen = akteZeigen(stand, rest[0], rest[1]);
  else akteVergessen();
  if (ziel === "erfassen") formularBereit();
  if (ziel === "mappe") geladen = mappeZeigen(stand, rest[0]);
  if (ziel === "unterschreiben") arbeitgeberZeigen(stand);
  if (ziel === "offen") offenePunkteZeigen(stand);
  if (ziel === "organigramm") organigrammZeigen(stand, verzeichnisLaden);
  if (ziel === "mitarbeiter") listeLaden();
  if (ziel === "start") startseiteZeigen(stand, { offenePunkte: darfOffenePunkte() });
  if (ziel === "auswertung") auswertungZeigen(stand);
  if (ziel === "einstellungen") einstellungenZeigen(stand, async () => { await stammdatenLaden(); });

  // Vorleseprogramme: Seitentitel, und nach einem Seitenwechsel steht der Fokus auf der Überschrift.
  // Nicht beim ersten Laden, nicht beim Reiterwechsel in derselben Akte und nicht, wenn inzwischen etwas anderes gewählt wurde.
  document.title = `${SEITENTITEL[ziel]} · Staff-Solutions`;
  const zurUeberschrift = (optionen) => {
    const titel = $(`#seite-${ziel} h1`);
    if (!titel) return;
    titel.tabIndex = -1;
    titel.focus(optionen);
  };
  // Die Adresse wählt die Seite: Der Sprunglink darf sie nicht ändern
  $("#sprung-inhalt").onclick = (e) => { e.preventDefault(); zurUeberschrift(); };
  const seite = ziel === "akte" || ziel === "mappe" ? `${ziel}/${rest[0]}` : ziel;
  const gewechselt = offeneSeite !== null && offeneSeite !== seite;
  offeneSeite = seite;
  if (!gewechselt) return;
  const vorher = document.activeElement;
  const fokus = () => {
    if (offeneSeite === seite && [vorher, document.body].includes(document.activeElement)) zurUeberschrift({ preventScroll: true });
  };
  if (geladen) geladen.finally(fokus);   // Name und Überschrift kommen erst mit den Daten
  else fokus();
}

// ------------------------------------------------------------------ Formular lesen und prüfen

function formWerte() {
  const f = $("#dienstzettel").elements;
  return {
    funktion: f.funktion.value, standort: f.standort.value,
    eintritt: f.eintritt.value, beschaeftigungsart: f.beschaeftigungsart.value,
    wochenstunden: f.wochenstunden.value, arbeitstage: f.arbeitstage.value,
    anrede: f.anrede.value, vorname: f.vorname.value, nachname: f.nachname.value,
    geburtsdatum: f.geburtsdatum.value, strasse: f.strasse.value, plz: f.plz.value, ort: f.ort.value,
    telefon: f.telefon.value, email: f.email.value, staatsangehoerigkeit: f.staatsangehoerigkeit.value,
    netto: f.netto.value, leiterzulage: $("#feld-zulage").hidden ? "" : f.leiterzulage.value,
    sonderzahlung: f.sonderzahlung.checked,
    svNummer: f.sv_nummer.value, svNachreichen: f.sv_nachreichen.checked,
    iban: f.iban.value, bic: f.bic.value,
    dringend: f.dringend.checked, dringendGrund: f.dringend_grund.value,
  };
}

function auswahl(w) {
  return {
    funktion: stand.funktionen.find((x) => x.id === w.funktion) || null,
    standort: stand.standorte.find((x) => x.id === w.standort) || null,
  };
}

// Fehlertext direkt unter dem Feld anzeigen oder leeren.
// Das Meldungsfeld bleibt immer stehen (siehe feldfehler.js), damit nichts verrutscht.
function feldMeldung(feld, meldung) {
  feldMeldungSetzen(feld, feld.closest("label")?.querySelector(":scope > .feld-fehler"), meldung);
}

function aktualisieren() {
  const form = $("#dienstzettel");
  const w = formWerte();
  const a = auswahl(w);

  $("#feld-zulage").hidden = !a.funktion?.leiterzulage_moeglich;
  form.elements.sv_nummer.disabled = w.svNachreichen;
  $("#dringend-grund-feld").hidden = !w.dringend;
  if (w.svNachreichen) form.elements.sv_nummer.value = "";

  const fehler = dienstzettelPruefen(w, stand.organisation, a, new Date(), stand.begriffe);
  for (const feld of form.elements) {
    if (!feld.name || feld.type === "submit") continue;
    const zeigen = absendenVersucht || beruehrt.has(feld.name);
    feldMeldung(feld, zeigen ? fehler[feld.name] : null);
  }
  if (!Object.keys(fehler).length) $("#speicher-fehler").hidden = true;

  rechnungZeigen(w);
  vorschauZeigen(w, a);
  return fehler;
}

// Zeigt die Arbeitszeit als Rechnung, damit Unstimmigkeiten sofort auffallen
function rechnungZeigen(w) {
  const el = $("#rechnung-stunden");
  const stunden = Number(w.wochenstunden);
  const tage = Number(w.arbeitstage);
  if (stunden > 0 && tage >= 1) {
    const proTag = (stunden / tage).toLocaleString("de-DE", { maximumFractionDigits: 2 });
    el.textContent = `${stunden.toLocaleString("de-DE")} Stunden an ${tage} ${tage === 1 ? "Tag" : "Tagen"} ` +
      `= ${proTag} Stunden pro Arbeitstag`;
    el.hidden = false;
  } else {
    el.hidden = true;
  }
}

// ------------------------------------------------------------------ Vorschau (markierte Spalte)

const markiert = (wert, zusatz = "") =>
  `<span class="wert">${text(wert)}</span>${zusatz ? `<small>${text(zusatz)}</small>` : ""}`;
const leer = (t) => `<span class="leer">${text(t)}</span>`;
const setze = (id, html) => { $(id).innerHTML = html; };

function vorschauZeigen(w, { standort, funktion }) {
  if (standort) {
    const g = stand.gesellschaften.get(standort.gesellschaft_id);
    setze("#a-gmbh", markiert(g.name, [g.strasse, [g.plz, g.ort].filter(Boolean).join(" ")].filter(Boolean).join(", ")));
    setze("#a-arbeitsort", markiert(standort.vertragsbezeichnung || standort.name));
  } else {
    setze("#a-gmbh", leer("Arbeitsort wählen"));
    setze("#a-arbeitsort", leer("Arbeitsort wählen"));
  }

  const monate = stand.organisation?.befristung_monate ?? 3;
  if (w.eintritt && monate > 0) {
    setze("#a-befristung", markiert(datumAT(fristende(w.eintritt, monate)), `${monate} Monate ab Dienstantritt`));
  } else {
    setze("#a-befristung", leer(w.eintritt ? "unbefristet" : "Dienstantritt eintragen"));
  }

  const netto = w.netto === "" ? null : Number(w.netto);
  if (!stand.recht.sieht_entgelt) {
    setze("#a-brutto", leer("ermittelt das Personalbüro"));
  } else if (netto === null || !standort || !w.eintritt) {
    setze("#a-brutto", leer("Arbeitsort, Dienstantritt und Netto eintragen"));
  } else {
    const treffer = stand.bruttoTabelle.find((b) =>
      b.tarifzone_id === standort.tarifzone_id && Number(b.netto) === netto && b.gueltig_ab <= w.eintritt);
    const zone = stand.tarifzonen.get(standort.tarifzone_id)?.name;
    setze("#a-brutto", treffer
      ? markiert(`€ ${euro(treffer.brutto)}`, `Brutto-Tabelle, Tarifzone ${zone}`)
      : leer(`Nicht in der Tabelle (Tarifzone ${zone}). Wird als offen markiert.`));
  }

  const vereinbarungen = [];
  if (w.sonderzahlung) vereinbarungen.push("Sonderzahlungen (13./14. Gehalt)");
  if (funktion?.leiterzulage_moeglich && Number(w.leiterzulage) > 0) {
    vereinbarungen.push(`Leiterzulage € ${euro(w.leiterzulage)} netto`);
  }
  setze("#a-vereinbarungen", vereinbarungen.length ? vereinbarungen.map((v) => markiert(v)).join("<br>") : leer("keine"));
}

// ------------------------------------------------------------------ Speichern

// Nummer für genau diese Angaben: Noch einmal gesendet erkennt die Datenbank sie wieder und legt nichts doppelt an
let vorgang = null;   // { inhalt, nummer, gefragt: der Hinweis auf eine mögliche doppelte Person war zu sehen }
function vorgangFuer(parameter) {
  const inhalt = JSON.stringify(parameter);
  if (vorgang?.inhalt !== inhalt) vorgang = { inhalt, nummer: crypto.randomUUID(), gefragt: false };
  return vorgang;
}

// Rückgabe: { dienstverhaeltnis_id } oder { doppelt: [...] } (dann ist nichts gespeichert)
async function dienstzettelSenden(parameter, trotzdem) {
  const meiner = vorgangFuer(parameter);
  try {
    // „Trotzdem“ gilt nur für die Angaben, zu denen der Hinweis kam
    const antwort = await api.funktion("dienstzettel_speichern",
      { p_vorgang: meiner.nummer, p_angaben: parameter, p_trotzdem: trotzdem && meiner.gefragt });
    if (antwort.doppelt) meiner.gefragt = true;
    return antwort;
  } catch (fehler) {
    if (fehler.status !== 404) throw fehler;
    // Datenbank noch ohne Migration 054: speichern wie bisher
    return { dienstverhaeltnis_id: await api.funktion("dienstzettel_erfassen", parameter) };
  }
}

// Hinweis beim Speichern-Knopf: Diese Person könnte es schon geben (null = ausblenden)
function doppeltZeigen(personen) {
  const el = $("#doppelt-hinweis");
  el.hidden = !personen;
  $("#speichern").hidden = Boolean(personen);   // noch einmal speichern brächte nur denselben Hinweis
  if (!personen) { el.innerHTML = ""; return; }
  const heute = heuteIso();
  el.innerHTML = `
    <p><strong>Diese Person gibt es vielleicht schon. Gespeichert ist noch nichts.</strong></p>
    <ul class="hinweise">${personen.map((p) => `<li><a href="#akte/${text(p.dienstverhaeltnis_id)}/uebersicht">${text(`${p.vorname} ${p.nachname}`)}</a>, ${
      text(p.arbeitsort)}, ab ${datumAT(p.eintritt)}${
      p.austritt ? `, ${p.austritt < heute ? "ausgetreten" : "Austritt"} am ${datumAT(p.austritt)}` : ""}</li>`).join("")}</ul>
    <p class="hinweis">Leg sie nur neu an, wenn es jemand anderes ist oder eine Wiedereinstellung.</p>
    <button type="button" class="knopf knopf-haupt">Trotzdem neu anlegen</button>`;
  el.querySelector("button").addEventListener("click", () => speichern(true));
  el.focus({ preventScroll: true });   // der Speichern-Knopf ist jetzt weg
  el.scrollIntoView({ block: "nearest" });   // am Handy läge der Knopf sonst unter dem Bildschirmrand
}

const UNGEWISS = "Die Verbindung ist abgebrochen. Vielleicht ist der Dienstzettel trotzdem schon gespeichert. " +
  "Sieh bitte zuerst in der Mitarbeiterliste nach. Steht die Person dort nicht, speichere noch einmal.";
// Keine Antwort (0), oder ein Zwischen-Server hat aufgegeben: Die Datenbank kann trotzdem gespeichert haben
const antwortVerloren = (status) => status === 0 || status === 502 || status === 504 || (status >= 520 && status <= 524);

async function speichern(trotzdem = false) {
  absendenVersucht = true;
  const fehler = aktualisieren();
  const fehlerEl = $("#speicher-fehler");
  const anzahl = Object.keys(fehler).length;
  if (anzahl) {
    fehlerEl.textContent = anzahl === 1
      ? "1 Angabe fehlt oder stimmt nicht. Sie ist rot markiert."
      : `${anzahl} Angaben fehlen oder stimmen nicht. Sie sind rot markiert.`;
    fehlerEl.hidden = false;
    $('#dienstzettel [aria-invalid="true"]')?.focus();
    return;
  }

  const w = formWerte();
  const leerZuNull = (v) => saeubern(v) || null;
  const parameter = {
    p_standort_id: w.standort,
    p_funktion_id: w.funktion,
    p_vorname: normalisiert("vorname", w.vorname),
    p_nachname: normalisiert("nachname", w.nachname),
    p_eintritt: w.eintritt,
    p_beschaeftigungsart: w.beschaeftigungsart,
    p_wochenstunden: Number(w.wochenstunden),
    p_arbeitstage_woche: Number(w.arbeitstage),
    p_netto: Number(w.netto),
    p_anrede: w.anrede,
    p_geburtsdatum: w.geburtsdatum,
    p_strasse: normalisiert("strasse", w.strasse),
    p_plz: normalisiert("plz", w.plz),
    p_ort: normalisiert("ort", w.ort),
    p_telefon: normalisiert("telefon", w.telefon),
    p_email: normalisiert("email", w.email),
    p_staatsangehoerigkeit: normalisiert("staatsangehoerigkeit", w.staatsangehoerigkeit),
    p_iban: normalisiert("iban", w.iban),
    p_sv_nummer: w.svNachreichen ? null : leerZuNull(normalisiert("sv_nummer", w.svNummer)),
    p_sv_nummer_nachreichen: w.svNachreichen,
    p_bic: leerZuNull(normalisiert("bic", w.bic)),
    p_sonderzahlung: w.sonderzahlung,
    p_leiterzulage_netto: leerZuNull(w.leiterzulage) === null ? null : Number(w.leiterzulage),
    p_dringend_grund: w.dringend ? leerZuNull(w.dringendGrund) : null,
  };

  const knopf = $("#speichern");
  if (knopf.disabled) return;
  doppeltZeigen(null);
  fehlerEl.hidden = true;
  knopf.disabled = true;
  knopf.textContent = "Wird gespeichert …";
  try {
    const { dienstverhaeltnis_id: dvId, doppelt } = await dienstzettelSenden(parameter, trotzdem);
    if (doppelt) return doppeltZeigen(doppelt);
    // Nur für den Satz in der Bestätigung: Klappt das Nachlesen nicht, ist der Dienstzettel trotzdem gespeichert
    const [dv] = await api.lesen("dienstverhaeltnis", `select=befristet_bis&id=eq.${dvId}`).catch(() => []);
    const studio = stand.standorte.find((s) => s.id === parameter.p_standort_id);
    $("#gespeichert-text").textContent =
      `${parameter.p_vorname} ${parameter.p_nachname} ist ab ${datumAT(parameter.p_eintritt)} ` +
      `in ${studio.vertragsbezeichnung || studio.name} angelegt.` +
      (dv?.befristet_bis ? ` Befristet bis ${datumAT(dv.befristet_bis)}.` : "") +
      (w.svNachreichen ? " Die Versicherungsnummer ist als offen vermerkt." : "");
    $("#mappe-oeffnen").href = `#mappe/${dvId}`;
    $("#dienstzettel").hidden = true;
    $("#gespeichert").hidden = false;
    bestaetigungGesehen = !$("#seite-erfassen").hidden;
    $("#gespeichert").focus();
  } catch (fehler) {
    fehlerEl.textContent = antwortVerloren(fehler.status) ? UNGEWISS : `Nicht gespeichert: ${fehler.message}`;
    fehlerEl.hidden = false;
    fehlerEl.scrollIntoView({ block: "nearest" });
  } finally {
    knopf.disabled = false;
    knopf.textContent = "Dienstzettel speichern";
  }
}

// „Neuer Mitarbeiter“ nach einem gespeicherten Dienstzettel: leeres Formular statt der alten Bestätigung.
// War beim Speichern gerade eine andere Seite offen, ist die Bestätigung hier zum ersten Mal zu sehen und bleibt.
let bestaetigungGesehen = false;
function formularBereit() {
  if ($("#gespeichert").hidden) return;
  if (bestaetigungGesehen) neuesFormular();
  else bestaetigungGesehen = true;
}

function neuesFormular() {
  const form = $("#dienstzettel");
  form.reset();
  beruehrt.clear();
  absendenVersucht = false;
  standorteFuellen();
  form.hidden = false;
  $("#gespeichert").hidden = true;
  aktualisieren();
  form.elements.funktion.focus();
}

// ------------------------------------------------------------------ Mitarbeiterliste

function filterFuellen() {
  const select = $('#filter select[name="standort"]');
  const vorher = select.value;
  select.innerHTML = '<option value="">Alle</option>' +
    stand.standorte.map((s) => `<option value="${s.id}">${text(s.vertragsbezeichnung || s.name)}</option>`).join("");
  if (stand.standorte.some((s) => s.id === vorher)) select.value = vorher;
}

// Verzeichnis und Status laden (für Liste und Suche)
async function verzeichnisLaden() {
    // Das Verzeichnis liefert nur die Spalten, die diese Rolle sehen darf
    // Status (Austritt gemeldet, abgemeldet, nicht angetreten …) kommt getrennt; fehlt er, gilt das Austrittsdatum
    const [zeilen, status] = await Promise.all([
      api.funktion("mitarbeiter_verzeichnis"),
      api.funktion("mitarbeiter_status").catch(() => []),
    ]);
    const st = new Map((status || []).map((x) => [x.dienstverhaeltnis_id, x]));
    stand.liste = zeilen.map((z) => ({
      ...z,
      status: st.get(z.dienstverhaeltnis_id)?.status || null,
      austritt: z.austritt || st.get(z.dienstverhaeltnis_id)?.austritt || null,
      id: z.dienstverhaeltnis_id,
      heimstandort_id: z.standort_id,
      created_at: z.erfasst_am,
      person: { vorname: z.vorname, nachname: z.nachname },
    }));
    stand.listeGeladenAm = Date.now();
}

async function listeLaden() {
  stand.angezeigt = null;   // bis die neue Liste da ist, gibt es keinen Export
  $("#liste-export").disabled = true;
  if (!$("#liste").childElementCount) {
    $("#liste-leer").textContent = "Wird geladen …";
    $("#liste-leer").hidden = false;
  }
  try {
    await verzeichnisLaden();
    listeZeigen();
  } catch (fehler) {
    stand.liste = [];
    stand.angezeigt = null;
    $("#liste").innerHTML = "";
    $("#anzahl").textContent = "";
    $("#liste-leer").hidden = false;
    $("#liste-leer").textContent = `Die Liste konnte nicht geladen werden: ${fehler.message}`;
  }
}

const tageBis = (iso, heute) => Math.round((new Date(`${iso}T00:00:00Z`) - new Date(`${heute}T00:00:00Z`)) / 86400000);

function listeZeigen() {
  if (!stand.listeGeladenAm) return;   // lädt noch: „Keine Mitarbeiter“ wäre falsch
  const f = $("#filter").elements;
  const suche = normalisieren(f.suche.value);
  const heute = heuteIso();
  const studio = new Map(stand.standorte.map((s) => [s.id, s]));
  const funktion = new Map(stand.funktionen.map((x) => [x.id, x]));
  const art = { vollzeit: "Vollzeit", teilzeit: "Teilzeit", geringfuegig: "Geringfügig" };

  const aktiv = (d) => imDienst(d.status, d.austritt, heute);
  const einaus = f.status.value === "einaus";
  document.querySelectorAll("#filter [data-zeitraum]").forEach((el) => { el.hidden = !einaus; });
  if (einaus && !f.von.value) { f.von.value = tageVersetzt(heute, -7); f.bis.value = heute; }
  const von = f.von.value || "0000-01-01";
  const bis = f.bis.value || "9999-12-31";
  const imZeitraum = (tag) => Boolean(tag) && tag >= von && tag <= bis;
  const passt = {
    aktiv,
    neu: (d) => aktiv(d) && tageBis(heute, d.created_at.slice(0, 10)) <= 14,
    befristung: (d) => aktiv(d) && d.befristet_bis && tageBis(d.befristet_bis, heute) >= 0 && tageBis(d.befristet_bis, heute) <= 30,
    // Eintritte ohne „nicht angetreten“ (zählt weder als Ein- noch als Austritt), Austritte nach Austrittsdatum
    einaus: (d) => (imZeitraum(d.eintritt) && !["nicht_angetreten", "storno_ausstaendig", "nicht_angetreten_gemeldet"].includes(d.status))
      || imZeitraum(d.austritt),
    ausgetreten: (d) => !aktiv(d),
    alle: () => true,
  }[f.status.value];

  let zeilen = stand.liste.filter((d) => {
    if (!passt(d)) return false;
    if (f.standort.value && d.heimstandort_id !== f.standort.value) return false;
    if (suche) {
      const name = normalisieren(`${d.person?.vorname || ""} ${d.person?.nachname || ""}`);
      if (!suche.split(/\s+/).every((teil) => name.includes(teil))) return false;
    }
    return true;
  });

  const sortierer = {
    erfasst: (a, b) => b.created_at.localeCompare(a.created_at),
    name: (a, b) => `${a.person?.nachname} ${a.person?.vorname}`.localeCompare(`${b.person?.nachname} ${b.person?.vorname}`, "de"),
    eintritt: (a, b) => b.eintritt.localeCompare(a.eintritt),
    befristung: (a, b) => {
      const ende = (d) => (d.befristet_bis && d.befristet_bis >= heute ? d.befristet_bis : "9999");
      return ende(a).localeCompare(ende(b));
    },
  }[f.sortierung.value];
  zeilen = zeilen.sort(sortierer);
  stand.angezeigt = zeilen;   // für den Export: genau das, was gerade zu sehen ist
  $("#liste-export").disabled = false;

  const gesamt = stand.liste.length;
  $("#anzahl").textContent = !gesamt ? "" : zeilen.length === gesamt ? `${gesamt} Mitarbeiter` : `${zeilen.length} von ${gesamt} Mitarbeitern`;
  $("#liste-leer").hidden = zeilen.length > 0;
  $("#liste-leer").innerHTML = gesamt
    ? "Keine Treffer. Ändere die Suche oder die Filter."
    : stand.erfassbareFunktionen.length
      ? 'Noch keine Mitarbeiter erfasst. <a href="#erfassen">Ersten Dienstzettel erfassen</a>'
      : "Noch keine Mitarbeiter erfasst.";

  const r = stand.recht;
  $("#liste-kopf").innerHTML = [
    "<th scope=\"col\">Name</th>",
    r.sieht_kontakt ? "<th scope=\"col\">Kontakt</th>" : "",
    r.sieht_personendaten ? "<th scope=\"col\">Arbeitszeit</th>" : "",
    "<th scope=\"col\">Im Team</th>",
    r.sieht_personendaten ? "<th scope=\"col\">Vertrag</th>" : "",
  ].join("");

  $("#liste").innerHTML = zeilen.map((d) => {
    const p = d.person;
    const s = studio.get(d.heimstandort_id);
    const merkmale = [];
    if (tageBis(heute, d.created_at.slice(0, 10)) <= 7) merkmale.push('<span class="merkmal merkmal-neu">neu</span>');
    // Nach Ablauf der Befristung läuft der Vertrag automatisch unbefristet weiter
    let befristung = !d.befristet_bis || d.befristet_bis < heute
      ? '<span class="leise">unbefristet</span>'
      : `befristet bis ${datumAT(d.befristet_bis)}`;
    if (d.befristet_bis && aktiv(d)) {
      const rest = tageBis(d.befristet_bis, heute);
      if (rest >= 0 && rest <= 30) {
        const noch = rest === 0 ? "endet heute" : rest === 1 ? "noch 1 Tag" : `noch ${rest} Tage`;
        befristung = `<span class="merkmal merkmal-frist">${noch}</span><span class="zeile-unter">befristet bis ${datumAT(d.befristet_bis)}</span>`;
      }
    }
    const etikett = statusEtikett(d.status, d, heute);
    if (d.austritt && d.austritt < heute) merkmale.push(`<span class="merkmal merkmal-aus">Austritt ${datumAT(d.austritt)}</span>`);
    if (etikett) merkmale.push(`<span class="merkmal ${etikett.klasse}">${text(etikett.text)}</span>`);
    else if (aktiv(d) && d.angemeldet === false) merkmale.push('<span class="merkmal merkmal-fehlt">noch nicht angemeldet</span>');
    const wo = [funktion.get(d.funktion_id)?.name, s ? s.name || s.vertragsbezeichnung : null].filter(Boolean).join(" · ");
    const imTeam = d.eintritt > heute ? `ab ${datumAT(d.eintritt)}` : `seit ${datumAT(d.eintritt)}`;
    const name = p ? `${p.nachname} ${p.vorname}` : "–";
    return `<tr>
      <td class="name-zelle" data-label="Name"><span class="avatar ${avatarFarbe(name)}" data-i="${text(p ? initialen(p.nachname, p.vorname) : "–")}" aria-hidden="true"></span><span class="name-block"><a class="name" href="#akte/${text(d.id)}/uebersicht">${text(name)}</a><span class="zeile-unter">${text(wo || "–")}</span>${merkmale.length ? `<span class="chip-reihe">${merkmale.join("")}</span>` : ""}</span></td>
      ${r.sieht_kontakt ? `<td class="kontakt${d.telefon || d.email ? "" : " ohne-wert"}" data-label="Kontakt">${kontakt(d)}</td>` : ""}
      ${r.sieht_personendaten ? `<td data-label="Arbeitszeit"><span class="wert">${text(`${Number(d.wochenstunden).toLocaleString("de-DE")} Std. pro Woche`)}<span class="zeile-unter">${text(art[d.beschaeftigungsart] || "")}</span></span></td>` : ""}
      <td data-label="Im Team"><span class="wert">${imTeam}</span></td>
      ${r.sieht_personendaten ? `<td data-label="Vertrag"><span class="wert">${befristung}</span></td>` : ""}
    </tr>`;
  }).join("");
}

function kontakt(d) {
  const teile = [];
  if (d.telefon) teile.push(`<a href="tel:${text(d.telefon.replace(/[^+0-9]/g, ""))}">${text(d.telefon)}</a>`);
  if (d.email) teile.push(`<a href="mailto:${text(d.email)}">${mailUmbruch(d.email)}</a>`);
  return teile.join("<br>") || "–";
}

// ------------------------------------------------------------------ Export der Mitarbeiterliste

// Spalten je nach Recht; Versicherungsnummer und IBAN kommen nie in den Export.
function exportSpalten() {
  const r = stand.recht;
  const heute = heuteIso();
  const art = { vollzeit: "Vollzeit", teilzeit: "Teilzeit", geringfuegig: "Geringfügig" };
  const ort = (d) => { const s = stand.standorte.find((x) => x.id === d.heimstandort_id); return s?.name || s?.vertragsbezeichnung; };
  const status = (d) => {
    const e = statusEtikett(d.status, d, heute);
    if (e) return e.text;
    if (!imDienst(d.status, d.austritt, heute)) return "ausgetreten";
    return d.angemeldet === false ? "noch nicht angemeldet" : "aktiv";
  };
  const datum = (iso) => (iso ? datumAT(iso) : "");
  return [
    { titel: "Nachname", wert: (d) => d.person?.nachname },
    { titel: "Vorname", wert: (d) => d.person?.vorname },
    { titel: "Funktion", wert: (d) => stand.funktionen.find((f) => f.id === d.funktion_id)?.name },
    { titel: "Arbeitsort", wert: ort },
    { titel: "Status", wert: status },
    { titel: "Dienstantritt", wert: (d) => datum(d.eintritt) },
    ...(r.sieht_personendaten ? [
      { titel: "Befristet bis", wert: (d) => datum(d.befristet_bis) },
      { titel: "Wochenstunden", wert: (d) => (d.wochenstunden == null ? "" : Number(d.wochenstunden).toLocaleString("de-AT")) },
      { titel: "Beschäftigungsart", wert: (d) => art[d.beschaeftigungsart] || "" },
    ] : []),
    { titel: "Austritt", wert: (d) => datum(d.austritt) },
    ...(r.sieht_kontakt ? [
      { titel: "Telefon", wert: (d) => telefonText(d.telefon) },
      { titel: "E-Mail", wert: (d) => d.email },
    ] : []),
  ];
}

// Erst vermerken (die Datenbank prüft das Recht), dann die Datei erzeugen
async function listeExportieren() {
  const knopf = $("#liste-export");
  const meldung = $("#liste-export-meldung");
  if (!stand.angezeigt) return;
  const zeilen = stand.angezeigt;
  const f = $("#filter").elements;
  const einaus = f.status.value === "einaus";
  knopf.disabled = true;
  meldung.hidden = true;
  try {
    await api.funktion("liste_export_vermerken", {
      p_anzahl: zeilen.length,
      p_filter: { status: f.status.value, standort: f.standort.value || null, suche: f.suche.value.trim() || null,
        sortierung: f.sortierung.value, von: einaus ? f.von.value || null : null, bis: einaus ? f.bis.value || null : null },
    });
    const datei = new Blob([csvAus(exportSpalten(), zeilen)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(datei);
    const a = document.createElement("a");
    a.href = url;
    a.download = exportDateiname(heuteIso());
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  } catch (fehler) {
    meldung.textContent = `Export nicht möglich: ${fehler.message}`;
    meldung.hidden = false;
  } finally {
    knopf.disabled = false;
  }
}
