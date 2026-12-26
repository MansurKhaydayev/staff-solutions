# Mail-Versand einrichten

Stand: 26.12.2026. Diese Anleitung ist für Mansur. Du brauchst dafür kein Programmierwissen.

**Worum geht es?** Staff-Solutions kann zwei Mails verschicken: „Bestätige deine E-Mail-Adresse“ (Demo) und
„Neues Passwort festlegen“ (alle Zugänge). Beides ist fertig gebaut, aber noch **ausgeschaltet**. Bis du es
einschaltest, läuft die Demo wie bisher ohne Bestätigung, und „Passwort vergessen?“ sagt ehrlich, dass das noch
nicht geht.

**Wichtig:** Halte die Reihenfolge ein. Der Schalter (Schritt 4) kommt zuletzt.
Die Programme sind auf Englisch. Die Namen der Menüs stehen darum hier so, wie du sie dort siehst. Sie können sich
mit der Zeit leicht ändern.

## 1. Das brauchst du vorher

1. **Gewerbe und Geschäftsadresse.** Das Gewerbe muss angemeldet sein, bevor du Staff-Solutions geschäftlich anbietest, nicht erst wegen der Mails. Ob schon eine kostenlose Demo für Interessenten als Anbieten zählt, klär vorher mit der WKO.
   - Name und Standort des Gewerbes müssen auf der Website stehen und sicherheitshalber auch in den Mails selbst (§ 63 Gewerbeordnung). Sag Claude, sobald es die Adresse gibt. Dann kommt die Zeile in beide Mail-Vorlagen, bevor du sie bei Supabase einfügst.
2. **Ausgefülltes Impressum.** In `impressum.html` und `datenschutz.html` darf nichts mehr in [eckigen Klammern] stehen. Beide Seiten sind in jeder Mail verlinkt. Hast du keine UID-Nummer, wird die ganze Zeile gelöscht.
3. **Einen bezahlten Tarif bei Proton Mail.** Versand über ein Programm (SMTP) geht laut Proton mit allen bezahlten Tarifen, aber nur mit einer Adresse der eigenen Domain.
   - Achtung beim Tarif: **Mail Plus** ist ein Tarif für Privatpersonen. Mit dem Kauf erklärst du laut den Bedingungen von Proton (Punkt 9), dass du als Verbraucher handelst. Für ein Unternehmen ist **Mail Essentials** gedacht (6,99 US-Dollar pro Benutzer und Monat bei jährlicher Zahlung, Stand 25.12.2026).
4. **Eine Antwort vom Proton-Support.** Proton nennt den Versand durch Webseiten und Programme ausdrücklich als Zweck, sagt aber nicht, wie viele Mails pro Stunde erlaubt sind. Schreib dem Support: „Ich möchte über SMTP Bestätigungs-Mails und Passwort-Links meiner Web-App an ihre Benutzer senden, am Anfang wenige pro Tag, höchstens 30 pro Stunde. Ist das mit meinem Tarif erlaubt, und welche Grenze gilt?“
   - Lautet die Antwort Nein, sag Claude Bescheid. Dann nehmen wir einen anderen Dienst. Alle Schritte bei Supabase bleiben gleich.
   - Schick dem Proton-Support nie Namen, E-Mail-Adressen oder Bildschirmfotos von Benutzern.

### Domain bei Proton eintragen

Die Domain staff-solutions.at bleibt bei checkdomain. Dort trägst du nur Einträge ein, die Proton dir anzeigt.

1. Öffne bei Proton **Settings → All settings → Domain names** und klicke auf **Add domain**. Trage `staff-solutions.at` ein.
2. Proton zeigt dir der Reihe nach diese Einträge. Übertrage sie bei checkdomain in die DNS-Einstellungen der Domain. Kopiere die Werte immer aus Proton, tippe sie nicht ab:

   | Eintrag | Wofür |
   |---|---|
   | 1 × TXT (`protonmail-verification=…`) | zeigt, dass die Domain dir gehört |
   | 2 × MX | Mails an deine Domain kommen bei Proton an |
   | 1 × TXT (SPF) | Proton darf für deine Domain senden. Es darf nur **einen** SPF-Eintrag geben. |
   | 3 × CNAME (DKIM) | jede Mail bekommt eine digitale Unterschrift |
   | 1 × TXT (DMARC) | sagt anderen Anbietern, was mit gefälschten Mails passiert |

   Gibt es bei checkdomain schon andere MX-Einträge, entferne sie erst, wenn die Adresse bei Proton angelegt ist. Einträge für die Webseite (A, AAAA, `www`) lässt du unverändert.
3. Lege bei Proton zwei Adressen an: `office@staff-solutions.at` für dich und `noreply@staff-solutions.at` nur für die automatischen Mails.
4. Warte, bis Proton bei allen Einträgen einen grünen Haken zeigt. Das kann bis zu einem Tag dauern. Sonst landen die Mails im Spam.

### SMTP-Token holen

1. Öffne bei Proton **Settings → All settings → IMAP/SMTP → SMTP tokens** und klicke auf **Generate token**.
2. Als Name trägst du `Supabase` ein, als Adresse wählst du `noreply@staff-solutions.at`.
3. Proton zeigt das Token **nur einmal**. Lass das Fenster offen, bis du es in Schritt 2 bei Supabase eingetragen hast.
4. Gib das Token nur dort ein. Schick es niemandem und schreib es nicht in den Chat. Hat es doch jemand gesehen, lösche es bei Proton und erstelle ein neues.

## 2. Supabase einstellen

Öffne [supabase.com/dashboard](https://supabase.com/dashboard) und dein Projekt. Links im Menü klickst du auf **Authentication**.

1. **Mail-Dienst eintragen.** Öffne **Emails → SMTP Settings** und schalte den eigenen Versand (Custom SMTP) ein.
   - Absender-Adresse (Sender email): `noreply@staff-solutions.at`. Absender-Name (Sender name): `Staff-Solutions`.
   - Server (Host): `smtp.protonmail.ch`. Port: `587`.
   - Benutzername: `noreply@staff-solutions.at`. Passwort: das **SMTP-Token**, nicht dein Proton-Passwort.
2. **Adresse der App.** Öffne **URL Configuration**. Bei **Site URL** trägst du die Adresse der App ein, zum Beispiel `https://staff-solutions.at`. **Ohne Schrägstrich am Ende.** Sonst stimmen die Links in den Mails nicht.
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
6. **Höchstzahl der Mails.** Öffne **Rate Limits**. Nach dem Einschalten des eigenen Versands sind es 30 Mails pro Stunde. Für den Anfang reicht das, erhöhe es nicht ohne Rücksprache mit Proton. Die Demo erlaubt höchstens 50 neue Demos pro Tag.

## 3. Datenschutz-Texte veröffentlichen

Die Datenschutzerklärung muss den Mail-Dienst nennen, **bevor** die erste Mail hinausgeht. Sag Claude: „Veröffentliche die Datenschutz-Texte für Proton.“ Die Texte stehen hier:

### Datenschutz-Texte für Proton

In `app/datenschutz.html`, Abschnitt 4: „Speicherdauer“ ersetzen und davor einfügen:

```html
<p><strong>Bestätigung der E-Mail-Adresse:</strong> Nach dem Ausfüllen des Formulars senden wir Ihnen eine E-Mail mit einem Link. Erst wenn Sie Ihre Adresse darüber bestätigen, legen wir die Demo-Firma an. So verhindern wir, dass jemand eine fremde Adresse verwendet. Hat jemand anderes Ihre Adresse eingetragen, verarbeiten wir sie nur für diese Prüfung (Art. 6 Abs. 1 lit. f DSGVO). Unser berechtigtes Interesse ist der Schutz vor Missbrauch.</p>
<p><strong>Passwort vergessen:</strong> Wenn Sie ein neues Passwort anfordern, senden wir einen Link an Ihre E-Mail-Adresse. Rechtsgrundlage ist beim Demo-Zugang Art. 6 Abs. 1 lit. b DSGVO. Bei Zugängen von Kundenfirmen handeln wir im Auftrag der jeweiligen Firma.</p>
<p><strong>Speicherdauer:</strong> Bestätigen Sie Ihre Adresse nicht, löschen wir Ihre Angaben nach etwa einem Tag. Nach der Bestätigung läuft die Demo 7 Tage und wird dann gesperrt. Danach löscht eine automatische Aufräumung, die jede Stunde läuft, die Demo-Firma, alle Daten und Dateien darin sowie Ihren Zugang. Für Protokolle gelten die Fristen in Abschnitt 5.</p>
```

Abschnitt 5, am Ende:

```html
<p><strong>Versand von E-Mails:</strong> E-Mails zur Bestätigung Ihrer Adresse und zum Zurücksetzen des Passworts versendet für uns Proton Mail (Proton AG, Schweiz) als Auftragsverarbeiter. Proton erhält dafür Ihre E-Mail-Adresse, den Inhalt der E-Mail und technische Angaben zur Zustellung. Die Server von Proton stehen nach dessen Angaben in der Schweiz, in Deutschland und in Norwegen. Für die Schweiz besteht ein Angemessenheitsbeschluss der Europäischen Kommission (Art. 45 DSGVO), in Norwegen gilt die DSGVO. Wenn wir den Support von Proton brauchen, können Angaben aus unserer Anfrage auch in anderen Ländern verarbeitet werden, etwa in den USA, in Nordmazedonien oder in Taiwan. Dafür sieht unser Vertrag mit Proton geeignete Garantien vor, zum Beispiel Standardvertragsklauseln (Art. 46 DSGVO).</p>
<p>Wir versenden auf diesem Weg keine Werbung. Eine Kopie jeder gesendeten E-Mail liegt in unserem Postfach. Wir löschen diese Kopien und Meldungen über nicht zustellbare E-Mails mindestens einmal im Monat, auch wenn Ihr Zugang schon früher gelöscht wurde. In Sicherungskopien von Proton können sie danach noch bis zu 30 Tage enthalten sein.</p>
```

Abschnitt 7, neuer Punkt in der Liste der Empfänger:

```html
<li>Proton AG (Schweiz) als unser Auftragsverarbeiter für den Versand von E-Mails (siehe Abschnitt 5), auf Grundlage eines Vertrags nach Art. 28 DSGVO.</li>
```

**Vertrag zur Auftragsverarbeitung:** Er ist laut Proton Teil der Nutzungsbedingungen und gilt für Unternehmen und Organisationen. Du musst nichts extra unterschreiben. Nimm einen Unternehmenstarif: Bei einem Tarif für Privatpersonen ist unsicher, ob der Vertrag für dich gilt. Speichere beides am Tag des Kaufs als PDF: [Vertrag](https://proton.me/legal/dpa) und [Nutzungsbedingungen](https://proton.me/legal/terms).

**Einmal im Monat aufräumen:** Proton löscht den Ordner „Gesendet“ nicht von selbst. Trag dir einen Termin in den Kalender ein. Lösche alle Mails von `noreply@staff-solutions.at` in „Gesendet“ und alle Mails an diese Adresse im Posteingang (zum Beispiel „nicht zustellbar“). Leere danach den Papierkorb. Das haben wir in der Datenschutzerklärung versprochen.

Bei einem anderen Dienst müssen Anbieter, Land, Speicherort und Fristen angepasst werden (Rolle `recht-datenschutz`).
Nutzen schon Kundenfirmen das Programm, muss Proton vorher als Unterauftragsverarbeiter in deren Vertrag stehen. Gibt es den Vertrag schon, informiere die Firmen rechtzeitig vorher, damit sie widersprechen können.

## 4. Einschalten

Vorher muss Claude die Datenbank-Änderung 052 und die Edge Function `demo` eingespielt haben. Frag im Zweifel nach.

1. Öffne in Supabase links **Edge Functions** und dort **Secrets**.
2. Bei **Key** trägst du `MAIL_VERSAND` ein, bei **Value** `an`.
3. Klicke auf **Save**. Das gilt sofort.

Zusätzlich braucht eine neue Demo noch den Zugangscode (Handbuch 11d). Soll sie für alle offen sein, sag Claude Bescheid.

## 5. Ausprobieren

Nimm eine echte Adresse, auf die du zugreifen kannst und mit der es noch keinen Zugang gibt.

1. Lege auf der Startseite eine Demo an. Es erscheint „Schau in dein Postfach“.
2. Die Mail kommt nach ein paar Minuten an, nicht im Spam-Ordner. Absender und Betreff stimmen.
3. **Prüfe den Link, ohne zu klicken.** Am PC hältst du die Maus über den Knopf. Der Link muss mit der Adresse deiner App beginnen und `app.html#bestaetigen=` enthalten. Steht dort eine andere Adresse, stimmt die **Site URL** nicht: weiter bei Schritt 6 und dann Claude fragen.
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

Supabase geprüft am 23.12.2026, Proton am 26.12.2026:
[Supabase: eigener Mail-Dienst](https://supabase.com/docs/guides/auth/auth-smtp),
[Mail-Vorlagen](https://supabase.com/docs/guides/auth/auth-email-templates),
[Gültigkeit der Links](https://supabase.com/docs/guides/auth/auth-email-passwordless),
[Passwort-Regeln](https://supabase.com/docs/guides/auth/password-security),
[Grenzen](https://supabase.com/docs/guides/auth/rate-limits),
[Geheimnisse der Edge Functions](https://supabase.com/docs/guides/functions/secrets),
[Proton: Versand über SMTP](https://proton.me/support/smtp-submission),
[Proton: eigene Domain](https://proton.me/support/custom-domain),
[Proton: Grenzen beim Senden](https://proton.me/support/email-sending-limits),
[Proton: Nutzungsbedingungen](https://proton.me/legal/terms),
[Proton: Auftragsverarbeitung](https://proton.me/legal/dpa),
[Proton: Datenschutz bei Proton Mail](https://proton.me/mail/privacy-policy),
[Proton: Preise für Unternehmen](https://proton.me/business/mail/pricing).
