// Abmelden nach einer Stunde ohne Eingabe: Das Programm zeigt Personaldaten, und die Anmeldung erneuert sich sonst
// immer weiter (api.js). Zählt Tippen, Klicken, Berühren und Scrollen, auch über das Neuladen der Seite hinweg.
export const UNTAETIG_MS = 60 * 60 * 1000;
const WARNUNG_MS = 5 * 60 * 1000;   // so lange vorher fragt das Programm nach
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

// Neu angemeldet oder selbst abgemeldet: Die Zeit beginnt von vorne (api.js)
export function aktivVergessen() {
  zuletzt = null;
  gemerkt = 0;
  try { sessionStorage.removeItem(SPEICHER); } catch { /* nichts gespeichert */ }
}

// aktiv(): Ist jemand angemeldet oder sind noch Daten zu sehen? person(): Kennung der angemeldeten Person
// beenden(): abmelden und die Anmeldung zeigen
export function untaetigEinrichten({ aktiv, person, beenden }) {
  const dialog = document.querySelector("#pause-dialog");
  let zuEnde = false;

  // Dieselbe Person in einem zweiten Tab: Wer dort arbeitet, wird auch hier nicht abgemeldet
  const kanal = typeof BroadcastChannel === "function" ? new BroadcastChannel(SPEICHER) : null;
  let gesendet = 0;
  kanal?.addEventListener("message", (e) => {
    if (!e.data || e.data !== person() || zuEnde || untaetig()) return;
    aktivMerken();
    if (dialog.open) dialog.close();
  });

  const pruefen = () => {
    if (zuEnde || !aktiv()) return false;
    if (untaetig()) {
      zuEnde = true;
      if (dialog.open) dialog.close();
      Promise.resolve(beenden()).finally(() => { zuEnde = false; });
      return true;
    }
    if (untaetig(Date.now() + WARNUNG_MS)) { if (!dialog.open) dialog.showModal(); }
    else if (dialog.open) dialog.close();
    return false;
  };

  const nochDa = () => {
    aktivMerken();
    const jetzt = Date.now();
    if (kanal && person() && Math.abs(jetzt - gesendet) >= MERKEN_MS) { gesendet = jetzt; kanal.postMessage(person()); }
  };

  for (const art of ["pointerdown", "click", "keydown", "input", "wheel", "touchmove"]) {
    document.addEventListener(art, (e) => {
      if (!aktiv()) return;
      // Die erste Eingabe nach der Pause (z. B. nach dem Aufklappen des Laptops) erreicht das Programm nicht mehr
      if (pruefen()) { if (art === "keydown") e.preventDefault(); e.stopImmediatePropagation(); return; }
      nochDa();
    }, { capture: true, passive: art !== "keydown" });
  }
  // Escape oder die Zurück-Geste am Handy schließen die Nachfrage: auch das heißt „noch da“
  dialog.addEventListener("cancel", () => { if (!pruefen()) nochDa(); });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) pruefen(); });
  window.addEventListener("focus", pruefen);
  setInterval(pruefen, 1000);
  pruefen();   // Seite nach langer Pause neu geladen
}
