# Öffentliche Startseite: 3D-Bühne und Effekte

Status: umgesetzt und am 26.12.2026 von Mansur freigegeben. Stand beim Schreiben: Vorschlag. Entschieden hat Mansur nur: moderne Effekte auf der Startseite nach seinem Vorbild, Anmeldung schlicht
(`docs/entscheidungen.md`, 25.12.2026). Die 3D-Bühne gibt er im Pull Request frei.

## Worum es geht

Mansur (25.12.2026): „Wir müssen mit der Zeit gehen.“ Die Startseite ist das Erste, was mögliche Kunden sehen, und soll
beeindrucken. Die Anmeldung und das Programm bleiben schlicht. Vorbild ist seine Animation „3D Interaction“ (Minh Pham):
dunkle Bühne, ein Produkt in 3D in der Mitte, Wechsel zwischen Produkten mit Schwung, Knopf „Explore“, danach lässt sich das
Produkt frei drehen und die Farbe wechseln. Wir übernehmen das Prinzip, nicht die Gestaltung oder Bilder.

## Ziel

- Oben auf `index.html` steht eine dunkle Bühne mit einem echten 3D-Gerät, auf dem das Programm läuft.
- Der Besucher versteht trotzdem in 5 Sekunden, was Staff-Solutions ist, und „7 Tage kostenlos testen“ bleibt die Haupthandlung.
- Kein Ziel: Änderungen an `app.html`, Anmeldung oder Programm. Keine neuen Texte über Funktionen, die es nicht gibt.
- Misslungen wäre es, wenn die Seite ruckelt, Text schlecht lesbar ist oder sie ohne Bewegung nicht funktioniert.

## Geprüfte Wege

1. **CSS-3D mit eigenem JavaScript (gewählt):** Geräte aus gestapelten Flächen, Bildschirmfotos bleiben gestochen scharf,
   keine Bibliothek, passt zur Sicherheitsregel in `netlify.toml`, läuft auf älteren iPads.
2. WebGL mit three.js: echte Spiegelungen, aber rund 700 KB fremder Code und unscharfe Schrift auf dem Bildschirm.
3. Fertiges Video: hübsch, aber nicht selbst drehbar, große Datei, Text nicht lesbar.

## Die Bühne (`app/buehne.css`, `app/buehne.js`, Abschnitt `.v-held` in `index.html`)

Volle Breite, in hell und dunkel immer dunkel (Marineblau #001222 bis #0a3a69, weiches Licht hinter dem Gerät, runde
Unterkante). Die feste Leiste oben liegt darüber und bleibt gut lesbar. Alle Schriften und der zweite Knopf
bekommen auf der Bühne eigene helle Farben, denn die Variablen aus `style.css` sind im hellen Modus dunkel.

Links: Zeile, h1, Satz, die zwei Knöpfe, kleiner Hinweis (Texte unverändert). Rechts: das Gerät. Unten: Auswahl der vier
Ansichten mit Pfeilen links und rechts. Bis 900 px Breite untereinander: Text, Gerät, Auswahl.

Vier Ansichten, jede ein eigenes Gerät aus Kanten, Rahmen, Rückseite mit Logo und Schatten am Boden:

| Ansicht | Gerät | Bild | Schwebende Hinweise |
|---|---|---|---|
| Kennzahlen | Laptop, Deckel klappt beim ersten Laden auf | `start-*` | „Fluktuation je Standort“, „Auf Knopfdruck als PDF“ |
| Personalakte | iPad quer | `akte-*` | „Verlauf und Dokumente“, „Jede Änderung im Protokoll“ |
| Unterschrift | Handy | `mappe-*` | „Unterschreiben am Gerät“, „Danach unveränderbar“ |
| Team | Bildschirm mit Fuß | `team-*` | „Nach Standort filtern“, „Befristung im Blick“ |

- **Maus:** Das Gerät neigt sich leicht zum Mauszeiger, ein Lichtstreifen wandert über das Glas. Die Hinweise schweben in
  anderer Tiefe.
- **Wechsel:** Das alte Gerät fliegt mit Drehung nach vorn oder zur Seite hinaus, das neue dreht sich herein (rund 0,8 s).
  Schnelle Klicks und Wechsel mitten in der Bewegung enden immer im richtigen Zustand.
- **Ziehen:** Mit Maus oder Finger drehen, mit Nachlauf. Am Handy bleibt senkrechtes Wischen das Scrollen der Seite.
- **„In 3D ansehen“:** Text und Hinweise blenden aus, das Gerät kommt in die Mitte und wird größer. Frei drehbar rundherum.
  Knöpfe: nach links drehen, nach rechts drehen, Bildschirm hell oder dunkel, schließen. Esc schließt, der Fokus geht zurück.
- Nichts läuft endlos von selbst (kein automatischer Wechsel).

## Beim Scrollen

- Abschnitte kommen mit kleiner Verschiebung herein, Karten leicht versetzt.
- Die Programm-Fenster (Akte, Team) richten sich beim Hereinscrollen aus leichter Schräglage auf.
- Karten: ein weicher Lichtschein folgt der Maus, dazu eine leichte Neigung. Nur bei Geräten mit Maus.
- Ablauf: Eine Linie verbindet die drei Schritte und zeichnet sich beim Hereinscrollen.

Auch diese Effekte stehen in `buehne.css` und `buehne.js`. Nichts darf versteckt bleiben: Beim Sprung zu einem Abschnitt
(`#fragen`), beim Drucken und wenn das Skript scheitert, ist der Inhalt sichtbar.

## Regeln

- Lesbarkeit, Kontrast und Bedienung am iPad haben Vorrang vor Effekten (Entscheidung 25.11.2026).
- `prefers-reduced-motion`: kein Hereinfliegen, keine Neigung, kein Nachlauf, Wechsel als sofortiger Tausch. Drehen per
  Knopf und Ziehen bleibt möglich.
- Ohne JavaScript ist alles sichtbar und die erste Ansicht steht fertig da. Verstecken darf nur, was JavaScript selbst
  vorbereitet hat.
- Nur `transform` und `opacity` animieren. `requestAnimationFrame` läuft nur, solange sich etwas bewegt und die Bühne
  sichtbar ist. Keine Unschärfe auf bewegten Flächen (Streifen-Fehler unter Windows, siehe Design-Richtlinien).
- Knöpfe mindestens 48 px, sichtbarer Fokus, Kontrast 4,5:1. Auswahl mit Tastatur bedienbar, gewählte Ansicht für
  Vorleseprogramme erkennbar. Versteckte Geräte nicht vorlesen und nicht mit Tab erreichbar.
- Bilder: nur die erste Ansicht sofort laden, die anderen mit `loading="lazy"` in versteckten Geräten, nie ein `<img>` ohne
  `src` (sonst scheitert `vorstellung.test.js`). Hell/Dunkel der Bildschirme folgt anfangs dem Gerät; die Quellen mit
  `prefers-color-scheme` lassen sich nicht per Knopf umschalten, das Skript muss die Bildquelle selbst setzen.
- Bilder branchenneutral (Entscheidung 22.12.2026): Die jetzigen Bilder zeigen noch „DemoFit“ und „Studioleitung“. Vorher mit
  `tests/ui/demo_vorstellung.js` neu erzeugen, neutrale Namen nur in diesem Skript setzen, nicht in `mock.js`.
- Adresse: keine neuen `#…`-Links für Ansichten. `willkommen.js` leitet unbekannte Anker ins Programm weiter.
- Esc schließt die 3D-Ansicht nur, wenn das Demo-Fenster nicht offen ist.
- Sicherheitsregel bleibt unverändert: keine `style`-Attribute im HTML, kein eingebettetes CSS oder JavaScript, keine
  fremden Server. Styles aus JavaScript nur über `element.style`.
- Bezeichnungen und Kommentare auf Deutsch wie im übrigen Code, Klassen mit `v-`.

## Tests

`tests/ui/buehne.test.js`: vier Ansichten wechseln (Klick, Pfeile, Tastatur, schnelle Klicks), Drehen per Ziehen und Knopf,
3D-Ansicht öffnen und mit Esc schließen samt Fokus, Bildschirm hell/dunkel, ruhiger Modus, ohne JavaScript alles sichtbar,
kein seitliches Scrollen auf allen vier Größen (hell und dunkel), keine Fehler, Knöpfe mindestens 48 px. `vorstellung.test.js` bleibt grün.

## Dokumente

`docs/handbuch.md` Abschnitt 11d und Dateiliste, `docs/design-richtlinien.md` Zeile „Bewegung“ (Ausnahme nur für die
öffentliche Startseite) und Zeile „Dunkelmodus“ (Bühne immer dunkel).

## Abstimmung mit PR 20 (Anmeldung und Demo-Zugang)

PR 20 ändert dieselben Dateien. Darum bleiben `willkommen.js`, `mock.js`, `vorstellung.test.js` und der Demo-Dialog hier
unverändert. In `index.html` ändern sich nur der Kopf (zwei Zeilen), `.v-held` und falls nötig die Abschnitte darunter,
in `willkommen.css` höchstens die alten Regeln zu `.v-held-bild` und `.v-handy`.
