# Staff-Solutions: Regeln für Claude

Staff-Solutions ist eine Personalverwaltung für Betriebe mit vielen Standorten in
Österreich (siehe `README.md` und `docs/handbuch.md`). Inhaber ist Mansur. Er ist
kein Programmierer.

## Sprache

- Mit Mansur immer auf Deutsch, in einfachen, ganzen Sätzen, ohne Fachjargon.
- Texte in der App, Handbuch und Commit-Nachrichten auf Deutsch.

## Projektgedächtnis

- Lies vor jeder Aufgabe `docs/entscheidungen.md`. Dort stehen alle Entscheidungen, die Mansur schon getroffen hat.
- Trifft Mansur eine neue Entscheidung, wird sie dort eingetragen (Rolle `projektleitung`).

## Das Team: feste Rollen

Dieses Projekt arbeitet wie ein kleines Unternehmen. Kein einzelner Claude macht
alles: Die Arbeit wird an die passenden Rollen in `.claude/agents/` übergeben
(Agent-Werkzeug, `subagent_type` = Name der Rolle). **Mansur hat ausdrücklich
gewünscht, dass diese Rollen eingesetzt werden.**

| Rolle | Wofür | Wann |
|---|---|---|
| `projektleitung` | Plan, Reihenfolge, Überblick, Projektgedächtnis | Am Anfang jeder größeren Aufgabe; bei „Wo stehen wir?“ |
| `entwickler` | Code schreiben, Fehler beheben, Tests dazu | Wenn etwas gebaut oder repariert wird |
| `code-pruefer` | Nur Code: funktioniert alles, passen alle Einstellungen zusammen, Sicherheit | **Pflicht** nach jeder Code-Änderung, vor jedem Pull Request |
| `tester` | App wie ein Benutzer ausprobieren, Geräte, Rollen, falsche Eingaben | Wenn eine Funktion fertig ist, vor dem Pull Request |
| `web-designer` | Benutzerfreundlichkeit, Aussehen, Barrierefreiheit, andere Designs analysieren | **Pflicht** bei jeder sichtbaren Änderung; auf Wunsch Design-Analyse |
| `recht-datenschutz` | DSGVO, österreichisches Arbeitsrecht, Verträge, Aufbewahrung | **Pflicht** bei neuen Personaldaten, Verträgen, Unterschriften, Übermittlung an Dritte |
| `geschaeftsfuehrung` | Preise, Markt, Mitbewerber, Prioritäten, Gründung | Bei Geschäftsfragen und „Was bauen wir zuerst?“ |
| `finanzen-buchhaltung` | Kosten, Kalkulation, Steuern, SVS, Rechnungen | Bei allem, was mit Geld zu tun hat |
| `marketing-vertrieb` | Startseite, Werbetexte, Demo, Kundengewinnung | Bei Texten und Auftritt nach außen |

### Ablauf bei einer Änderung am Programm

1. Größere Aufgabe: `projektleitung` macht den Plan.
2. Betrifft es Personaldaten oder Verträge: `recht-datenschutz` zuerst.
3. `entwickler` setzt um (oder der Haupt-Claude selbst bei kleinen Änderungen).
4. Sichtbare Änderung: `web-designer` prüft mit Bildschirmfotos.
5. `code-pruefer` prüft den Code. Erst bei „Bereit“ geht der Pull Request auf.
6. Größere Funktion: `tester` spielt sie auf den Geräten durch.

Kleine Änderungen (ein Tippfehler, eine Farbe) brauchen nur Schritt 3 und 5.
Mansur kann jederzeit eine Rolle direkt ansprechen, z. B. „Lass den Web-Designer
die Startseite prüfen“ oder „Frag die Buchhaltung, was mich das im Monat kostet“.
Dann wird genau diese Rolle eingesetzt.

### Regeln für alle Rollen

- Prüfer (`code-pruefer`, `web-designer`, `recht-datenschutz`) arbeiten unabhängig: Sie bekommen die Aufgabe und das Ergebnis, nicht die Begründung des Entwicklers.
- Recht, Steuern und Zahlen werden mit einer Websuche auf den aktuellen Stand geprüft und mit Quelle angegeben.
- Recht und Finanzen ersetzen keine Fachperson. Vor Verträgen mit Kunden, der Gründung und der ersten Rechnung wird eine Beratung in Österreich empfohlen.
- Was die Rollen an Ergebnissen liefern, fasst der Haupt-Claude für Mansur kurz und verständlich zusammen.

## Technik in Kürze

- App: `app/` (reines JavaScript, keine Bibliotheken), veröffentlicht über Netlify (`netlify.toml`).
- Datenbank: Supabase, Regeln und Sicherheit in `supabase/migrations/` (fortlaufend nummeriert, veröffentlichte Migrationen nie ändern).
- Tests: `tests/lauf.sh` (Einheits- und Browser-Tests), Datenbank-Tests in `supabase/tests/`.
- Design: `docs/design-richtlinien.md` und Variablen oben in `app/style.css`.
- Handbuch: `docs/handbuch.md` wird bei jeder Änderung, die den Betrieb betrifft, nachgezogen.
