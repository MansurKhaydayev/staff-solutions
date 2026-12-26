// Abmelden nach einer Stunde ohne Eingabe: Das Programm zeigt Personaldaten, und die Anmeldung erneuert sich sonst
// immer weiter (api.js). Zählt Tippen, Klicken, Berühren und Scrollen, auch über das Neuladen der Seite hinweg.
export const UNTAETIG_MS = 60 * 60 * 1000;
const SPEICHER = "staff-solutions-aktiv";
const MERKEN_MS = 10 * 1000;   // höchstens so oft in den Speicher schreiben

let zuletzt = null;
let gemerkt = 0;

export function aktivMerken(jetzt = Date.now()) {
  zuletzt = jetzt;
  if (Math.abs(jetzt - gemerkt) < MERKEN_MS) return;
  gemerkt = jetzt;
  try { sessionStorage.setItem(SPEICHER, String(jetzt)); } catch { /* ohne Browser-Speicher zählt nur diese Seite */ }
}

export function untaetig(jetzt = Date.now()) {
  if (zuletzt === null) {
    try { zuletzt = Number(sessionStorage.getItem(SPEICHER)) || jetzt; } catch { zuletzt = jetzt; }
  }
  return jetzt - zuletzt >= UNTAETIG_MS;
}

// Neue Anmeldung oder abgemeldet: Die Zeit beginnt von vorne (api.js)
export function aktivVergessen() {
  zuletzt = null;
  gemerkt = 0;
  try { sessionStorage.removeItem(SPEICHER); } catch { /* nichts gespeichert */ }
}

// angemeldet(): Gibt es eine Sitzung? beenden(): abmelden und die Anmeldung zeigen
export function untaetigEinrichten({ angemeldet, beenden }) {
  const pruefen = () => {
    if (!angemeldet() || !untaetig()) return false;
    aktivMerken();
    beenden();
    return true;
  };
  for (const art of ["pointerdown", "keydown", "input", "wheel", "touchmove"]) {
    document.addEventListener(art, (e) => {
      // Der erste Klick nach der Pause (z. B. nach dem Aufklappen des Laptops) löst nichts mehr aus
      if (pruefen()) { if (art === "keydown") e.preventDefault(); e.stopImmediatePropagation(); return; }
      aktivMerken();
    }, { capture: true, passive: art !== "keydown" });
  }
  document.addEventListener("visibilitychange", () => { if (!document.hidden) pruefen(); });
  setInterval(pruefen, 30 * 1000);
  pruefen();   // Seite nach langer Pause neu geladen
}
