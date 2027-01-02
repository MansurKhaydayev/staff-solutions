# Projektgedächtnis: Entscheidungen

Hier steht jede Entscheidung, die Mansur getroffen hat, mit Datum und Grund,
die neueste oben. Gepflegt von der `projektleitung`. So geht nichts verloren, auch
wenn ein Gespräch mit Claude endet. Jede Rolle liest diese Seite, bevor sie arbeitet.

## 02.01.2027: Kein Anmelden mit Apple oder Google

Mansur hat entschieden: E-Mail und Passwort reichen. Gründe für die Empfehlung: Die Zugänge vergibt das Personalbüro, es
bräuchte eigene Konten bei Apple und Google, und bei Personaldaten ist ein Anbieter weniger einfacher.

## 30.12.2026: Anmeldeseite schlanker

Mansur hat ein Video mit Tipps für bessere Anmeldeseiten geschickt und dem Umbau zugestimmt: kein Begrüßungs- und
Werbetext, kein Kasten, ein ruhiges Bild mit Logo, Felder und Knöpfe am Handy unten, Impressum und Datenschutz ganz unten.
E-Mail und Passwort stehen gleich da, statt hinter einem zusätzlichen Knopf.
Am 02.01.2027 fand Mansur die linke Seite am großen Bildschirm mit dem Logo allein zu leer. Dort ist jetzt ein Ausschnitt
des Programms zu sehen.

## 26.12.2026: Zugangscode bleibt, Mail-Versand später über Proton

Der Zugangscode für die Demo bleibt vorerst: Er ist einfacher zu handhaben, und Bestätigungs-Mails sind gerade nicht
dringend. Mansur möchte Ende Dezember oder Anfang Jänner einen bezahlten Tarif bei Proton Mail kaufen. Danach kommt der Mail-Versand an die Reihe.

## 25.12.2026: Demo vorerst nur mit Zugangscode

Eine neue Demo braucht einen Code, den Mansur Interessenten selbst schickt (Proton Mail oder Gmail). Grund: Ohne
Bestätigungs-Mail konnte jeder mit einer erfundenen Adresse eine Demo anlegen, und am Anfang gibt es nur wenige
Interessenten. Bei mehr Reichweite übernimmt das die automatische Bestätigung per Mail (schon gebaut,
`docs/mail-versand-einrichten.md`). Die Domain staff-solutions.at liegt bei checkdomain.

## 25.12.2026: Öffentliche Startseite mit modernen Effekten

Mansur möchte, dass die öffentliche Startseite moderne Effekte bekommt, nach dem Vorbild der Animation, die er
geschickt hat (drehbares 3D-Auto auf dunkler Bühne). Die Anmeldung bleibt schlicht. Grund: Die Startseite sehen mögliche
Kunden zuerst, und der erste Eindruck zählt.
Umgesetzt als 3D-Bühne mit drehbaren Geräten, auf denen das Programm zu sehen ist
(`docs/superpowers/specs/2026-12-25-startseite-3d-buehne-design.md`). **Freigegeben:** Mansur hat sie am 25.12.2026
übernommen und am 26.12.2026 am iPhone geprüft.

## 23.12.2026: Anmeldung und Demo-Zugang strenger und bequemer

Mansur hat festgelegt: Das Demo-Fenster schließt nur, wenn man es selbst schließt, nicht beim Markieren mit der Maus.
Es zählen nur echte E-Mail-Adressen, und sie müssen per Mail bestätigt werden. Passwörter brauchen mehr als nur Ziffern,
lassen sich beim Eintippen ansehen und per Mail zurücksetzen. Grund: Das Programm soll nicht nur professionell wirken,
sondern es auch sein. Umgesetzt mit mindestens 10 Zeichen, Buchstaben und Ziffern, ohne häufige Passwörter.
Die Mails sind gebaut, aber ausgeschaltet, bis es einen Mail-Dienst gibt (`docs/mail-versand-einrichten.md`).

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

## 25.11.2026: Datensicherung erst nach Klärung einschalten

Mansur wartet mit der Datensicherung, bis die Fragen mit der Chefin und zum Datenschutz geklärt sind. Bis dahin gibt es nur
Demo-Daten. Am 26.12.2026 wurde sie fertig vorbereitet, aber nicht eingeschaltet (`docs/datensicherung.md`).

## 25.11.2026: Glas-Design in Blau

Die App bekommt ein modernes Glas-Design in Blau statt des Papier-Looks. Lesbarkeit,
Kontrast und Bedienung am iPad haben Vorrang vor Effekten. Die festen Regeln stehen in
`docs/design-richtlinien.md`.
