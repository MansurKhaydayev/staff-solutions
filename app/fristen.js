// Gleiche Regel wie app.fristende() in der Datenbank:
// Ende = Tag vor dem gleichen Kalendertag n Monate später.
// Gibt es diesen Tag nicht (31.01. + 3 Monate), endet die Frist am Monatsletzten.
// Die Datenbank rechnet beim Speichern selbst; das hier ist nur die Vorschau.

export function fristende(beginnIso, monate) {
  const [j, m, t] = beginnIso.split("-").map(Number);
  const zielMonat = m - 1 + monate;
  const letzterTag = new Date(Date.UTC(j, zielMonat + 1, 0)).getUTCDate();
  if (t > letzterTag) {
    return iso(new Date(Date.UTC(j, zielMonat, letzterTag)));
  }
  return iso(new Date(Date.UTC(j, zielMonat, t - 1)));
}

function iso(d) {
  return d.toISOString().slice(0, 10);
}

export function datumAT(isoDatum) {
  if (!isoDatum) return "";
  const [j, m, t] = isoDatum.split("-");
  return `${t}.${m}.${j}`;
}

export function euro(betrag) {
  return Number(betrag).toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

// Geldbetrag aus einem Eingabefeld lesen: nimmt Komma und Punkt an ("551,10", "551.10", "1.234,50", "€ 1 234,5").
// Leer -> null, unlesbar -> NaN. Stehen Punkt und Komma, ist das letzte Zeichen davon das Dezimalzeichen.
// Ein einzelner Punkt mit genau drei Ziffern danach (ohne Komma) ist ein Tausenderpunkt ("1.234" = 1234).
// Tausendertrennzeichen müssen in Dreiergruppen stehen ("1.234.567"), sonst unlesbar ("1,2,3" -> NaN).
// ".5" und ",5" sind 0,5.
export function betragLesen(eingabe) {
  const t = String(eingabe ?? "").replace(/[€\s\u00a0']/g, "");
  if (t === "") return null;
  const m = /^(-?)([\d.,]*)$/.exec(t);
  if (!m || !/\d/.test(m[2])) return NaN;
  const [, vz, zahl] = m;
  const komma = zahl.lastIndexOf(","), punkt = zahl.lastIndexOf(".");
  let ganz = zahl, rest = "", tausender = null;
  const teilen = (dez) => { const k = zahl.lastIndexOf(dez); ganz = zahl.slice(0, k); rest = zahl.slice(k + 1); };
  if (komma >= 0 && punkt >= 0) {
    const dez = komma > punkt ? "," : ".";
    tausender = dez === "," ? "." : ",";
    teilen(dez);
  } else if (komma >= 0 || punkt >= 0) {
    const zeichen = komma >= 0 ? "," : ".";
    const anzahl = zahl.split(zeichen).length - 1;
    if (anzahl > 1 || /^\d{1,3}\.\d{3}$/.test(zahl)) tausender = zeichen;  // nur Tausendergruppen
    else teilen(zeichen);
  }
  if (tausender && ganz.includes(tausender)) {
    if (!new RegExp(`^\\d{1,3}(\\${tausender}\\d{3})*$`).test(ganz)) return NaN;
    ganz = ganz.split(tausender).join("");
  }
  if (!/^\d*$/.test(ganz) || !/^\d*$/.test(rest) || (ganz === "" && rest === "")) return NaN;
  return Number(`${vz}${ganz || "0"}${rest ? "." + rest : ""}`);
}
