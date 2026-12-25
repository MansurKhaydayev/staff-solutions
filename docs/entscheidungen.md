# Projektgedächtnis: Entscheidungen

Hier steht jede Entscheidung, die Mansur getroffen hat, mit Datum und Grund,
die neueste oben. Gepflegt von der `projektleitung`. So geht nichts verloren, auch
wenn ein Gespräch mit Claude endet. Jede Rolle liest diese Seite, bevor sie arbeitet.

## 25.12.2026: Öffentliche Startseite mit modernen Effekten

Mansur möchte, dass die öffentliche Startseite moderne Effekte bekommt, nach dem Vorbild der Animation, die er
geschickt hat (drehbares 3D-Auto auf dunkler Bühne). Die Anmeldung bleibt schlicht. Grund: Die Startseite sehen mögliche
Kunden zuerst, und der erste Eindruck zählt.
**Vorschlag, von Mansur noch nicht freigegeben:** die Umsetzung als 3D-Bühne mit drehbaren Geräten, auf denen das
Programm zu sehen ist (`docs/superpowers/specs/2026-12-25-startseite-3d-buehne-design.md`). Darüber entscheidet er im Pull Request.

## 22.12.2026: Demo-Firma branchenneutral

Die Demo-Firma war eine Fitnesskette („Demo Fitness Gruppe“, Studios, Mitglieder). Mansur fand die
Beispielnamen zu sehr auf die Fitnessbranche bezogen. Ab jetzt heißt die Demo „Muster Gruppe“ mit
Filialen, Filialleitung und Regionalleitung, Kunden statt Mitgliedern und neutralen Tätigkeiten und Texten.
Grund: Jeder Betrieb mit vielen Standorten soll sich in der Demo wiederfinden. Der Standardbegriff der App
für neue echte Firmen bleibt „Studio“ und ist in den Einstellungen änderbar.

## 22.12.2026: Impressum bleibt vorerst mit Platzhaltern

Es gibt noch keine angemeldete Firma (kein Gewerbe), und Mansur möchte seine private
Adresse nicht veröffentlichen. Darum bleiben Anschrift, Kontakt und Gewerbe-Angaben in
`app/impressum.html` und `app/datenschutz.html` vorerst Platzhalter. Die Startseite wird
bis dahin nicht beworben. Vor dem ersten Kontakt mit Interessenten: Gewerbe anmelden,
eine Geschäftsadresse festlegen und die Platzhalter ausfüllen.

## 20.12.2026: Demo-Zugang auf der Startseite

Besucher bekommen eine eigene Demo-Firma mit erfundenen Daten für 7 Tage, danach wird
sie gesperrt und gelöscht. Datenbank-Änderung und Edge Function `demo` werden erst
nach dem Merge von PR 13 eingespielt.

## 20.12.2026: Feste Rollen für das Projekt

Statt dass ein Claude alles macht, arbeitet ab jetzt ein ganzes Team mit festen
Rollen: Projektleitung, Entwickler, Code-Prüfer, Tester, Web-Designer, Recht und
Datenschutz, Geschäftsführung, Finanzen und Buchhaltung, Marketing und Vertrieb.
Die Rollen liegen in `.claude/agents/`, wann welche Rolle mitarbeitet, steht in
`CLAUDE.md`. Grund: bessere Qualität durch Fachleute pro Thema und eine
unabhängige Prüfung jeder Änderung.

## 25.11.2026: Glas-Design in Blau

Die App bekommt ein modernes Glas-Design in Blau statt des Papier-Looks. Lesbarkeit,
Kontrast und Bedienung am iPad haben Vorrang vor Effekten. Die festen Regeln stehen in
`docs/design-richtlinien.md`.
