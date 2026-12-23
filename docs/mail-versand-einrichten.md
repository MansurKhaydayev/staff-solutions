# Mail-Versand einrichten

Stand: 23.12.2026. Diese Anleitung ist für Mansur. Du brauchst dafür kein Programmierwissen.

**Worum geht es?** Staff-Solutions kann zwei Mails verschicken: „Bestätige deine E-Mail-Adresse“ (Demo) und
„Neues Passwort festlegen“ (alle Zugänge). Beides ist fertig gebaut, aber noch **ausgeschaltet**. Bis du es
einschaltest, läuft die Demo wie bisher ohne Bestätigung, und „Passwort vergessen?“ sagt ehrlich, dass das noch
nicht geht.

**Wichtig:** Halte die Reihenfolge ein. Der Schalter (Schritt 4) kommt zuletzt.
Die Programme sind auf Englisch. Die Namen der Menüs stehen darum hier so, wie du sie dort siehst. Sie können sich
mit der Zeit leicht ändern.

## 1. Das brauchst du vorher

1. **Gewerbe und Geschäftsadresse.** Der Mail-Dienst nimmt nur Unternehmen.
2. **Ausgefülltes Impressum.** In `impressum.html` und `datenschutz.html` darf nichts mehr in [eckigen Klammern] stehen. Beide Seiten sind in jeder Mail verlinkt.
3. **Eine eigene Domain**, zum Beispiel `deine-firma.at`. Von einer Gmail- oder GMX-Adresse geht es nicht zuverlässig.
4. **Ein Konto bei Brevo** ([brevo.com](https://www.brevo.com/de/), Anbieter aus der EU).
   1. Lege das Konto auf deine Firma an.
   2. Schließe den Vertrag zur Auftragsverarbeitung ab und speichere ihn als PDF.
   3. Trage deine Domain bei Brevo ein. Brevo zeigt dir Einträge, die du bei deinem Domain-Anbieter hinterlegst. Warte, bis Brevo die Domain als bestätigt anzeigt. Sonst landen die Mails im Spam.
   4. Öffne **Settings → Transactional emails → Retention rules**. Stelle die Aufbewahrung der Protokolle auf **1 Monat** (kürzer geht nicht). Bei den Vorschauen der Mails wähle **Never store previews**.
5. **Kläre das Link-Tracking, bevor du weitermachst.** Manche Mail-Dienste ersetzen jeden Link durch einen eigenen, um Klicks zu zählen. Damit funktionieren unsere Links nicht mehr, und der Dienst sieht den geheimen Schlüssel im Link.
   - Laut einer Auskunft von Brevo im eigenen Forum (Juli 2024) lässt sich das für diese Mails **nur auf Anfrage und nur bei Enterprise-Kunden** ganz abschalten.
   - Schreib darum zuerst dem Brevo-Support: „Kann ich das Link-Tracking für Transaktions-Mails über SMTP in meinem Tarif ganz abschalten?“
   - Lautet die Antwort Nein, nimm **einen anderen Dienst** aus der EU. Alle weiteren Schritte bleiben gleich, nur die Zugangsdaten und die Datenschutz-Texte ändern sich. Sag Claude vorher Bescheid.

## 2. Supabase einstellen

Öffne [supabase.com/dashboard](https://supabase.com/dashboard) und dein Projekt. Links im Menü klickst du auf **Authentication**.

1. **Mail-Dienst eintragen.** Öffne **Emails → SMTP Settings** und schalte den eigenen Versand (Custom SMTP) ein.
   - Absender-Adresse: zum Beispiel `noreply@deine-firma.at`. Absender-Name: `Staff-Solutions`.
   - Server (Host), Port, Benutzername und Passwort findest du bei Brevo im Bereich **SMTP & API**. Als Passwort gilt dort der **SMTP-Schlüssel**, nicht dein Brevo-Passwort.
   - Gib den Schlüssel nur hier ein. Schick ihn niemandem und schreib ihn nicht in den Chat.
2. **Adresse der App.** Öffne **URL Configuration**. Bei **Site URL** trägst du die Adresse der App ein, zum Beispiel `https://deine-firma.at`. **Ohne Schrägstrich am Ende.** Sonst stimmen die Links in den Mails nicht.
3. **Zwei Vorlagen einfügen.** Öffne **Emails** (Seite „Email Templates“). Lösche jeweils den vorhandenen Text ganz und füge den Inhalt der Datei ein:

   | Vorlage bei Supabase | Betreff | Datei |
   |---|---|---|
   | **Confirm sign up** | Bestätige deine E-Mail-Adresse | `supabase/templates/bestaetigung.html` |
   | **Reset password** | Neues Passwort für Staff-Solutions | `supabase/templates/passwort.html` |

   Lässt sich eine Vorlage nicht ändern, fehlt noch Punkt 1.
4. **Einstellungen für E-Mail und Passwort.** Öffne **Sign In / Providers → Auth Providers → Email**:
   - **Confirm email**: eingeschaltet.
   - **Email OTP expiration**: `3600` (Sekunden, also 1 Stunde). Das gilt auch für die Links in den Mails.
   - Mindestlänge des Passworts: `10`.
   - Vorgeschriebene Zeichen: Buchstaben und Ziffern (**Letters and digits**).
   - Gibt es eine Einstellung, die beim Ändern das **aktuelle Passwort** verlangt, lass sie aus. Sonst könnte niemand ein vergessenes Passwort zurücksetzen.
   - Speichern. Wer schon einen Zugang hat, kann sich weiter mit dem alten Passwort anmelden.
5. **Info-Mail nach einer Änderung.** Bei den Vorlagen gibt es auch **Password changed**. Schalte sie ein und trage einen deutschen Text ein, zum Beispiel: „Dein Passwort für Staff-Solutions wurde geändert. Warst du das nicht, fordere sofort über ‚Passwort vergessen?‘ ein neues an.“
6. **Höchstzahl der Mails.** Öffne **Rate Limits**. Nach dem Einschalten des eigenen Versands sind es 30 Mails pro Stunde. Für den Anfang reicht das. Die Demo erlaubt höchstens 50 neue Demos pro Tag.

## 3. Datenschutz-Texte veröffentlichen

Die Datenschutzerklärung muss den Mail-Dienst nennen, **bevor** die erste Mail hinausgeht. Sag Claude: „Veröffentliche die Datenschutz-Texte für Brevo.“ Die Texte stehen hier:

### Datenschutz-Texte für Brevo

<!-- TEXT_EINFUEGEN -->

## 4. Einschalten

Vorher muss Claude die Datenbank-Änderung 052 und die Edge Function `demo` eingespielt haben. Frag im Zweifel nach.

1. Öffne in Supabase links **Edge Functions** und dort **Secrets**.
2. Bei **Key** trägst du `MAIL_VERSAND` ein, bei **Value** `an`.
3. Klicke auf **Save**. Das gilt sofort.

## 5. Ausprobieren

Nimm eine echte Adresse, auf die du zugreifen kannst und mit der es noch keinen Zugang gibt.

1. Lege auf der Startseite eine Demo an. Es erscheint „Schau in dein Postfach“.
2. Die Mail kommt nach ein paar Minuten an, nicht im Spam-Ordner. Absender und Betreff stimmen.
3. **Prüfe den Link, ohne zu klicken.** Am PC hältst du die Maus über den Knopf. Der Link muss mit der Adresse deiner App beginnen und `app.html#bestaetigen=` enthalten. Steht dort eine andere Adresse, ist das Link-Tracking noch an: weiter bei Schritt 6 und dann einen anderen Dienst nehmen.
4. Klicke auf den Link und dann auf „E-Mail bestätigen“. Nach ein paar Sekunden bist du in der Demo-Firma. Oben steht „Demo bis …“ mit 7 Tagen.
5. Klicke noch einmal auf denselben Link und bestätige. Jetzt kommt „Der Link gilt nicht mehr“.
6. Melde dich ab, klicke auf „Passwort vergessen?“ und fordere einen Link an. Lege ein neues Passwort fest. Danach funktioniert nur noch das neue.
7. Teste es auch mit einer zweiten Adresse bei einem anderen Anbieter (zum Beispiel Gmail und GMX) und einmal am Handy.
8. Fordere für eine Adresse, die es nicht gibt, ein neues Passwort an. Die Antwort ist dieselbe, es kommt keine Mail.

## 6. Wieder ausschalten

Kommt etwas nicht an oder stimmt etwas nicht:

1. Öffne wieder **Edge Functions → Secrets**.
2. Lösche `MAIL_VERSAND` oder ändere den Wert auf `aus`.

Ab dann entsteht die Demo wieder sofort ohne Bestätigung, und „Passwort vergessen?“ zeigt den Hinweis. Wer seine Adresse
schon bestätigt hat, kann sich weiter anmelden. Unbestätigte Demo-Zugänge werden nach etwa einem Tag von selbst gelöscht.

## Quellen

Geprüft am 23.12.2026:
[Supabase: eigener Mail-Dienst](https://supabase.com/docs/guides/auth/auth-smtp),
[Mail-Vorlagen](https://supabase.com/docs/guides/auth/auth-email-templates),
[Gültigkeit der Links](https://supabase.com/docs/guides/auth/auth-email-passwordless),
[Passwort-Regeln](https://supabase.com/docs/guides/auth/password-security),
[Grenzen](https://supabase.com/docs/guides/auth/rate-limits),
[Geheimnisse der Edge Functions](https://supabase.com/docs/guides/functions/secrets),
[Brevo: Aufbewahrung der Protokolle](https://help.brevo.com/hc/en-us/articles/4415743225746),
[Brevo-Forum: Link-Tracking](https://community.brevo.com/t/no-way-to-disable-by-option-tracking-in-transactional-e-mail/201/28).
