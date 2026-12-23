// Passwörter: Regeln für neue Passwörter, Liste der Regeln unter dem Feld, Knopf mit dem Auge.
// Die Regeln stehen genauso in supabase/functions/demo/ablauf.js (der Server prüft selbst noch einmal).
// tests/unit/passwort.test.mjs vergleicht beide: immer an beiden Stellen ändern.

export const PASSWORT_MIN = 10;
export const PASSWORT_MAX_BYTES = 72;   // so viel wertet die Anmeldung aus (ä, ö, ü, ß zählen doppelt)

// Häufige Passwörter, klein und ohne Akzente. Verglichen wird der Kern: ohne Ziffern und Zeichen am Anfang und Ende.
const HAEUFIG = new Set(("passwort password passwd passwortpasswort kennwort geheim geheimnis secret schatz schatzi hallo hello " +
  "willkommen welcome admin administrator benutzer user login anmelden anmeldung zugang test tester testtest demo gast " +
  "master letmein iloveyou ichliebedich liebe sommer winter fruhling herbst urlaub sonne sonnenschein sunshine princess " +
  "prinzessin dragon monkey football fussball baseball superman batman pokemon computer internet osterreich austria wien " +
  "graz linz salzburg firma arbeit buro chef qwertzuiop qwertyuiop qwert qwertz qwerty asdf asdfgh asdfghjkl yxcvbnm " +
  "zxcvbnm abc abcd abcdef staff staffsolutions solutions personal mitarbeiter").split(" "));
const HAEUFIG_GANZ = new Set(["1q2w3e4r5t", "1q2w3e4r5t6z", "1q2w3e4r5t6y", "q1w2e3r4t5", "q1w2e3r4t5z6", "q1w2e3r4t5y6", "1qaz2wsx3edc",
  "1qay2wsx3edc", "a1b2c3d4e5", "a1b2c3d4e5f6", "123qweasdzxc", "123qweasdyxc"]);
const FOLGEN = ["abcdefghijklmnopqrstuvwxyz", "qwertzuiopasdfghjklyxcvbnm", "qwertyuiopasdfghjklzxcvbnm", "01234567890123456789"]
  .flatMap((f) => [f, [...f].reverse().join("")]);

const schlicht = (t) => String(t ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/ß/g, "ss");
const nurBuchstaben = (t) => schlicht(t).replace(/[^\p{L}]/gu, "");
const wiederholt = (t) => t.length > 1 && (t + t).indexOf(t, 1) < t.length;   // „abcabc“, „aaaa“
const istFolge = (t) => t.length >= 3 && FOLGEN.some((f) => f.includes(t));

function leichtZuErraten(passwort, person) {
  const p = schlicht(passwort);
  if (!p) return true;
  if (HAEUFIG_GANZ.has(p) || wiederholt(p)) return true;
  // Kern: Ziffern und Zeichen an den Enden weg, dann „p4ssw0rt“ wie „passwort“ lesen
  const kern = p.replace(/^[^\p{L}]+|[^\p{L}]+$/gu, "");
  const gelesen = kern.replace(/[0134578@$!]/g, (z) => ({ 0: "o", 1: "i", 3: "e", 4: "a", 5: "s", 7: "t", 8: "b", "@": "a", $: "s", "!": "i" })[z]);
  for (const k of new Set([nurBuchstaben(kern), nurBuchstaben(gelesen)])) {
    if (HAEUFIG.has(k) || wiederholt(k) || istFolge(k)) return true;
    const eigene = [person?.vorname, String(person?.email ?? "").split("@")[0], person?.email].map(nurBuchstaben);
    if (eigene.some((e) => e.length >= 3 && e === k)) return true;
  }
  // Ein, zwei Buchstaben und sonst nur eine Zahlenreihe („a1234567890“)
  const ziffern = p.replace(/\D/g, "");
  return nurBuchstaben(p).length <= 3 && (istFolge(ziffern) || wiederholt(ziffern));
}

// Alle Regeln mit Ergebnis. „maximum“ kommt nur dazu, wenn das Passwort zu lang ist.
export function passwortRegeln(passwort, person = {}) {
  const p = String(passwort ?? "").normalize("NFC");   // so wird es auch gespeichert (passwortNormal)
  const regeln = [
    { id: "laenge", text: `Mindestens ${PASSWORT_MIN} Zeichen`, ok: [...p].length >= PASSWORT_MIN },
    { id: "zeichen", text: "Buchstaben und Ziffern", ok: /[a-z]/i.test(p) && /[0-9]/.test(p) },
    { id: "haeufig", text: "Kein häufiges Passwort, nicht dein Name oder deine E-Mail", ok: !leichtZuErraten(p, person) },
  ];
  if (new TextEncoder().encode(p).length > PASSWORT_MAX_BYTES) {
    regeln.push({ id: "maximum", text: `Höchstens ${PASSWORT_MAX_BYTES} Zeichen (Umlaute zählen doppelt)`, ok: false });
  }
  return regeln;
}

// Erster Verstoß als Satz für die Meldung unter dem Feld, sonst null
export function passwortProblem(passwort, person = {}) {
  const r = passwortRegeln(passwort, person).find((x) => !x.ok);
  if (!r) return null;
  return {
    laenge: `Das Passwort braucht mindestens ${PASSWORT_MIN} Zeichen.`,
    zeichen: "Das Passwort braucht Buchstaben und Ziffern.",
    haeufig: "Dieses Passwort ist leicht zu erraten. Nimm zum Beispiel mehrere Wörter und eine Zahl.",
    maximum: `Das Passwort ist zu lang (höchstens ${PASSWORT_MAX_BYTES} Zeichen, Umlaute zählen doppelt).`,
  }[r.id];
}

// ------------------------------------------------------------------ Anzeige

const AUGE = '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
  '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="3"/><path class="auge-strich" d="M4 4l16 16"/></svg>';

function sichtbarkeitSetzen(feld, knopf, sichtbar) {
  feld.type = sichtbar ? "text" : "password";
  knopf.setAttribute("aria-label", sichtbar ? "Passwort verbergen" : "Passwort anzeigen");
  knopf.classList.toggle("auge-offen", sichtbar);
}

// Setzt den Knopf mit dem Auge neben das Feld (das Feld steht in <div class="passwort-zeile">)
export function augeEinrichten(feld) {
  const knopf = document.createElement("button");
  knopf.type = "button";
  knopf.className = "auge";
  knopf.innerHTML = AUGE;
  sichtbarkeitSetzen(feld, knopf, false);
  knopf.addEventListener("click", () => sichtbarkeitSetzen(feld, knopf, feld.type === "password"));
  feld.autocapitalize = "none";
  feld.spellcheck = false;
  feld.after(knopf);
}

// Vor dem Absenden, Schließen und Abmelden: Passwort wieder verdecken (Browser merken sich sonst sichtbaren Text)
export function passwortVerbergen(wurzel) {
  wurzel.querySelectorAll(".passwort-zeile").forEach((z) => {
    sichtbarkeitSetzen(z.querySelector("input"), z.querySelector(".auge"), false);
  });
}

// Liste der Regeln unter dem Feld; ändert sich beim Tippen. person() liefert { email, vorname }.
// Vorleseprogramme hören erst nach einer Tipp-Pause, was noch fehlt.
export function regelnEinrichten(feld, liste, person = () => ({})) {
  const ansage = document.createElement("p");
  ansage.className = "sr-only";
  ansage.setAttribute("aria-live", "polite");
  liste.after(ansage);
  let uhr = null;
  const zeigen = () => {
    const regeln = passwortRegeln(feld.value, person());
    liste.replaceChildren(...regeln.map((r) => {
      const li = document.createElement("li");
      li.dataset.regel = r.id;
      li.classList.toggle("erfuellt", r.ok);
      const zeichen = document.createElement("span");
      zeichen.className = "regel-zeichen";
      zeichen.setAttribute("aria-hidden", "true");
      zeichen.textContent = r.ok ? "✓" : "";
      const stand = document.createElement("span");
      stand.className = "sr-only";
      stand.textContent = r.ok ? "Erfüllt: " : "Noch offen: ";
      const text = document.createElement("span");
      text.append(stand, r.text);
      li.append(zeichen, text);
      return li;
    }));
    return regeln;
  };
  feld.addEventListener("input", () => {
    const offen = zeigen().filter((r) => !r.ok);
    clearTimeout(uhr);
    if (!feld.value) { ansage.textContent = ""; return; }
    uhr = setTimeout(() => {
      ansage.textContent = offen.length ? `Passwort, noch offen: ${offen.map((r) => r.text).join("; ")}` : "Passwort erfüllt alle Regeln.";
    }, 1200);
  });
  zeigen();
  return zeigen;   // neu zeichnen, wenn sich Name oder E-Mail ändern
}
