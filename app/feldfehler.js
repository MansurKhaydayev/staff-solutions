// Fehlermeldungen unter Feldern dürfen nichts verschieben.
//
// Die Meldung liegt frei unter ihrem Eingabefeld (CSS: .feld > .feld-fehler). Unter jeder Reihe ist immer
// Platz für eine Zeile frei. Nur wenn eine Meldung länger ist, wird der Platz für diese Zeile größer,
// für alle Felder der Zeile gleich, damit sie auf einer Linie bleiben. Gemessen wird bei jeder Größenänderung einer Meldung
// (neuer Text, anderes Fenster, Handy gedreht).

const beobachter = typeof ResizeObserver === "function"
  ? new ResizeObserver((eintraege) => {
      const behaelter = new Set(eintraege.map((e) => e.target.closest(".feld")?.parentElement).filter(Boolean));
      behaelter.forEach(platzAnpassen);
    })
  : null;

// Je Zeile (Felder, deren Eingabe auf derselben Höhe endet) bekommt jedes Feld denselben Platz nach unten:
// so bleiben die Eingaben bündig, und eine lange Meldung vergrößert nur ihre eigene Zeile.
function platzAnpassen(behaelter) {
  const felder = [...behaelter.querySelectorAll(":scope > .feld")].filter((f) => f.querySelector(":scope > .feld-fehler"));
  const zeilen = new Map();
  for (const feld of felder) {
    const eingabe = feld.querySelector("input, select, textarea");
    if (!eingabe || !feld.offsetParent) continue;
    const unten = Math.round(eingabe.getBoundingClientRect().bottom);
    const hoehe = feld.querySelector(":scope > .feld-fehler").getBoundingClientRect().height;
    const zeile = [...zeilen.keys()].find((k) => Math.abs(k - unten) <= 2) ?? unten;
    const z = zeilen.get(zeile) || { felder: [], hoehe: 0 };
    z.felder.push(feld);
    z.hoehe = Math.max(z.hoehe, hoehe);
    zeilen.set(zeile, z);
  }
  for (const { felder: liste, hoehe } of zeilen.values()) {
    for (const feld of liste) {
      if (hoehe) feld.style.setProperty("--fehler-hoehe", `${Math.ceil(hoehe)}px`);
      else feld.style.removeProperty("--fehler-hoehe");
    }
  }
}

// Alle Meldungsfelder innerhalb von wurzel beobachten (einmal nach dem Aufbau eines Formulars aufrufen)
export function fehlerzeilenBeobachten(wurzel) {
  if (!beobachter || !wurzel) return;
  wurzel.querySelectorAll(".feld > .feld-fehler").forEach((el) => beobachter.observe(el));
}

// Leere Meldungsfelder für alle Eingabefelder anlegen, die noch keines haben,
// damit der Platz von Anfang an reserviert ist und die erste Meldung nichts verschiebt.
export function fehlerzeilenAnlegen(wurzel) {
  wurzel.querySelectorAll("label.feld").forEach((label) => {
    const feld = label.querySelector("input[name], select[name], textarea[name]");
    if (!feld || label.querySelector(":scope > .feld-fehler")) return;
    const el = document.createElement("small");
    el.className = "feld-fehler";
    el.id = `fehler-${feld.name}`;
    label.append(el);
  });
  fehlerzeilenBeobachten(wurzel);
}
