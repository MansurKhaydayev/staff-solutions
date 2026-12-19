// Schnelle Suche: Mitarbeiter von jeder Seite aus finden (Seitenleiste, Strg+K oder „/“).
// Der reine Teil (normalisieren, sucheTreffer) wird mit Node getestet.

// Klein, ohne Akzente (é → e, ü → u), ß → ss, ohne Leerzeichen am Rand
export function normalisieren(text) {
  return String(text ?? "").normalize("NFD").replace(/\p{M}/gu, "").replace(/ß/g, "ss").toLowerCase().trim();
}

const name = (z) => `${z.person?.vorname || ""} ${z.person?.nachname || ""}`;

// Jedes Wort der Eingabe muss im Vor- oder Nachnamen vorkommen. Aktive zuerst, darin nach Nachname, Vorname.
export function sucheTreffer(liste, eingabe, aktiv, max = 8) {
  const woerter = normalisieren(eingabe).split(/\s+/).filter(Boolean);
  if (!woerter.length) return [];
  const sortName = (z) => `${z.person?.nachname || ""} ${z.person?.vorname || ""}`;
  return liste
    .filter((z) => { const n = normalisieren(name(z)); return woerter.every((w) => n.includes(w)); })
    .sort((a, b) => (Number(aktiv(b)) - Number(aktiv(a))) || sortName(a).localeCompare(sortName(b), "de"))
    .slice(0, max);
}
