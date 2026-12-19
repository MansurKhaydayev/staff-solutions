// Dienstvertrag: gemeinsame Texte für Mappe, Einstellungen und Akte.
// Die Namen der Platzhalter sind gleich wie in der Datenbank (app.vertrag_platzhalter_bezeichnung).
export const PLATZHALTER = {
  anrede: "Anrede", vorname: "Vorname", nachname: "Nachname", geburtsdatum: "Geburtsdatum", adresse: "Adresse",
  arbeitgeber: "Arbeitgeber", arbeitgeber_adresse: "Adresse des Arbeitgebers", arbeitsort: "Arbeitsort", funktion: "Funktion",
  taetigkeit: "Tätigkeit der Funktion", eintritt: "Dienstantritt", probezeit: "Probezeit", befristet_bis: "Befristungsende",
  wochenstunden: "Wochenstunden", arbeitstage: "Tage pro Woche", beschaeftigungsart: "Beschäftigungsart", brutto: "Entgelt",
  zulagen: "Zulagen", sonderzahlungen: "Sonderzahlungen",
};

export const BEDINGUNGEN = {
  immer: "immer", befristet: "nur wenn befristet", unbefristet: "nur wenn unbefristet",
  teilzeit: "nur bei Teilzeit", geringfuegig: "nur wenn geringfügig", zulage: "nur mit Zulage",
};

export const fehlendText = (fehlend = []) => fehlend.map((f) => PLATZHALTER[f] || f).join(", ");

// Beispielwerte für die Vorschau in den Einstellungen (erfundene Demo-Person)
export const BEISPIEL = {
  anrede: "Frau", vorname: "Anna", nachname: "Berger", geburtsdatum: "14.03.1995", adresse: "Probegasse 7, 8700 Leoben",
  arbeitgeber: "DemoFit Steiermark GmbH", arbeitgeber_adresse: "Musterstraße 1, 8010 Graz", arbeitsort: "DemoFit Leoben",
  funktion: "Servicekraft", taetigkeit: "Betreuung der Mitglieder auf der Trainingsfläche", eintritt: "01.12.2026",
  probezeit: "1 Monat", befristet_bis: "28.02.2027", wochenstunden: "20", arbeitstage: "5", beschaeftigungsart: "Teilzeit",
  brutto: "€ 1.300,00 brutto monatlich", zulagen: "keine", sonderzahlungen: "13. und 14. Gehalt laut gesonderter Vereinbarung",
};

export function ersetzen(t, werte = BEISPIEL) {
  return String(t ?? "").replace(/\{\{\s*([a-z_]+)\s*\}\}/g, (ganz, name) => (name in werte ? werte[name] : ganz));
}
