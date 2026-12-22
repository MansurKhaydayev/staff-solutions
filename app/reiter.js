// Wischbare Leisten mit Reitern (Akte, Sprungleiste der Einstellungen).
// Zeigt am Rand einen weichen Verlauf, solange links oder rechts noch weitere Reiter folgen.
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
    if (typeof ResizeObserver === "function") new ResizeObserver(pruefen).observe(leiste);
    else addEventListener("resize", pruefen);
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
// Die Adresse bleibt #einstellungen (die App nutzt die Adresse für die Seitenwahl).
function sprungleisteEinrichten() {
  const seite = document.getElementById("seite-einstellungen");
  const leiste = document.getElementById("einstellungen-sprung");
  if (!seite || !leiste) return;
  const zeichnen = () => {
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
    randHinweis(leiste);
  };
  leiste.addEventListener("click", (e) => {
    const a = e.target.closest("a[data-ziel]");
    if (!a) return;
    e.preventDefault();
    const ziel = document.getElementById(a.dataset.ziel);
    if (!ziel) return;
    const ruhig = matchMedia("(prefers-reduced-motion: reduce)").matches;
    ziel.scrollIntoView({ behavior: ruhig ? "auto" : "smooth", block: "start" });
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
