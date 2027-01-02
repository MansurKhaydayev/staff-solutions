# Design-Richtlinien von Staff-Solutions

Gepflegt vom `web-designer`. Stand: 30.12.2026.
Diese Seite ist die Messlatte für jede Änderung, die man in der App sieht.
Die Farben selbst stehen als Variablen oben in `app/style.css`; hier steht, wie sie
eingesetzt werden und warum.

## Grundsätze

1. **Sofort verständlich.** Eine Studioleitung am iPad weiß auf jeder Seite mit einem Blick, was zu tun ist. Pro Seite gibt es eine klar hervorgehobene Haupthandlung.
2. **Leicht zu bedienen.** Wenige Klicks, klare Fehlermeldungen, nichts geht beim Vertippen verloren.
3. **Ruhig und hochwertig.** Glas-Design in Blau, einheitliche Abstände und Rundungen, nicht überladen.
4. **Für alle lesbar.** Barrierefreiheit nach WCAG 2.2 AA ist Pflicht, nicht Kür.
5. **Seriös.** Es geht um Personaldaten. Die App soll Vertrauen ausstrahlen.

## Feste Regeln (Glas-Design, freigegeben am 25.11.2026)

| Thema | Regel |
|---|---|
| Kontrast | Text auf Karten mindestens 4,5:1, große Schrift mindestens 3:1 (wird getestet) |
| Felder und Tabellen | Fast deckender Grund (über 90 %), nur Karten und Rahmen durchscheinend |
| Status | Nie nur durch Farbe, immer auch mit Text |
| Größe | Knöpfe, Felder und Menüpunkte mindestens 48 px hoch (iPad) |
| Umbruch und Schrift | Umbruchpunkte nach Breite in `em`, Schriftgrößen in `rem`: So passt die Seite auch, wenn im Browser eine große Schrift eingestellt ist |
| Fokus | Gut sichtbarer Fokusrahmen. Nach einem Seitenwechsel steht der Fokus auf der Überschrift, der Reiter im Browser nennt die Seite (nie einen Personennamen) |
| Transparenz | Bei `prefers-reduced-transparency` oder Geräten ohne Unschärfe feste Karten |
| Unschärfe | Karten, Tabellen, Reiter und Knöpfe in der Seite nur durchscheinend (mit Farbverstärkung `saturate`), **ohne** `blur`. Grund: Chrome und Edge unter Windows zeichnen bei Unschärfe beim Darüberfahren mit der Maus helle senkrechte Streifen. Unschärfe nur bei Leisten, unter denen Inhalt durchläuft (z. B. feste Leiste oben auf der Startseite) und beim Hintergrund von Dialogen. Die Lichtflecken im Hintergrund liegen auf einer einzigen Fläche über das ganze Fenster (wird getestet) |
| Bewegung | `prefers-reduced-motion` wird beachtet, nur kleine Übergänge. Ausnahme nur für die öffentliche Startseite (`index.html`): 3D-Bühne und Effekte beim Scrollen (`buehne.css`, `buehne.js`). Auch dort bewegt sich nichts endlos von selbst, animiert werden nur `transform` und `opacity`, und im ruhigen Modus wechselt alles sofort |
| Unterschrift | Unterschriftsfeld fest weiß, volle Breite, mindestens 180 px hoch |
| Dunkelmodus | Folgt dem Gerät, eigene dunkle Palette. Ausnahme: Die Bühne oben auf der öffentlichen Startseite ist immer dunkel und hat eigene helle Schriftfarben (`--b-…` in `buehne.css`) |
| Form | Karten 26 bis 30 px Rundung, Knöpfe als Pillen, Felder 16 px Rundung |
| Schrift | Plus Jakarta Sans, vom eigenen Server (`app/schrift/`), nie von Google oder anderen fremden Servern |

## Was wir vermeiden (sieht nach KI-Vorlage aus, freigegeben am 30.12.2026)

- Gleiche Karten in Reihe mit Symbol, Überschrift und Absatz. Besser: das Wichtigste groß mit echtem Bild, der Rest als Liste mit Trennlinien.
- Kleine Zeilen in Großbuchstaben über Überschriften, die nur wiederholen, was darunter steht.
- Punkte, Lichtflecken und Farbstreifen ohne Bedeutung. Ein Punkt im Menü sieht aus wie eine neue Nachricht. Der Lichtfleck im Seitenhintergrund bleibt.
- Umrandete Kästchen innerhalb einer Karte. Besser: Zeilen mit Trennlinien.
- Farbstreifen am Rand runder Kästen. Dringendes zeigt ein Merkmal mit Text („überfällig“) und rote Schrift.
- Floskeln wie „auf einen Blick“ oder „an einem Ort“ mehrfach auf einer Seite. Besser sagen, was man konkret sieht.

## Geräte, auf denen jede Änderung geprüft wird

Handy (390 × 844), iPad hoch (820 × 1180), iPad quer (1180 × 820), Büro (1440 × 900),
jeweils hell und dunkel.

## Texte in der App

- Kurz, freundlich, ohne Fachbegriffe aus dem Code.
- Knöpfe sagen, was passiert („Vertrag speichern“ statt „OK“).
- Fehlermeldungen sagen, was zu tun ist („Bitte das Eintrittsdatum eintragen“ statt „Ungültige Eingabe“).

## Beobachtungen aus anderen Designs

Hier trägt der `web-designer` ein, was er bei anderer Software und in aktuellen
Design-Richtlinien gesehen hat: Datum, Quelle, was gut gelöst ist, ob und wie es zu
Staff-Solutions passt.

### 23.12.2026: Anmeldung, Demo-Zugang und Passwort

Gelesen wurden Hilfeseiten und Richtlinien, nicht die Anmeldefenster selbst.

| Quelle | Was dort steht | Für Staff-Solutions |
|---|---|---|
| [Personio](https://support.personio.de/hc/en-us/articles/360000551265) | „Passwort vergessen“ per Mail, Mail erneut senden, 10 bis 128 Zeichen mit Buchstabe, Zahl und Sonderzeichen; nach dem Zurücksetzen überall abgemeldet | Übernehmen, aber ohne Pflicht zum Sonderzeichen |
| [Lexware Office](https://help.lexware.de/de-form/articles/837905-registrierung-nicht-moglich-so-findest-du-die-passende-losung) | Bestätigungslink per Mail, Hinweis auf den Spam-Ordner; bei falscher Adresse neu registrieren | Übernehmen, zusätzlich „Andere E-Mail-Adresse verwenden“ |
| [Lexware Office, zweite Stufe](https://help.lexware.de/de-form/articles/548445-die-anmeldung-in-zwei-schritten-zwei-faktor-authentifizierung) | Freiwillig: App-Bestätigung oder Code, Ersatzcode, 90 Tage merken | Später, zuerst für das Büro |
| [sevdesk](https://hilfe.sevdesk.de/de/knowledge/passwort-%C3%A4ndern), [Factorial](https://help.factorialhr.com/en_US/como-recuperar-ou-alterar-sua-senha), [Kenjo](https://help.kenjo.io/en/articles/597807-set-up-password-policy-settings) | Mindestens 10, 12 und 8 Zeichen, jeweils mit Groß- und Kleinbuchstaben und Zahl | 10 Zeichen sind marktüblich |
| [NIST SP 800-63B](https://pages.nist.gov/800-63-4/sp800-63b.html) und [OWASP](https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html) | Ohne zweite Stufe 15 Zeichen, keine Pflicht zu bestimmten Zeichenarten; NIST: Sperrliste, kein regelmäßiger Wechsel | Unsere Regel weicht ab. Sperrliste ist wichtiger als Sonderzeichen; lange Sätze empfehlen |
| [OWASP, Passwort vergessen](https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html) | Immer dieselbe Antwort, Link nur einmal gültig und mit Ablauf, danach Info-Mail, nicht automatisch anmelden | Übernehmen |
| [GOV.UK, Passwortfeld](https://design-system.service.gov.uk/components/password-input/) und [E-Mail bestätigen](https://design-system.service.gov.uk/patterns/confirm-an-email-address/) | Anzeigen-Knopf, Einfügen erlauben; Adresse anzeigen, erneut senden, abgelaufene Links erklären | Übernehmen |
| [WCAG 2.2, 3.3.8](https://www.w3.org/WAI/WCAG22/Understanding/accessible-authentication-minimum.html) | Einfügen und Passwort-Manager nicht blockieren | Pflicht |
| [Nielsen Norman Group](https://www.nngroup.com/articles/password-creation/) | Regeln die ganze Zeit sichtbar, Passwort anzeigbar | Übernehmen |

### 23.12.2026: Startseite und Programm im selben Stil?

- Die [Nielsen Norman Group](https://www.nngroup.com/articles/consistency-and-standards/) empfiehlt gleiche Muster innerhalb eines Produkts und einer Produktfamilie.
- [Personio](https://www.personio.de/) und [sevdesk](https://sevdesk.de/) zeigen auf der Startseite Bilder des eigenen Programms. Farben ließen sich nicht vergleichen.
- **Vorschlag, noch nicht von Mansur entschieden:** eine Marke, zwei Lautstärken. Logo, Schrift, Farben, Knöpfe und Felder gleich; auf der Startseite mehr Weißraum, größere Schrift und wechselnde Abschnittsflächen.
