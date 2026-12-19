# Schnelle Suche und Excel-Export: Konzept (Entwurf zur Freigabe)

Stand: 19.12.2026 · Auftraggeber: Mansur Khaydayev · Projekt: Staff-Solutions

## 1. Worum es geht

Aus der Marktanalyse vom 19.12.2026 kommen zwei kleine Verbesserungen, die bei Wettbewerbern Standard sind
und in der Vorführung sofort auffallen:

1. **Schnelle Suche:** von jeder Seite aus einen Mitarbeiter finden und seine Akte öffnen.
2. **Excel-Export:** die Mitarbeiterliste so, wie sie gerade gefiltert ist, als Datei für Excel herunterladen.

Dazu kommt eine kleine Verbesserung der Startseite: Unter „Was ansteht“ stehen statt nur der Anzahl
die ersten offenen Punkte direkt, mit Link zur Akte.

## 2. Schnelle Suche

- **Wo:** ein Suchfeld oben in der Seitenleiste. Am Handy und am iPad hochkant steht es oben im
  aufgeklappten Menü.
- **Tastatur:** `Strg+K` (am Mac `Cmd+K`) oder `/` setzt den Cursor ins Suchfeld, sofern man nicht gerade in
  einem anderen Feld schreibt.
- **Treffer:** Schon ab dem ersten Buchstaben erscheinen bis zu 8 Treffer unter dem Feld. Je Treffer
  stehen Name, Funktion, Arbeitsort und Status (z. B. „noch nicht angemeldet“, „ausgetreten“). Aktive stehen
  vor Ausgetretenen. Gesucht wird wie in der Liste: Jedes Wort muss im Vor- oder Nachnamen vorkommen,
  Groß- und Kleinschreibung egal, und auch „Muller“ findet „Müller“.
- **Bedienung:** Mit Pfeil hoch/runter und Enter, mit Klick oder Tippen wird die Akte geöffnet. `Esc` schließt.
  Gibt es keine Treffer, steht dort „Niemand gefunden“.
- **Rechte:** Die Suche verwendet dieselben Daten wie die Mitarbeiterliste (`mitarbeiter_verzeichnis`). Jeder
  findet also nur, wen er auch in der Liste sieht. Keine neue Datenbankfunktion.
- **Barrierefreiheit:** echtes Suchfeld mit Beschriftung, Trefferliste als Auswahlliste für Screenreader,
  mindestens 48 px hohe Einträge am iPad.

## 3. Excel-Export der Mitarbeiterliste

- **Knopf** „Als Excel herunterladen“ über der Mitarbeiterliste, nur für das Büro (admin,
  geschaeftsfuehrung, hr). Ein eigenes Recht „Liste exportieren“ in der Rechtetabelle wäre für SaaS
  besser. Empfehlung: gleich als Recht anlegen, Vorgabe Büro.
- **Inhalt:** genau die Zeilen und Spalten, die gerade angezeigt werden, also mit Filter, Suche und Sortierung.
  Es sind nur Spalten dabei, die die Person sehen darf. Versicherungsnummer und IBAN kommen nie in den
  Export (Entscheidung von Claude: zu heikel für eine Datei, die herumgeschickt werden kann).
- **Format:** CSV mit Semikolon und UTF-8-Kennung, damit Excel in Österreich Umlaute und Spalten richtig
  öffnet. Datum als TT.MM.JJJJ, Beträge mit Komma. Dateiname
  `mitarbeiter_2026-12-19.csv`.
- **Schutz vor Formeln:** Zellen, die mit `=`, `+`, `-` oder `@` beginnen, bekommen ein Hochkomma davor, damit
  Excel keinen eingeschleusten Befehl ausführt.
- **Protokoll:** Jeder Export wird vermerkt: wer, wann, wie viele Zeilen, welcher Filter. Dafür gibt es eine
  neue Datenbankfunktion, die auch das Recht prüft. Ohne Vermerk gibt es keine Datei.
- **Nicht-Ziele:** Export der ganzen Akte, echte `.xlsx`-Datei, Export für den Lohnverrechner (eigene Projekte).

## 4. Startseite: offene Punkte direkt anzeigen

- Unter „Was ansteht“ stehen statt der Kachel „Offene Punkte: 12“ die ersten 5 Punkte als Zeilen: Name, was
  fehlt, Datum. Überfällige stehen oben und sind rot markiert (wie auf der Seite „Offene Punkte“). Darunter
  steht der Link „Alle 12 offenen Punkte“.
- Gleiches für „Zu unterschreiben“ bei der Chefin.
- Gleiche Daten wie heute (`offene_punkte`, `arbeitgeber_offen`), keine neue Datenbankfunktion.

## 5. Tests

- Einheitstests: Suche (Umlaute, mehrere Wörter, Reihenfolge), CSV (Semikolon, Umlaute, Formelschutz, Datum).
- Datenbank: Export-Vermerk nur mit Recht, nichts löschbar.
- Browser: Suche mit Tastatur und Touch, Export-Knopf nur fürs Büro, Startseite mit Liste, Handy und iPad.
