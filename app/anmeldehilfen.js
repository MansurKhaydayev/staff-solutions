// Gemeinsame Hilfen für die Anmeldung (zugang.js) und das Demo-Fenster der Startseite (willkommen.js):
// Meldungen von Supabase auf Deutsch, Meldung unter einem Feld, Knopf „Mail erneut senden“ mit Pause.

export const emailGueltig = (email) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

// Eine Form für alle Wege (Demo anlegen, anmelden, Mail anfordern): klein, ohne Leerzeichen, Umlaut-Domain so, wie
// Mail-Server sie kennen („müller.at“ → „xn--mller-kva.at“). Die Edge Function macht dasselbe (emailAscii in demo/ablauf.js).
export function emailNormal(email) {
  const e = String(email ?? "").trim().toLowerCase();
  const [, lokal, domain] = /^(.*)@([^@]*)$/.exec(e) || [];
  if (!domain || !/[^\x00-\x7f]/.test(domain) || /[\s/:?#\\[\]%]/.test(domain)) return e;
  try { return `${lokal}@${new URL(`http://${domain}`).hostname}`; } catch { return e; }
}

// Dasselbe Zeichen kann je nach Gerät verschieden gespeichert sein („ä“ oder „a“ plus Punkte). Ohne einheitliche Form
// passt ein am iPhone festgelegtes Passwort am PC womöglich nicht.
export const passwortNormal = (passwort) => String(passwort ?? "").normalize("NFC");

const TEXTE = {
  weak_password: "Dieses Passwort ist zu einfach. Nimm mindestens 10 Zeichen mit Buchstaben und Ziffern.",
  keine_sitzung: "Deine Anmeldung ist abgelaufen. Bitte lade die Seite neu und melde dich noch einmal an.",
  same_password: "Das ist dein bisheriges Passwort. Bitte wähle ein neues.",
  otp_expired: "Dieser Link ist abgelaufen oder wurde schon benutzt.",
  over_email_send_rate_limit: "Es wurden gerade zu viele Mails angefordert. Bitte warte ein paar Minuten und versuche es noch einmal.",
  email_address_invalid: "Bitte gib eine gültige E-Mail-Adresse ein.",
  email_address_not_authorized: "An diese Adresse können wir gerade keine Mail schicken.",
  validation_failed: "Bitte gib eine gültige E-Mail-Adresse ein.",
  invalid_credentials: "E-Mail oder Passwort stimmen nicht.",
  email_not_confirmed: "Bitte bestätige zuerst deine E-Mail-Adresse. Den Link dafür haben wir dir per Mail geschickt.",
};

// Verständlicher Text zu einem Fehler der Anmeldung (api.ApiFehler mit status und code)
export function authFehlerText(fehler) {
  if (TEXTE[fehler?.code]) return TEXTE[fehler.code];
  if (fehler?.status === 0) return fehler.message;   // keine Verbindung, schon auf Deutsch
  if (fehler?.status === 429) return "Das waren zu viele Versuche hintereinander. Bitte warte ein paar Minuten und versuche es noch einmal.";
  return "Das hat gerade nicht geklappt. Bitte versuche es später noch einmal.";
}

// Meldung unter einem Feld (leer = keine). Ein fester Hinweis zum Feld (data-hilfe, z. B. die Passwort-Regeln) bleibt verknüpft.
export function feldMeldung(feld, meldung) {
  const el = document.getElementById(feld.dataset.meldung);
  if (el) el.textContent = meldung || "";
  if (meldung) feld.setAttribute("aria-invalid", "true");
  else feld.removeAttribute("aria-invalid");
  const beschreibung = [meldung && feld.dataset.meldung, feld.dataset.hilfe].filter(Boolean).join(" ");
  if (beschreibung) feld.setAttribute("aria-describedby", beschreibung);
  else feld.removeAttribute("aria-describedby");
}

const PAUSE_S = 60;   // so lange lässt Supabase je Adresse keine zweite Mail zu

// Baut den Knopf „Mail erneut senden“ in den Behälter. senden() verschickt die Mail.
// Gibt { sperren } zurück: Pause starten, z. B. weil gerade eine Mail hinausgegangen ist.
export function mailKnopfEinrichten(behaelter, senden) {
  const knopf = document.createElement("button");
  knopf.type = "button";
  knopf.className = "knopf knopf-leise";
  knopf.textContent = "Mail erneut senden";
  // Der Zähler ist nur zu sehen; vorgelesen wird einmal der Satz in „ansage“, nicht jede Sekunde
  const zaehler = document.createElement("p");
  zaehler.className = "mail-zaehler";
  zaehler.setAttribute("aria-hidden", "true");
  const ansage = document.createElement("p");
  ansage.className = "mail-ansage";
  ansage.setAttribute("role", "status");
  behaelter.replaceChildren(knopf, zaehler, ansage);

  let bis = 0, uhr = null, laeuft = false;
  const gesperrt = () => laeuft || Date.now() < bis;
  const zeigen = () => {
    const rest = Math.ceil((bis - Date.now()) / 1000);
    zaehler.textContent = rest > 0 ? `Wieder möglich in ${rest} Sekunde${rest === 1 ? "" : "n"}` : "";
    if (gesperrt()) knopf.setAttribute("aria-disabled", "true");   // nicht „disabled“: Der Fokus bleibt auf dem Knopf
    else knopf.removeAttribute("aria-disabled");
    if (rest <= 0) { clearInterval(uhr); uhr = null; }
  };
  const sperren = () => {
    bis = Date.now() + PAUSE_S * 1000;
    ansage.textContent = "";
    clearInterval(uhr);
    uhr = setInterval(zeigen, 1000);
    zeigen();
  };
  knopf.addEventListener("click", async () => {
    if (gesperrt()) {
      if (!laeuft) ansage.textContent = "Bitte warte eine Minute, bevor du noch eine Mail anforderst.";
      return;
    }
    laeuft = true;
    zeigen();
    try {
      await senden();
      laeuft = false;
      sperren();
      ansage.textContent = "Erledigt. Schau in ein paar Minuten in dein Postfach und in den Spam-Ordner.";
    } catch (fehler) {
      laeuft = false;
      if (fehler.status === 429) sperren();
      zeigen();
      ansage.textContent = authFehlerText(fehler);
    }
  });
  return { sperren };
}
