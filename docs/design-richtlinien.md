# Design-Richtlinien von Staff-Solutions

Gepflegt vom `web-designer`. Stand: 25.12.2026.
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
| Fokus | Gut sichtbarer Fokusrahmen |
| Transparenz | Bei `prefers-reduced-transparency` oder Geräten ohne Unschärfe feste Karten |
| Unschärfe | Karten, Tabellen, Reiter und Knöpfe in der Seite nur durchscheinend (mit Farbverstärkung `saturate`), **ohne** `blur`. Grund: Chrome und Edge unter Windows zeichnen bei Unschärfe beim Darüberfahren mit der Maus helle senkrechte Streifen. Unschärfe nur bei Leisten, unter denen Inhalt durchläuft (z. B. feste Leiste oben auf der Startseite) und beim Hintergrund von Dialogen. Die Lichtflecken im Hintergrund liegen auf einer einzigen Fläche über das ganze Fenster (wird getestet) |
| Bewegung | `prefers-reduced-motion` wird beachtet, nur kleine Übergänge. Ausnahme nur für die öffentliche Startseite (`index.html`): 3D-Bühne und Effekte beim Scrollen (`buehne.css`, `buehne.js`). Auch dort bewegt sich nichts endlos von selbst, animiert werden nur `transform` und `opacity`, und im ruhigen Modus wechselt alles sofort |
| Unterschrift | Unterschriftsfeld fest weiß, volle Breite, mindestens 180 px hoch |
| Dunkelmodus | Folgt dem Gerät, eigene dunkle Palette. Ausnahme: Die Bühne oben auf der öffentlichen Startseite ist immer dunkel und hat eigene helle Schriftfarben (`--b-…` in `buehne.css`) |
| Form | Karten 26 bis 30 px Rundung, Knöpfe als Pillen, Felder 16 px Rundung |
| Schrift | Plus Jakarta Sans, vom eigenen Server (`app/schrift/`), nie von Google oder anderen fremden Servern |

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

_Noch keine Einträge._
