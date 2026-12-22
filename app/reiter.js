// Wischbare Leisten mit Reitern (Akte, Sprungleiste der Einstellungen) und breite Tabellen der Einstellungen.
// Zeigt am Rand einen weichen Verlauf, solange links oder rechts noch weitere Reiter (Spalten) folgen.
// Ohne Bibliotheken; die Klassen "mehr-links" und "mehr-rechts" werden in style.css gezeichnet.

export function randHinweis(leiste) {
  if (!leiste) return;
  const pruefen = () => {
    const rest = leiste.scrollWidth - leiste.clientWidth - leiste.scrollLeft;
    leiste.classList.toggle("mehr-links", leiste.scrollLeft > 2);
    leiste.classList.toggle("mehr-rechts", rest > 2);
  };
  if (!leiste.dataset.randHinweis) {
    leiste.dataset.randHinweis = "1";
    leiste.addEventListener("scroll", pruefen, { passive: true });
    if (typeof ResizeObserver === "function") {
      // auch den Inhalt beobachten: Tabellen werden erst nach dem Laden der Daten breiter
      const beobachter = new ResizeObserver(pruefen);
      beobachter.observe(leiste);
      if (leiste.firstElementChild) beobachter.observe(leiste.firstElementChild);
    } else addEventListener("resize", pruefen);
  }
  pruefen();
}

// Den aktiven Reiter sichtbar machen, ohne die Seite nach oben oder unten zu verschieben
export function aktivenZeigen(leiste) {
  const aktiv = leiste && leiste.querySelector("[aria-current]");
  if (aktiv) leiste.scrollLeft = aktiv.offsetLeft - (leiste.clientWidth - aktiv.offsetWidth) / 2;
  randHinweis(leiste);
}

// Sprungleiste der Einstellungen: ein Reiter je sichtbarem Bereich, Klick springt zum Bereich.
// Am Ende jedes Bereichs führt ein kleiner Link zurück zur Sprungleiste.
// Die Adresse bleibt #einstellungen (die App nutzt die Adresse für die Seitenwahl).
const ruhig = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

function nachOben(bereich, leiste) {
  if (bereich.querySelector(":scope > .nach-oben")) return;
  const p = document.createElement("p");
  p.className = "nach-oben";
  const a = document.createElement("a");
  a.href = "#einstellungen";
  a.textContent = "Nach oben zur Übersicht";
  a.addEventListener("click", (e) => {
    e.preventDefault();
    leiste.scrollIntoView({ behavior: ruhig() ? "auto" : "smooth", block: "center" });
    const ziel = leiste.querySelector(`a[data-ziel="${bereich.id}"]`) || leiste.querySelector("a");
    ziel?.focus({ preventScroll: true });
  });
  p.append(a);
  bereich.append(p);
}

function sprungleisteEinrichten() {
  const seite = document.getElementById("seite-einstellungen");
  const leiste = document.getElementById("einstellungen-sprung");
  if (!seite || !leiste) return;
  const zeichnen = () => {
    // Breite Tabellen: Verlauf am Rand, solange seitlich noch Spalten folgen
    seite.querySelectorAll(".einstellung .tabelle-rahmen").forEach(randHinweis);
    const bereiche = [...seite.querySelectorAll("section.einstellung[data-kurz]")].filter((s) => !s.hidden);
    const neu = bereiche.map((s) => `${s.id}|${s.dataset.kurz}`).join(",");
    if (leiste.dataset.stand === neu) return randHinweis(leiste);
    leiste.dataset.stand = neu;
    leiste.replaceChildren(...bereiche.map((s) => {
      const a = document.createElement("a");
      a.href = "#einstellungen";
      a.dataset.ziel = s.id;
      a.textContent = s.dataset.kurz;
      return a;
    }));
    leiste.hidden = bereiche.length < 3;
    seite.querySelectorAll("section.einstellung[data-kurz]").forEach((s) => {
      if (!leiste.hidden) nachOben(s, leiste);
      const link = s.querySelector(":scope > .nach-oben");
      if (link) link.hidden = leiste.hidden;
    });
    randHinweis(leiste);
  };
  leiste.addEventListener("click", (e) => {
    const a = e.target.closest("a[data-ziel]");
    if (!a) return;
    e.preventDefault();
    const ziel = document.getElementById(a.dataset.ziel);
    if (!ziel) return;
    ziel.scrollIntoView({ behavior: ruhig() ? "auto" : "smooth", block: "start" });
    const titel = ziel.querySelector("h2");
    if (titel) { titel.tabIndex = -1; titel.focus({ preventScroll: true }); }
  });
  new MutationObserver(zeichnen).observe(seite, { subtree: true, attributes: true, attributeFilter: ["hidden"] });
  zeichnen();
}

if (typeof document !== "undefined") {
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", sprungleisteEinrichten);
  else sprungleisteEinrichten();
}
