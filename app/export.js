// Export der Mitarbeiterliste als CSV für Excel (Österreich: Semikolon, UTF-8 mit Kennung).
// Reines Modul, mit Node getestet.

// Eine Zelle: Text mit führendem = + - @ (oder Tab/CR) bekommt ein Hochkomma, damit Excel keine Formel ausführt.
export function csvZelle(wert) {
  if (wert === null || wert === undefined) return "";
  let t = String(wert);
  if (/^[=+\-@\t\r]/.test(t)) t = `'${t}`;
  return /[;"\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
}

// Telefonnummer: „+43 …“ würde der Formelschutz mit Hochkomma versehen, darum „0043 …“. Besteht sie nur aus Ziffern,
// macht Excel eine Zahl daraus und die führenden Nullen sind weg; ein Leerzeichen nach der Vorwahl verhindert das.
export const telefonText = (nummer) => String(nummer ?? "").trim().replace(/^\+/, "00").replace(/^(0\d{3})(?=\d+$)/, "$1 ");

// spalten = [{ titel, wert: (zeile) => … }]
export function csvAus(spalten, zeilen) {
  const zeile = (werte) => `${werte.map(csvZelle).join(";")}\r\n`;
  return `\uFEFF${zeile(spalten.map((s) => s.titel))}${zeilen.map((z) => zeile(spalten.map((s) => s.wert(z)))).join("")}`;
}

export const exportDateiname = (heute) => `mitarbeiter_${heute}.csv`;
