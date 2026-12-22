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
export function betragLesen(eingabe) {
  let t = String(eingabe ?? "").replace(/[€\s\u00a0']/g, "");
  if (t === "") return null;
  const komma = t.lastIndexOf(","), punkt = t.lastIndexOf(".");
  if (komma >= 0 && punkt >= 0) {
    t = komma > punkt ? t.replace(/\./g, "").replace(",", ".") : t.replace(/,/g, "");
  } else if (komma >= 0) {
    t = (t.match(/,/g).length > 1) ? t.replace(/,/g, "") : t.replace(",", ".");
  } else if ((t.match(/\./g) || []).length > 1) {
    t = t.replace(/\./g, "");
  }
  return /^-?\d+(\.\d+)?$/.test(t) ? Number(t) : NaN;
}
