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
    feldnameNurBeschriftung(feld);
  });
  fehlerzeilenBeobachten(wurzel);
}

// Vorleseprogramme: Die Meldung steht sichtbar im <label>. Ohne Vorkehrung würde sie darum zum Feldnamen
// gehören UND über aria-describedby noch einmal vorgelesen. Darum bekommt das Feld seinen Namen nur aus
// der Beschriftung (label > span, aria-labelledby), die Meldung kommt allein über aria-describedby.
let laufendeNr = 0;
const idVon = (el, vorsilbe) => el.id || (el.id = `${vorsilbe}-${++laufendeNr}`);

export function feldnameNurBeschriftung(feld) {
  const label = feld?.closest("label");
  const titel = label?.querySelector(":scope > span");
  if (titel && titel.textContent.trim()) feld.setAttribute("aria-labelledby", idVon(titel, "feldname"));
}

// Meldung unter einem Feld setzen (leer = keine Meldung): Text, roter Rahmen (aria-invalid) und Verknüpfung
export function feldMeldungSetzen(feld, el, meldung) {
  if (!el) return;
  el.textContent = meldung || "";
  if (!feld?.setAttribute) return;  // kein Feld oder Gruppe von Auswahlknöpfen
  feldnameNurBeschriftung(feld);
  if (meldung) {
    feld.setAttribute("aria-invalid", "true");
    feld.setAttribute("aria-describedby", idVon(el, "feldfehler"));
  } else {
    feld.removeAttribute("aria-invalid");
    feld.removeAttribute("aria-describedby");
  }
}
