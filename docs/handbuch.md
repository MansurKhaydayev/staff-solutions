# Staff-Solutions: Handbuch für den Betreiber

Dieses Handbuch erklärt, wie Staff-Solutions aufgebaut ist und wie du es betreibst.
Es wächst mit jeder neuen Funktion. Stand: 26.12.2026.

---

## 1. Der Aufbau in einem Bild

Staff-Solutions besteht aus drei Teilen, die an drei verschiedenen Orten liegen:

```
  Browser (Handy, iPad, PC)
        │  öffnet
        ▼
  ┌─────────────┐   holt Daten   ┌──────────────────────┐
  │  Die App    │ ─────────────► │  Die Datenbank        │
  │  (Netlify)  │ ◄───────────── │  (Supabase)           │
  └─────────────┘   nur erlaubte └──────────────────────┘
        ▲            Daten
        │ veröffentlicht automatisch
  ┌─────────────┐
  │  Der Code   │
  │  (GitHub)   │
  └─────────────┘
```

| Teil | Wo | Was es ist |
|---|---|---|
| **Code** | GitHub, Repository `staff-solutions` | Alle Dateien des Programms, mit vollständigem Verlauf jeder Änderung |
| **App** | Netlify | Die Webseite, die Benutzer öffnen. Netlify holt sich den Code von GitHub und veröffentlicht ihn automatisch. |
| **Datenbank** | Supabase (Region EU, Irland) | Alle Daten und **alle Regeln**: wer was sehen darf, Prüfungen, Berechnungen |

**Das Wichtigste:** Die Sicherheit liegt in der **Datenbank**, nicht in der App.
Die App zeigt nur an, was die Datenbank herausgibt. Selbst wenn jemand die App
umgeht, bekommt er keine Daten, die er nicht sehen darf.

---

## 2. Wo liegt was im Code

| Ordner / Datei | Inhalt |
|---|---|
| `app/index.html` | Öffentliche Startseite: stellt das Programm vor, mit „Anmelden“ und „7 Tage kostenlos testen“ (Abschnitt 11d) |
| `app/willkommen.css`, `app/willkommen.js` | Aussehen der öffentlichen Seiten, Demo-Dialog, Weiterleitung alter Links |
| `app/buehne.css`, `app/buehne.js` | 3D-Bühne oben auf der Startseite und Effekte beim Scrollen (Abschnitt 11d) |
| `app/app.html` | Das Programm: Anmeldung, Formular, Liste, Einstellungen |
| `app/zugang.js` | Alles vor dem Programm: anmelden, Passwort vergessen, neues Passwort, E-Mail bestätigen (Abschnitt 11d) |
| `app/passwort.js` | Passwort-Regeln, Liste unter dem Feld, Knopf mit dem Auge. Dieselben Regeln stehen in `supabase/functions/demo/ablauf.js` |
| `app/passwort_aendern.js` | Fenster „Passwort ändern“ in der Seitenleiste (Abschnitt 4) |
| `app/anmeldehilfen.js` | Meldungen der Anmeldung auf Deutsch, Knopf „Mail erneut senden“ |
| `supabase/templates/` | Die beiden Mails (E-Mail bestätigen, neues Passwort) zum Einfügen bei Supabase |
| `docs/mail-versand-einrichten.md` | Anleitung: Mail-Versand einrichten, einschalten, testen, ausschalten |
| `app/reiter.js` | Wischbare Reiter mit Verlauf am Rand (Akte) und Sprungleiste der Einstellungen |
| `app/impressum.html`, `app/datenschutz.html` | Impressum und Datenschutzerklärung (Abschnitt 11d). Platzhalter in [eckigen Klammern] vor dem Start ausfüllen |
| `app/style.css` | Aussehen: Farben, Schrift, Abstände. Alle Farben stehen oben als Variablen (Glas-Design in Blau) |
| `app/untaetig.js` | Abmelden nach einer Stunde ohne Eingabe (Abschnitt 4) |
| `app/menue.js` | Menü-Knopf der Seitenleiste auf schmalen Bildschirmen |
| `app/app.js` | Ablauf der App: Daten laden, Formular, Mitarbeiterliste |
| `app/pruefungen.js` | Prüfregeln im Formular (Stunden, SV-Nummer, IBAN …) |
| `app/einstellungen.js` | Die Einstellungen-Seite (Rechte, Funktionen, Onboarding-Liste, Regeln) |
| `app/akte.js` | Personalakte: Seite, Reiter, Übersicht |
| `app/akte_verlauf.js` | Reiter „Anstellung & Verlauf“ und Stundenanpassung |
| `app/akte_dokumente.js` | Reiter „Dokumente“: hochladen, ansehen, ersetzen, Klärung schließen |
| `app/akte_stammdaten.js` | Reiter „Lohnverrechnung“ und „Änderung eintragen“ |
| `app/akte_protokoll.js` | Reiter „Protokoll“ |
| `app/startseite.js` | Startseite: was ansteht, vier Kernzahlen, Weg zur Auswertung |
| `app/auswertung.js`, `app/startseite.css` | Seite „Auswertung“ mit allen Kennzahlen, Diagrammen, Monatstabelle und PDF-Ausdruck (die CSS-Datei gilt für beide Seiten) |
| `supabase/functions/analyse/` | Edge Function: Personalanalyse als PDF (Recht prüfen, Download vermerken) |
| `app/kennzahlen.js` | Rechnungen für Startseite und Auswertung (Fluktuation, Stände, Verteilungen), ohne Seitenzugriff testbar |
| `app/offene_punkte.js` | Seite „Offene Punkte“ (wem fehlt was) |
| `app/akte_austritt.js` | Austritt und „nicht angetreten“ in der Akte: melden, bestätigen, korrigieren, Verlauf |
| `app/uebermittlung.js`, `app/sammelmail.js` | „An Lohnverrechner übermitteln“: PDFs speichern, Mail-Link, „Gesendet?“ |
| `app/datei.js` | Dateien prüfen (Typ, Größe), Fingerabdruck, Ablageort |
| `app/suche.js`, `app/export.js` | Schnelle Suche und Excel-Export (Abschnitt 11a) |
| `app/organigramm.js` | Organigramm (Abschnitt 11c) |
| `app/vertrag.js`, `app/einstellungen_vertrag.js` | Dienstvertrag und seine Vorlagen (Abschnitt 11b) |
| `app/fristen.js`, `app/feldfehler.js` | Ende der Befristung, Fehlermeldungen direkt am Feld |
| `app/hilfen.js` | Kleine Hilfen für alle Seiten (Datum, Euro, Text) |
| `app/schrift/` | Schrift Plus Jakarta Sans als Datei, mit Lizenz (Abschnitt 11) |
| `app/mappe.js`, `app/unterschrift.js` | Unterschriftsmappe am iPad, Unterschriftsfeld |
| `app/arbeitgeber.js` | Seite „Zu unterschreiben“ (Arbeitgeber) |
| `app/frist.js` | Fristregel für den Dienstantritt (Wiener Zeit) |
| `supabase/functions/mappe/` | Edge Function: erzeugt und legt das PDF der Mappe ab |
| `supabase/functions/demo/` | Edge Function: legt Demo-Firmen an und räumt sie weg (Abschnitt 11d) |
| `tests/` | Einheitstests, Browser-Tests und der lokale Lauf der Datenbank-Tests |
| `supabase/tests/` | Datenbank-Tests je Rolle |
| `app/api.js` | Verbindung zu Supabase |
| `app/config.js` | Adresse und öffentlicher Schlüssel der Datenbank |
| `supabase/migrations/` | Alle Änderungen an der Datenbank, nummeriert in der Reihenfolge, in der sie eingespielt wurden |
| `supabase/seed_demo.sql` | Die erfundene Demo-Firma |
| `supabase/config.toml` | Einstellungen für das Supabase-Werkzeug (z. B. Edge Function `demo` ohne Anmeldung) |
| `vorlagen/demo/` | Vertragsvorlagen mit Platzhaltern wie `{{name}}` |
| `generator/` | Werkzeuge zum Befüllen von Vorlagen |
| `netlify.toml` | Einstellungen für Netlify |

**Beispiel:** Du willst den Text „Dienstzettel speichern“ auf dem Knopf ändern.
Er steht in `app/app.html`. Suche dort nach dem Text, ändere ihn, speichere, fertig.

---

## 3. Rollen und Rechte

### Die Datenstufen

| Stufe | Inhalt |
|---|---|
| Verzeichnis | Name, Funktion, Arbeitsort, Dienstantritt – sieht **jeder** mit Zugang |
| Kontakt | Telefon, E-Mail |
| Personendaten | Adresse, Geburtsdatum, Stunden, Befristung |
| Entgelt | Netto, Brutto, Zulagen |
| Lohnverrechnung | Versicherungsnummer, IBAN, Staatsangehörigkeit |
| Dokumente | Verträge und Vereinbarungen |

Dazu kommt die **Reichweite**: alle Standorte, nur zugeordnete Standorte oder nur die eigenen Daten.

### Voreinstellung für eine neue Firma

| Rolle | Kontakt | Personendaten | Entgelt | Lohnverr. | Dokumente | Reichweite | Anlegen | Verwalten |
|---|---|---|---|---|---|---|---|---|
| Admin | ✅ | ✅ | ✅ | ✅ | ✅ | alle | ✅ | ✅ |
| Geschäftsführung | ✅ | ✅ | ✅ | ✅ | ✅ | alle | ✅ | – |
| Personalbüro | ✅ | ✅ | ✅ | ✅ | ✅ | alle | ✅ | – |
| Buchhaltung | ✅ | ✅ | ✅ | ✅ | – | alle | – | – |
| Verwaltung | ✅ | – | – | – | – | alle | – | – |
| Bereichsleitung (bei uns: Regionalleitung) | ✅ | ✅ | ✅ | – | ✅ | zugeordnete | ✅ | – |
| Standortleitung (bei uns: Studioleitung) | ✅ | – | – | – | ✅ | zugeordnete | ✅ | – |
| Mitarbeiter | – | – | – | – | – | eigene | – | – |

### Rollen, Gruppen und Begriffe (seit 29.11.2026)

Intern heißen die Leitungsrollen neutral `standortleitung` und `bereichsleitung`. Was in der App steht, kommt
aus der Spalte `bezeichnung` in `rollen_recht` (bei uns „Studioleitung“ und „Regionalleitung“).
Jede Rolle gehört zu einer **Gruppe** (`rollen_recht.gruppe`): `zentrale` (Admin, Geschäftsführung, Personalbüro),
`leitung` (Standort- und Bereichsleitung) oder `sonstige`. Die App und die Datenbank fragen nur die Gruppe ab,
nicht den Rollennamen. Die Gruppe lässt sich in der App nicht ändern.

Arbeitsorte und Funktionen haben die Werte `standort` und `zentrale` (früher `studio` und `buero`). Die Wörter,
die man sieht, stehen je Firma in der Tabelle `begriff` (bei uns `standort` = „Studio / Studios“,
`zentrale` = „Büro“).

### Rechte ändern

In der App unter **Einstellungen → Wer sieht was** ein Häkchen setzen oder entfernen.
Das gilt sofort. Nur Rollen mit „Verwalten“ (der Admin) sehen diese Seite.
Die Admin-Zeile selbst ist gesperrt, damit sich niemand aussperrt. Ab Migration 053 achtet auch die Datenbank darauf,
dass sich der letzte Admin einer Firma nicht selbst herabstuft (nicht aber im SQL Editor), und schreibt Änderungen an Zugängen, Rechten und Einstellungen ins Protokoll.

So ist die Seite Einstellungen bedienbar (seit 22.12.2026):

- **Sprungleiste oben:** Ein Klick auf „Wer sieht was“, „Funktionen“, „Regeln“ usw. springt direkt zu dem Bereich. Die Leiste zeigt nur Bereiche, die die eigene Rolle sieht (`app/reiter.js`, Kurznamen im Attribut `data-kurz` der Bereiche in `app/app.html`). Am Ende jedes Bereichs führt „Nach oben zur Übersicht“ zurück zur Leiste.
- **Was sofort gilt:** Alles in den Tabellen gilt sofort, sobald man ein Häkchen setzt oder ein Feld verlässt. Bereiche mit einem Knopf wie „Regeln speichern“ gelten erst nach dem Klick darauf. Das steht auch oben auf der Seite.
- **Kästchen:** Die ganze Tabellenzelle ist die Klickfläche (mindestens 48 Pixel), nicht nur das kleine Kästchen.
- **Breite Tabellen am iPad:** Folgen rechts noch Spalten, blendet ein weicher Verlauf den rechten Rand aus (gleiche Klassen `mehr-links`/`mehr-rechts` wie bei den Reitern, `app/reiter.js`). Bei „Wer sieht was“ und „Funktionen“ bleibt die erste Spalte (Rolle bzw. Funktion) beim seitlichen Wischen stehen; deckend hinterlegt wird sie erst, wenn die Tabelle gewischt ist.
- **Geldbeträge:** „1.234“ wird als 1234 gelesen (ein Punkt mit genau drei Ziffern danach), „,5“ als 0,50; Unsinn wie „1,2,3“ wird abgelehnt.
- **Geringfügigkeitsgrenze:** wird als Betrag angezeigt (z. B. 551,10). Man darf mit Komma oder Punkt eintippen.

### Wer darf welche Funktion anlegen

Unter **Einstellungen → Funktionen**. Das Personalbüro darf immer alles.
Büro-Funktionen kann nur das Personalbüro anlegen, und nur mit dem Büro als Arbeitsort.

### Wo das technisch steht

- Tabelle `rollen_recht` in Supabase: die Häkchen je Firma und Rolle.
- Funktion `app.sieht(...)`: prüft bei jedem Zugriff, ob jemand eine Stufe für einen Standort sehen darf.
- Funktion `mitarbeiter_verzeichnis()`: liefert die Mitarbeiterliste und füllt nur die erlaubten Spalten.
- Migrationen `…009_berechtigungsprofile.sql` und `…010_rechte_rekursion.sql`.

---

## 4. Häufige Aufgaben

### Einen neuen Benutzer freischalten

Noch ohne eigene Seite in der App. So geht es über Supabase:

1. Supabase → **Authentication → Users → Add user → Create new user**.
   E-Mail und ein vorläufiges Passwort eingeben (mindestens 10 Zeichen, Buchstaben und Ziffern),
   **Auto Confirm User** anhaken. Ist der Mail-Versand eingeschaltet, legt die Person über
   „Passwort vergessen?“ ihr eigenes fest.
2. Die **User UID** des neuen Benutzers kopieren.
3. Die **FIRMEN-ID** heraussuchen: Supabase → **Table Editor** → Tabelle `organisation`, Spalte `id` in der Zeile der
   richtigen Firma. Nie die Vorlage „Muster Gruppe“ (`de000000-…`) nehmen: Sie wird für jede Demo kopiert.
4. Supabase → **SQL Editor**, diesen Text einfügen, die Werte ersetzen, **Run**:

```sql
insert into public.profil (user_id, organisation_id, rolle)
values ('USER-UID', 'FIRMEN-ID', 'verwaltung');
-- rolle: admin, geschaeftsfuehrung, hr, verwaltung, buchhaltung,
--        bereichsleitung (Regionalleitung), standortleitung (Studioleitung), mitarbeiter
```

   Soll die Person im Organigramm ihre Vorgesetzten sehen, zusätzlich `profil.mitarbeiter_id` mit der `id` aus der
   Tabelle `mitarbeiter` befüllen (Abschnitt 11c).

5. Nur bei Regional- oder Studioleitung: die betreuten Studios zuordnen. Die FIRMEN-ID gehört auch hier dazu, weil
   Standorte in verschiedenen Firmen gleich heißen können.

```sql
insert into public.zustaendigkeit (user_id, standort_id, organisation_id)
select 'USER-UID', s.id, s.organisation_id
from public.standort s
where s.organisation_id = 'FIRMEN-ID' and s.name in ('Leoben', 'Bruck an der Mur');
```

**Regionalleiter wechselt das Gebiet:** alte Zuordnungen löschen, neue eintragen.

```sql
delete from public.zustaendigkeit where user_id = 'USER-UID';
```

### Einem Benutzer den Zugang entziehen

**Wichtig:** Ein Austritt in der App beendet den Zugang zum Programm **nicht**. Scheidet jemand mit eigenem Zugang aus,
bitte am letzten Arbeitstag von Hand entziehen. Ist die Person Admin, vorher prüfen, dass es in der Firma einen zweiten
Admin gibt: Im SQL Editor warnt die Datenbank davor nicht.

1. Supabase → **SQL Editor**, USER-UID ersetzen, **Run**. Das wirkt sofort, die Person sieht dann nichts mehr:

```sql
delete from public.zustaendigkeit where user_id = 'USER-UID';
delete from public.profil where user_id = 'USER-UID';
```

2. Supabase → **Authentication → Users**, die Person öffnen und sperren („Ban user“). Nicht löschen: Hat sie schon
   etwas eingetragen, lehnt die Datenbank das Löschen ab, damit nachvollziehbar bleibt, von wem ein Eintrag stammt.

### Angemeldet bleiben

Wer arbeitet, bleibt angemeldet: Das Programm erneuert die Anmeldung im Hintergrund (`app/api.js`). Nach **einer Stunde
ohne Eingabe** meldet es sich selbst ab, denn es zeigt Personaldaten. Fünf Minuten vorher fragt es „Bist du noch da?“.
Was noch nicht gespeichert war, geht beim Abmelden verloren. Danach lädt die Seite neu, damit die nächste Person nichts
von der vorigen sieht. Wer in einem zweiten Tab arbeitet, bleibt überall angemeldet.
Wer selbst auf „Abmelden“ klickt, ist auch in allen anderen Tabs abgemeldet.
Als Eingabe zählen Tippen, Klicken, Berühren und Scrollen. Die Dauer steht in `app/untaetig.js` (`UNTAETIG_MS`).
Wer den Tab schließt, ist wie bisher abgemeldet. Ist das Internet kurz weg, bleibt die Anmeldung bestehen.

### Das eigene Passwort ändern

Jede angemeldete Person macht das selbst, auch in der Demo und ohne Mail-Versand:

1. In der Seitenleiste unten auf **Passwort ändern** (am Handy zuerst auf **Menü**).
2. Aktuelles und neues Passwort eingeben, dann **Passwort speichern**.

Hier bleibt man angemeldet, alle anderen Geräte werden abgemeldet. Ein Gerät, auf dem das Programm gerade
offen ist, kann noch bis zu eine Stunde weiterarbeiten (Standard-Laufzeit einer Anmeldung bei Supabase).
Wer sein aktuelles Passwort nicht mehr weiß, nimmt „Passwort vergessen?“ auf der Anmeldeseite
oder fragt das Personalbüro. Es gelten die Passwort-Regeln aus Abschnitt 11d.
Ist die eigene Anmeldung schon abgelaufen, bittet das Fenster darum, sich neu anzumelden.

### Ein Studio oder eine GmbH anlegen

Supabase → **Table Editor** → Tabelle `gesellschaft` bzw. `standort` → **Insert row**.
Beim Studio wichtig: richtige GmbH, richtige Tarifzone (Wien oder Standard)
und `vertragsbezeichnung` (z. B. „Muster Bruck an der Mur“).

### Eine Änderung veröffentlichen

Jede Änderung am Code, die auf GitHub landet, veröffentlicht Netlify automatisch,
meist innerhalb einer Minute. Im Netlify-Dashboard unter **Deploys** siehst du,
ob es geklappt hat.

### Eine Änderung rückgängig machen

- **App:** Netlify → **Deploys** → eine frühere, funktionierende Version anklicken
  → **Publish deploy**. Damit ist die alte Version sofort wieder online.
- **Code:** Auf GitHub ist jede Änderung gespeichert. Eine frühere Fassung lässt
  sich jederzeit wiederherstellen.
- **Datenbank:** Änderungen an der Datenbank sind vorsichtiger zu behandeln.
  Nie einfach Tabellen löschen. Im Zweifel erst fragen.

---

## 5. Wenn etwas nicht funktioniert

| Wo schauen | Wie | Was du findest |
|---|---|---|
| **Browser** | In der App **F12** drücken → Reiter **Konsole** | Fehler der App, rot markiert |
| **Supabase** | Projekt → **Logs** | Fehler der Datenbank und Anmeldung |
| **Supabase** | Projekt → **Advisors** | Hinweise zu Sicherheit und Geschwindigkeit |
| **Netlify** | **Deploys** → letzte Veröffentlichung | Ob die App richtig veröffentlicht wurde |

Typische Meldungen:

| Meldung | Bedeutung |
|---|---|
| „Dein Zugang ist noch keiner Firma zugeordnet“ | Benutzer existiert, aber es fehlt der Eintrag in `profil` (siehe 4.) |
| „Bitte bestätige zuerst deine E-Mail-Adresse“ | Der Link in der Bestätigungs-Mail wurde noch nicht benutzt. Darunter steht „Mail erneut senden“ |
| „Das Zurücksetzen per E-Mail ist noch nicht eingeschaltet“ | Der Schalter `MAIL_VERSAND` ist aus (siehe `docs/mail-versand-einrichten.md`) |
| „Diese Änderung ist für deinen Zugang nicht erlaubt“ | Die Datenbank hat die Änderung abgelehnt, weil die Rolle das Recht nicht hat |
| „Du bist für dieses Studio nicht zuständig“ | Bei Leitungen fehlt die Zuordnung in `zustaendigkeit` |
| „Die Verbindung ist abgebrochen. Vielleicht ist der Dienstzettel trotzdem schon gespeichert.“ | Die Antwort kam nicht an. Zuerst in der Mitarbeiterliste nachsehen, dann erst noch einmal speichern |
| „Diese Person gibt es vielleicht schon“ | Name (und Geburtsdatum) oder Versicherungsnummer gibt es schon, siehe Abschnitt 8 |
| „Bitte in lateinischen Buchstaben schreiben, wie im Reisepass“ | Das Zeichen (z. B. arabisch, chinesisch, Emoji) lässt sich im PDF nicht drucken |
| „Das dauert zu lange“ | Der Server hat nicht geantwortet: nach 1 Minute, bei PDFs nach 2 und beim Hochladen nach 5 Minuten |
| Brutto „nicht in der Tabelle“ | Für diesen Netto-Betrag und diese Tarifzone gibt es keine Zeile in `brutto_tabelle` |

---

## 6. Grundregeln für Sicherheit

1. **Echte Mitarbeiterdaten gehören nie auf GitHub.** Nur in die Datenbank.
2. **Den geheimen Schlüssel** (service_role) aus Supabase nie in den Code oder in eine Nachricht kopieren. Der Schlüssel in `app/config.js` ist der öffentliche, der darf dort stehen.
3. **Vor dem echten Einsatz** in Supabase die Passwort-Regeln einstellen (mindestens 10 Zeichen, Buchstaben und Ziffern, siehe `docs/mail-versand-einrichten.md`), den Schutz vor gehackten Passwörtern einschalten (nur im Pro-Tarif) und einen Vertrag zur Auftragsverarbeitung abschließen.
4. **Zum Testen nur erfundene Daten.**
5. **Keine echten Daten ohne Datensicherung.** Die tägliche Sicherung ist gebaut, aber noch nicht eingeschaltet. Was sie
   macht, wie du sie einschaltest und wie man Daten zurückspielt, steht in `docs/datensicherung.md`.

## 7. Die Personalakte

Ein Klick auf einen Namen in der Mitarbeiterliste öffnet die Akte. Oben stehen Name, Funktion,
Arbeitsort, GmbH und der Status. Darunter, rot umrandet, die offenen Punkte dieser Person
(z. B. „Nachweis fehlt“). Die Reiter darunter zeigen nur, was die eigene Rolle sehen darf.
Passen nicht alle Reiter in die Breite (Handy, iPad), lässt sich die Leiste seitlich wischen: Ein weicher
Verlauf am Rand zeigt, dass noch Reiter folgen, und der geöffnete Reiter wird beim Öffnen sichtbar gerückt
(`app/reiter.js`).

| Reiter | Inhalt | Wer sieht ihn |
|---|---|---|
| Übersicht | Person, Kontakt, Anstellung heute, Entgelt heute, Onboarding, Urlaub (kommt später) | jeder in seiner Reichweite, Teile nach Datenstufen |
| Stunden | Platzhalter, kommt mit der Stundenauswertung | jeder |
| Anstellung & Verlauf | alle Stände der Arbeitszeit mit „gültig ab“ | Personendaten (Beträge nur mit Entgelt) |
| Dokumente | Unterlagen nach Kategorie, Onboarding-Checkliste | Dokumente (je Kategorie zusätzlich die passende Stufe) |
| Lohnverrechnung | Versicherungsnummer, IBAN, BIC, Staatsangehörigkeit mit früheren Werten | Lohnverrechnung |
| Protokoll | wer hat wann was geändert | Personalbüro |

Ändern dürfen nur Admin, Geschäftsführung und Personalbüro. Ausnahme: Studio- und
Regionalleitung dürfen Onboarding-Unterlagen ihrer Studios hochladen.

### Stundenanpassung eintragen

1. Akte öffnen → **Anstellung & Verlauf** → **Stundenanpassung eintragen**.
2. „Gültig ab“, Beschäftigung, Stunden, Tage und Netto eintragen. Das Brutto kommt aus der Brutto-Tabelle.
3. Speichern. Es entstehen ein neuer Stand, ein Entgelt-Eintrag und eine Vereinbarung **ohne Datei**.
   Bis die unterschriebene Vereinbarung hochgeladen ist, steht überall **„Nachweis fehlt“**.
4. Unterschriebene Vereinbarung scannen → **Nachweis hochladen**.

Es gelten dieselben Regeln wie beim Dienstzettel. Zusätzlich: nicht vor dem Dienstantritt, nicht vor
dem letzten Stand, nicht nach dem Austritt, höchstens 1 Jahr im Voraus.

**Tippfehler?** Ein Stand wird nie gelöscht. **Stornieren** (mit Grund) – er bleibt durchgestrichen
sichtbar und zählt nicht mehr. Danach den richtigen Stand neu eintragen. Der Stand aus dem
Dienstzettel kann nicht storniert werden.

### Stammdaten ändern (Name, Adresse, Bank, Versicherungsnummer …)

Es gibt kein freies Überschreiben. Stattdessen **Änderung eintragen** (Übersicht für Person und
Kontakt, Reiter Lohnverrechnung für Bank und Versicherungsnummer): neuer Wert, gültig ab, Grund.
Der alte Wert bleibt sichtbar („bis 12.11.2026: …“). Danach den Nachweis hochladen.
Rückwirkend geht das höchstens 3 Monate, in die Zukunft gar nicht.

**Längen und Schrift (ab Migration 054 auch in der Datenbank):** Vor- und Nachname je 100 Zeichen, Straße 120, Ort 80,
Telefon 30, E-Mail 254, Staatsangehörigkeit 60, BIC 11. Erlaubt sind lateinische Buchstaben mit allen Akzenten, Griechisch
und Kyrillisch, weil nur diese im PDF gedruckt werden können. Unsichtbare Zeichen, die beim Kopieren mitkommen, entfernt
die App. Ältere Einträge bleiben, wie sie sind, bis jemand genau dieses Feld ändert.

Eine **nachgereichte Versicherungsnummer** ist keine Änderung: Reiter Lohnverrechnung →
**Nummer eintragen**. Dafür braucht es keinen Nachweis.

### Dokumente

- Erlaubt sind PDF, JPG und PNG bis 10 MB. Am iPad kann man direkt fotografieren.
- Dateien liegen in einem **privaten** Speicher (Supabase Storage, Bereich `personalakte`).
  Ansehen geht nur über einen Link, der 5 Minuten gilt.
- **Nichts wird gelöscht.** Eine falsche Datei wird **ersetzt** (nur Büro). Die alte bleibt unter
  „frühere Fassungen“.
- Jede Datei bekommt einen **Fingerabdruck** (SHA-256). Damit lässt sich später zeigen, dass sie
  nicht verändert wurde.
- Wer welche Kategorie sieht: Onboarding und Sonstiges → Dokumente; Vereinbarungen → Dokumente
  und Entgelt; Anmeldung, Abmeldung, Nachweise zu Bank/Versicherung → Dokumente und
  Lohnverrechnung; Nachweise zu Personendaten → Dokumente und Personendaten.

### Onboarding-Unterlagen

Die Liste pflegst du unter **Einstellungen → Onboarding-Unterlagen**: Bezeichnung, Reihenfolge,
Pflicht, gilt für Studio/Büro/beide, aktiv. Nicht mehr benötigte Unterlagen **deaktivieren**
(löschen geht nicht; abgelegte Dokumente bleiben).

Beim Hochladen wählt man die Unterlage und das Ergebnis (unterschrieben oder abgelehnt).

- Freiwillige Unterlage abgelehnt → zählt als erledigt.
- **Pflichtunterlage abgelehnt** → „Klärung mit Geschäftsführung“. Nur das Personalbüro schließt
  sie (Reiter Dokumente → **Klärung schließen**, mit der Entscheidung als Vermerk).
- Ablehnung ohne Bogen (z. B. mündlich): Büro → Unterlage hochladen → **Ablehnung ohne Datei vermerken**.

### Offene Punkte

Die Seite **Offene Punkte** zeigt für alle aktiven Mitarbeiter: fehlende Onboarding-Unterlagen,
offene Klärungen, Stundenanpassungen und Stammdatenänderungen ohne Nachweis, nachzureichende
Versicherungsnummern. Filter nach Arbeitsort und Art. Leitungen sehen nur ihre Studios und nur
die Punkte ihrer Datenstufen.

### Wo das technisch steht

| Tabelle / Funktion | Zweck |
|---|---|
| `vertragsstand` | jeder Stand der Arbeitszeit mit „gültig ab“ (einzige Quelle für die Stunden) |
| `app.stand_am(dv, tag)` | welcher Stand an einem Tag gilt |
| `stunden_anpassen`, `stand_stornieren` | Stundenanpassung und Storno |
| `stammdaten_aenderung` | jede Stammdatenänderung mit altem und neuem Wert |
| `stammdaten_aendern`, `sv_nummer_nachtragen` | Änderung eintragen, Nummer nachreichen |
| `dokument` (+ Speicher `personalakte`) | Unterlagen; `dokument_ablegen` trägt eine hochgeladene Datei ein |
| `onboarding_unterlage`, `onboarding_klaerung` | Onboarding-Liste und Klärungen |
| `onboarding_stand(dv)` | Checkliste einer Person |
| `akte_kopf(dv)` | alles für die Übersicht – nur, was die Rolle sehen darf |
| `offene_punkte()`, `akte_protokoll(dv)` | Liste „Wem fehlt was“, Protokoll |

Direktes Ändern der Stunden im Dienstverhältnis oder der Stammdaten ist in der Datenbank
gesperrt. Nur du als Betreiber kannst im Notfall direkt per SQL ändern (dann ohne Nachweis –
bitte nur, wenn es wirklich nicht anders geht).

---

## 8. Die Unterschriftsmappe (iPad)

Der neue Mitarbeiter unterschreibt den Dienstzettel und die Onboarding-Unterlagen direkt am iPad.
Daraus entsteht ein PDF, das aussieht wie ein gedruckter Dienstzettel. Muster-PDFs erzeugt im
Terminal `node supabase/functions/mappe/muster.mjs` (Ablage im Ordner `docs/muster/`).

**Schrift und Sonderzeichen im PDF:** Das PDF nutzt die freie Schrift **DejaVu Sans Condensed** (sie ist
ungefähr so breit wie das frühere Helvetica). Damit erscheinen auch Namen wie „Ćirić“, „Işık“, „Олена“ oder „Αλέξανδρος“
richtig. Ein Zeichen, das die Schrift nicht kennt (z. B. ein Emoji), wird als „?“ gedruckt. Sehr lange
Wörter werden am Zeilenende mit Bindestrich getrennt. Die Schrift liegt gekürzt in
`supabase/functions/mappe/schrift.js`. Neu erzeugen nur mit `generator/schrift_kuerzen.py` (Anleitung im Kopf
des Skripts), nie von Hand. Weil die Datei zu groß ist, um sie beim Hochladen der Edge Function direkt
mitzuschicken, holt `index.ts` sie beim Hochladen von GitHub, fest auf einen Commit. Wird `schrift.js` neu
erzeugt, muss dieser Commit in `index.ts` angepasst werden; ein Test meldet es sonst. Kopfzeile, Feldbezeichnungen, Ort und Unterschriftsbeschriftung werden nicht
umbrochen; sehr lange Einträge dort können weiterhin über den Rand laufen.

### Der Ablauf

1. **Dienstzettel erfassen** (Leitung oder Büro). Danach erscheint der Knopf **Unterschriftsmappe öffnen**.
   Die Mappe ist auch später über die Akte erreichbar (Knopf **Unterschriftsmappe**).
   Gibt es die Person vielleicht schon, kommt vor dem Speichern ein Hinweis mit Link zur Akte. Verglichen wird der Name,
   wo die Rolle Personendaten sieht auch das Geburtsdatum, und wo sie die Lohnverrechnung sieht die Versicherungsnummer.
   Bei einer Wiedereinstellung: **Trotzdem neu anlegen**. Liegt die Akte außerhalb der eigenen Zuständigkeit, kommt kein
   Hinweis. Wird derselbe Dienstzettel nach einem Verbindungsabbruch noch einmal gesendet, entsteht er nur einmal.
2. **Mappe am iPad**: Zuerst der Dienstzettel, dann jede Onboarding-Unterlage. Der Mitarbeiter liest,
   setzt das Häkchen „gelesen“ und unterschreibt mit dem Finger oder Stift. Onboarding-Unterlagen kann er
   auch ablehnen („Lehnt ab“). **Später fortsetzen** ist jederzeit möglich.
3. **Arbeitgeber-Unterschrift**: Wer das Recht „Arbeitgeber-Unterschrift“ hat (Voreinstellung: Admin und
   Geschäftsführung), sieht den Menüpunkt **Zu unterschreiben**. Dringende Anmeldungen stehen oben.
   „Ansehen“ öffnet das PDF mit der Mitarbeiter-Unterschrift, „Unterschreiben“ zeigt den Dienstzettel zur
   Prüfung und das Unterschriftsfeld.
4. **Büro**: Im Reiter **Dokumente** am fertigen Dienstzettel **An Lohnverrechner übermittelt** und
   **Ausgehändigt …** (Ausdruck oder E-Mail) vermerken. Bis dahin steht es unter **Offene Punkte**.

Die Leitung sieht den vollständigen Dienstzettel (auch Entgelt) nur **bis zur Unterschrift**. Danach
nur noch „unterschrieben“.

**Einspielen:** Hinweis und Schutz vor doppelten Dienstzetteln brauchen Migration `054_dienstzettel_einmal`
(`dienstzettel_speichern`, DB-Test 31). Bis sie eingespielt ist, speichert die App wie bisher, ohne beides.
Die Zeichenbereiche und Längen stehen doppelt (`app/pruefungen.js` und Migration 054); ein Einheitstest vergleicht sie.

### Fristregel und dringende Anmeldung

- Ein Dienstantritt in der Vergangenheit ist nicht möglich.
- Wird der Dienstzettel **bis zur Stichzeit** (Voreinstellung 12:00, Wiener Zeit) erfasst, ist der früheste
  Dienstantritt der **nächste Tag**. Danach liegt **ein Tag dazwischen**. Beispiel: Freitag 18:00 →
  frühestens Sonntag. Gezählt wird sekundengenau: 12:00:00 ist noch rechtzeitig, 12:00:01 nicht mehr
  (Formular und Datenbank rechnen gleich).
- Früher geht es nur mit dem Häkchen **Dringende Anmeldung** und einem **Grund**. Wer das setzt, übernimmt
  die Verantwortung. Das Büro sieht den Grund unter Offene Punkte („Dringende Anmeldung: …“).
- **„noch nicht angemeldet“** (rot) steht in Liste und Akte, bis das Büro die Anmeldebestätigung unter
  der Kategorie **Anmeldung** hochlädt. Erst dann arbeiten lassen. Gezählt wird nur eine Bestätigung der
  eigenen Firma.
- Stichzeit und Tage dazwischen änderst du unter **Einstellungen → Regeln für Dienstverträge**.

### Wenn etwas nicht stimmt

| Fall | Was tun |
|---|---|
| Fehler im Dienstzettel (z. B. Adresse falsch) | Büro: Dokumente → **Neu unterschreiben lassen** (Grund ist Pflicht). Daten korrigieren, Mappe erneut durchgehen. Der alte Dienstzettel bleibt unter „frühere Fassungen“. |
| iPad defekt, auf Papier unterschrieben | Büro: Unterlage hochladen → **Dienstzettel (Papier, Notlösung)**. Wird als „Papier (Scan)“ gekennzeichnet. |
| „Die Daten wurden geändert“ beim Unterschreiben | Jemand hat während der Unterschrift etwas geändert. Mappe neu öffnen und erneut unterschreiben. |
| „Bitte erneut unterschreiben“ | Das iPad wurde gedreht. Die Unterschrift wird dabei gelöscht, damit sie nicht verzerrt wird. |

### Textbausteine

Unter **Einstellungen → Textbausteine für den Dienstzettel** stehen die Abschnitte, die auf jedem
Dienstzettel stehen (Urlaub, Kündigung …). Eine GmbH kann einen Abschnitt abweichend festlegen. Die Texte
der Onboarding-Unterlagen bearbeitest du bei den Onboarding-Unterlagen (**Text bearbeiten**).
Die Demo-Texte sind Platzhalter – die echten Texte bitte rechtlich prüfen lassen.

### Wie das PDF entsteht (Edge Function)

Das PDF erzeugt nicht das iPad, sondern ein kleines Programm bei Supabase, die **Edge Function `mappe`**
(Code: `supabase/functions/mappe/`). Sie prüft den Zugang, holt den Inhalt aus der Datenbank, vergleicht
den **Fingerabdruck des Inhalts** (damit genau das unterschrieben wird, was angezeigt wurde), erzeugt das
PDF, legt PDF und Unterschriftsbild im privaten Speicher ab und trägt alles ein. Den geheimen
Schlüssel dafür kennt nur Supabase selbst; er steht nirgends im Code.

Jedes PDF trägt unten **Dokument-Nr.** (steht auch im Dateinamen), den **Fingerabdruck des Inhalts**
und die Seitenzahl. Nichts wird gelöscht: Jede neue Fassung ersetzt die alte, die alte bleibt erhalten.

| Tabelle / Funktion | Zweck |
|---|---|
| `mappe_inhalt(dv)` | Schritte der Mappe mit Inhalt und Fingerabdruck |
| `mappe_ablegen(…)`, `arbeitgeber_ablegen(…)` | Eintragen nach dem Unterschreiben – nur die Edge Function darf das |
| `arbeitgeber_offen()`, `arbeitgeber_inhalt(dok)` | Liste „Zu unterschreiben“ |
| `arbeitgeber_offen_hinweise()`, `app.dienstzettel_aenderungen(dok)` | Was sich seit der Mitarbeiter-Unterschrift geändert hat (Feldnamen wie „Straße“, „IBAN“, „Vertragstexte“). Nur ein Hinweis, keine Sperre. Die App zeigt das noch nicht an. |
| `dienstzettel_neu_anfordern`, `dienstzettel_vermerken`, `dienstzettel_papier` | Büro-Aktionen |
| `textbaustein` | Abschnitte des Dienstzettels, je GmbH überschreibbar |
| `unterschrift` | wer wann wo in welcher Rolle unterschrieben hat |

**Rechtlich (nur Orientierung):** Die Unterschrift am iPad ist eine einfache elektronische Signatur.
Ob das für Dienstzettel und Einwilligungen reicht, bitte von der Chefin bzw. rechtlich klären lassen.
Bis dahin nur mit erfundenen Daten testen.

---

## 9. Austritt und Storno

Hier geht es um das Ende eines Dienstverhältnisses: Austritt, „nicht angetreten“, Abmeldung und Storno
beim Lohnverrechner. Nichts wird gelöscht. Jede Meldung und jede Korrektur bleibt im Verlauf sichtbar.

### Wer macht was

| Schritt | Wer | Wo |
|---|---|---|
| Austritt oder „nicht angetreten“ melden | wer Mitarbeiter **anlegen** darf, nur für die eigenen Studios | Akte, Knöpfe unter dem Kopf |
| Bestätigen, korrigieren | Personalbüro | Akte |
| An den Lohnverrechner übermitteln | Personalbüro | Offene Punkte, „An Lohnverrechner übermitteln“ |
| Abmelde- bzw. Storno-Bestätigung hochladen | Personalbüro | Akte, Reiter Dokumente |
| Abschrift der Abmeldung aushändigen | Personalbüro | Akte, Reiter Dokumente |

Status und Austrittsdatum sieht jeder mit Zugang. Art, Notiz und Grund sieht nur, wer die Stufe
**Personendaten** hat.

### Austritt

1. Die **Leitung** klickt in der Akte auf **Austritt melden**: letzter Arbeitstag, Art des Austritts,
   Notiz (freiwillig). Die Akte zeigt gelb „Austritt gemeldet“. Das Büro bekommt den offenen Punkt
   „Austritt bestätigen“. Am Rand „Rückfrage ans Büro“ öffnet eine Mail an das Personalbüro.
2. Das **Büro** klickt auf **Bestätigen**. Datum und Art sind vorbelegt und lassen sich ändern. Eine
   Abweichung wird im Verlauf vermerkt („Letzter Arbeitstag … statt …“). Erst jetzt gilt der Austritt.
   Die App erzeugt gleich das PDF „Austrittsmeldung“ für den Lohnverrechner.
   Kommt eine Kündigung direkt im Büro an, meldet das Büro selbst und lässt „gleich bestätigen“ angehakt.
3. Offener Punkt: „Abmeldung übermitteln bis TT.MM.JJJJ“ (letzter Arbeitstag plus Abmeldefrist,
   Voreinstellung 7 Tage). Ab Fristablauf steht er rot da, auch das Etikett in der Akte wird rot.
4. Nach der Sammelmail (siehe unten) steht „Abmeldebestätigung hochladen“. Die Bestätigung des
   Lohnverrechners unter Dokumente → Unterlage hochladen → Kategorie **Abmeldung** ablegen. Der Status
   wird grau „abgemeldet“.
5. Offener Punkt „Abschrift der Abmeldung aushändigen“: in Dokumente bei der Bestätigung
   **Abschrift ausgehändigt …** klicken und Ausdruck oder E-Mail wählen.

Bis einschließlich zum letzten Arbeitstag bleibt die Person in den aktiven Listen, in der Mappe und in
den offenen Punkten. Ab dem nächsten Tag (Wiener Datum) nicht mehr.

### Nicht angetreten

1. Die **Leitung** klickt ab dem geplanten Dienstantritt auf **Nicht angetreten** und gibt einen Grund an.
   Vorher gibt es den Knopf nicht. Dann reicht eine Rückfrage ans Büro, der Dienstzettel kann wie
   bisher neu angefordert werden.
2. Das **Büro** bestätigt.
3. War die Person schon angemeldet, steht rot **Storno ausständig**. Die App erzeugt das PDF
   „Storno der Anmeldung“. Nach der Sammelmail die Storno-Bestätigung unter Dokumente → Kategorie
   **Storno** hochladen. Danach grau „nicht angetreten“.
   War sie nie angemeldet, ist sie gleich „nicht angetreten“.
4. In den Kennzahlen zählt sie weder als Eintritt noch als Austritt.

### Korrigieren und zurücknehmen

Nur das Büro, immer mit Grund. In der Akte **Korrigieren**: neues Datum oder neue Art, oder das Häkchen
„Austritt zurücknehmen“ (die Person bleibt). Die alte Fassung bleibt im Verlauf durchgestrichen stehen.
War die Meldung schon beim Lohnverrechner, kommt automatisch eine **Korrektur** auf die Übermittlungsliste.
Bei „nicht angetreten“ gibt es nur „zurücknehmen“.

### Status in Akte und Liste

| Etikett | Bedeutung |
|---|---|
| gelb „Austritt gemeldet“ / „Nicht angetreten gemeldet“ | Leitung hat gemeldet, Büro hat noch nicht bestätigt |
| gelb „Austritt am TT.MM.JJJJ“ | bestätigt, Abmeldebestätigung fehlt noch |
| rot „… Abmeldefrist abgelaufen“ | wie oben, aber die Frist ist vorbei |
| rot „Storno ausständig“ | nicht angetreten, war angemeldet, Storno-Bestätigung fehlt |
| grau „abgemeldet“ | Abmeldebestätigung liegt vor |
| grau „nicht angetreten“ | erledigt |

In der **Mitarbeiterliste** wählt man unter „Zeigen“: Aktive (Voreinstellung),
**Ein- und Austritte** mit Zeitraum von–bis (Voreinstellung die letzten 7 Tage, ohne „nicht angetreten“),
Ausgetretene oder Alle. Wer Mitarbeiter anlegen darf, sieht rechts neben der Überschrift den Knopf
„Neuer Mitarbeiter“. Das ist auch die Wochenübersicht für die Verwaltung: Sie hat
ihren eigenen Zugang und sieht dort die Ein- und Austritte, aber keine Gehälter.

### Sammelmail an den Lohnverrechner, Schritt für Schritt

Jede GmbH hat ihren Lohnverrechner (Einstellungen → „Austritt und Lohnverrechner“, dort auch die
E-Mail-Adresse). Unter **Offene Punkte** steht oben „An Lohnverrechner übermitteln“, getrennt nach
Lohnverrechner: Anmeldungen (fertig unterschriebene Dienstzettel), Abmeldungen, Stornos, Korrekturen.

1. Fälle anhaken (Voreinstellung: alle mit PDF). Fehlt bei einer Zeile das PDF, zuerst **PDF erzeugen**.
2. **PDFs speichern und Mail öffnen** klicken. Der Browser speichert die PDFs nacheinander. Beim ersten
   Mal fragt er eventuell, ob die Seite mehrere Dateien speichern darf: erlauben.
3. Die App zeigt die **genauen Dateinamen** und wo sie liegen: im Ordner **Downloads**
   (am iPad: Dateien-App → Downloads). Die Namen beginnen mit Datum und Lohnverrechner, z. B.
   `2026-11-26_Demo-Lohnbuero_Abmeldung_Muster-Max.pdf`.
4. Das Mailprogramm öffnet sich mit Empfänger, Betreff (z. B. „Staff-Solutions: 3 Anmeldungen,
   1 Abmeldung, 26.11.2026“) und Text. Im Text stehen nur Art, Name, GmbH und Datum, nie
   Versicherungsnummer, Bank oder Gehalt. Bei mehr als 30 Fällen wird die Liste gekürzt
   („… und 12 weitere, siehe Anhänge“).
5. Die PDFs anhängen und **selbst senden**. Die App sendet nie selbst.
6. Zurück in der App: **Gesendet?** „Ja, gesendet“ vermerkt alle angehakten Fälle als übermittelt.
   „Nein, noch nicht“ ändert nichts, die Fälle bleiben auf der Liste. Wurde ein Fall in der Zwischenzeit
   korrigiert, wird nur vermerkt, was noch offen war. Die Korrektur kommt neu auf die Liste.

Fehlt beim Lohnverrechner die E-Mail-Adresse, ist der Knopf gesperrt und die App sagt, wo man sie einträgt.
Der bisherige Knopf „An Lohnverrechner übermittelt“ beim Dienstzettel bleibt für Fälle, die auf anderem
Weg geschickt wurden.

### Hinweis zur Urlaubsersatzleistung

Die Austrittsmeldung enthält den Hinweis, dass der Lohnverrechner offenen Urlaub als
Urlaubsersatzleistung abrechnet. Den Resturlaub selbst rechnet die App noch nicht (kommt mit der
Stundenauswertung).

### Einstellungen

Unter Einstellungen → **Austritt und Lohnverrechner** (nur Admin): Abmeldefrist (1 bis 7 Tage, mehr erlaubt § 33 ASVG nicht),
Mail-Adresse des Personalbüros (für „Rückfrage ans Büro“), E-Mail je Lohnverrechner und die
Austrittsarten (umbenennen, Reihenfolge, deaktivieren, neue hinzufügen). Austrittsarten werden nie
gelöscht, damit alte Meldungen ihre Art behalten.

### Wo das technisch steht

| Was | Wo |
|---|---|
| Meldungen (jede Fassung) | Tabelle `austritt_meldung`, nur über Funktionen beschreibbar |
| Status | `app.dv_status(dv)` (berechnet, nie gespeichert), für Listen `mitarbeiter_status()` |
| Melden, bestätigen, korrigieren | `austritt_melden`, `austritt_bestaetigen`, `austritt_korrigieren`, Verlauf `austritt_verlauf` |
| Übermittlungsliste und Vermerk | `uebermittlung_offen`, `uebermittlung_vermerken`, Tabelle `sammelversand` |
| PDFs Austrittsmeldung, Storno, Korrektur | Edge Function `mappe`, Aktion `meldung` (`meldung_inhalt`, `meldung_ablegen`) |
| Dateinamen, Betreff, Mail-Text | `app/sammelmail.js` |
| Oberfläche | `app/akte_austritt.js`, `app/uebermittlung.js` |
| Tests | `supabase/tests/16_austritt.sql` bis `19_storno_hochladen.sql`, `tests/ui/austritt.test.js`, `tests/unit/sammelmail.test.mjs`, `tests/unit/meldung_ablauf.test.mjs` |

---

## 10. Startseite und Auswertung (Kennzahlen)

Nach der Anmeldung kommt die **Startseite**. Sie zeigt bewusst wenig, damit man nach der Anmeldung nicht erschlagen wird
(Wunsch Mansur 20.12.2026). Alle Details stehen auf der eigenen Seite **„Auswertung“** in der Seitenleiste.

**Startseite**
- **Was ansteht (30 Tage):** die ersten 5 offenen Punkte (überfällige zuerst), „Zu unterschreiben“, noch nicht angemeldet,
  kommende Dienstantritte, Probezeit endet, Befristung endet.
- **Personalstand:** genau vier Zahlen für den laufenden Monat: im Dienst heute, Eintritte, Austritte,
  Fluktuation der letzten 12 Monate. Darunter der Link „Alle Zahlen in der Auswertung“.
- Keine Auswahl von Jahr, Monat oder Arbeitsort, keine Diagramme, kein PDF-Knopf.

**Auswertung** (Auswahl von Jahr, Monat und Arbeitsort oben)
- **Gewählter Monat** (Voreinstellung: der laufende Monat, gezählt bis heute): im Dienst, Eintritte, Austritte,
  Fluktuation im Monat; darunter **Letzte 12 Monate**: Fluktuation und Frühfluktuation.
- **Jahr:** Säulen für Eintritte und Austritte, Linie für den Personalstand, Tabelle mit allen Monaten.
  Die Jahressummen stehen nur in der Tabellenzeile „Jahr“, die Frühfluktuation im Jahr darunter. Jede Zahl steht nur einmal.
  Am Handy zeigt die Tabelle kurze Monats- und Spaltennamen und passt ohne seitliches Scrollen.
- **Personal heute:** Vollzeitäquivalente, durchschnittliche Betriebszugehörigkeit, Brutto im Monat,
  Aufteilung nach Arbeitsort, Beschäftigungsart und Funktion. „Im Dienst heute“ steht hier nur, wenn oben ein früherer Monat gewählt ist.

**So wird gerechnet**
- Fluktuation = Austritte ÷ durchschnittlicher Personalstand × 100.
  Monat: Durchschnitt aus Stand am Anfang und Ende. 12 Monate und Jahr: Durchschnitt der Monatsend-Stände.
- Frühfluktuation = Anteil der Austritte, deren letzter Arbeitstag noch in der Probezeit lag
  (Probezeit aus den Einstellungen, `probezeit_monate`).
- Eintritt = erster Arbeitstag, Austritt = letzter Arbeitstag (Feld `austritt` im Dienstverhältnis).

**Rechte:** Die Zahlen kommen aus `mitarbeiter_verzeichnis`. Jede Rolle sieht also nur die Mitarbeiter in ihrer Reichweite.
Beschäftigungsart, Vollzeitäquivalente und Befristungen nur mit „Personendaten“, Brutto nur mit „Entgelt“.

**PDF herunterladen:** Knopf „PDF herunterladen“ in der Auswertung (gewählter Monat und Arbeitsort). Nur Rollen mit dem Recht
**„Analyse herunterladen“** sehen den Knopf. Voreinstellung: Admin und Geschäftsführung.
- Das PDF erzeugt die Edge Function `analyse` mit dem Zugang der Person. Die Datenbank prüft das Recht
  (`public.analyse_export_vermerken`) und schreibt **jeden Download ins Protokoll** (`audit_log`, Tabelle „analyse“).
  Die Protokoll-Nr. steht im PDF.
- **Recht vergeben oder entziehen:** Wer das Recht vergeben darf (Spalte `vergibt_analyse_export`, Voreinstellung
  Admin und Geschäftsführung), findet unter **Einstellungen → Analyse herunterladen** einen Haken je Rolle
  (Wunsch Mansur 26.11.2026: gehört in die Einstellungen, nicht auf die Startseite oder Auswertung). Wer nur vergeben, aber nicht
  „Einstellungen verwalten“ darf (Geschäftsführung), sieht in den Einstellungen nur diesen Teil.
  Jede Änderung steht im Protokoll (`audit_log`, Aktion „analyse_recht“). Direkt in der Tabelle lässt sich das Recht nicht ändern.
- Wer vergeben darf, lässt sich in der App nicht ändern, nur per SQL durch den Betreiber.
- Hinweis: Ein Bildschirmfoto oder „Drucken“ der Seite kann die App nicht verhindern. Das Recht steuert den offiziellen Download.

**Hinweis:** Solange kein Austritt erfasst ist, steht auf Startseite und Auswertung ein kurzer Hinweis, und Austritte und
Fluktuation sind 0. Personen mit Brutto „offen“ zählen beim „Brutto im Monat“ nicht mit.

---

## 11. Das Aussehen (Glas-Design)

- **Farben ändern:** Ganz oben in `app/style.css` stehen die Farb-Variablen für hell und dunkel (zum Beispiel `--tanne` für Links, `--knopf` für Knöpfe, `--himmel` für den Hintergrund). Dort ändern, nicht an einzelnen Stellen.
- **Schrift:** Plus Jakarta Sans liegt als Datei im Ordner `app/schrift/` und wird vom eigenen Server geladen, nicht von Google. So geht beim Öffnen der App keine Internet-Adresse eines Besuchers an Google (Datenschutz). `netlify.toml` erlaubt deshalb Schriften nur vom eigenen Server. Die Schrift ist frei (Lizenz: `app/schrift/LIZENZ.txt`, Quelle: Paket `@fontsource-variable/plus-jakarta-sans` 5.3.1). `tests/ui/liste_schrift.test.js` prüft, dass kein Aufruf an fremde Server geht.
- **Spalte „Kontakt“:** Telefon und E-Mail stehen in einer Zeile. Wird es eng, bricht die E-Mail vor dem @ um (lange Adressen auch vor Punkten), nicht mitten im Wort. Nur ein ungewöhnlich langes Wort ohne Punkt oder Bindestrich kann am Handy noch zerfallen.
- **Seitenleiste:** Auf breiten Bildschirmen (ab 1000 Pixel) immer sichtbar, auf dem iPad hochkant und am Handy hinter dem Knopf „Menü“.
- **Keine Unschärfe in der Seite (seit 22.12.2026):** Karten, Tabellen, Reiter und Knöpfe sind durchscheinend, aber ohne Unschärfe (`blur`). Chrome und Edge unter Windows haben beim Darüberfahren mit der Maus sonst helle senkrechte Streifen durch die Akte gezeichnet. Die zwei Lichtflecken im Hintergrund liegen auf einer einzigen Fläche über das ganze Fenster (`body::before`, Lage in `--licht-1` und `--licht-2`). Der Design-Test prüft beides. Unschärfe gibt es nur noch bei der festen Leiste oben auf der Startseite und hinter Dialogen.
- **Lesbarkeit:** Karten sind nur teilweise durchsichtig, Eingabefelder fast deckend. Wer am Gerät „Transparenz reduzieren“ eingestellt hat, sieht feste Karten. Das Unterschriftsfeld und das Blatt der Mappe bleiben immer weiß.
- **Prüfung:** `tests/ui/design.test.js` berechnet auf den Hauptseiten den Kontrast jedes Textes (mindestens 4,5 zu 1, große Schrift 3 zu 1) und prüft, dass Knöpfe und Felder mindestens 44 Pixel hoch sind. Bilder zum Anschauen erzeugt `tests/ui/demo_design.js`.
- **Sicherheitsregel:** `netlify.toml` verbietet dem Browser Stile und Befehle, die direkt im HTML stehen (`style="…"`, `onsubmit="…"`). Längen und Reaktionen deshalb immer in den JavaScript-Dateien setzen. Alle Browser-Tests laufen mit derselben Regel. Gesperrte Stellen erscheinen dort als JavaScript-Fehler (`jsFehler`), deshalb am Ende jedes Tests mitprüfen. Außerdem sperrt die Regel Plugins (`object-src 'none'`), ein fremdes `<base>` und Formulare, die an eine andere Adresse senden (`form-action 'self'`). Kamera, Mikrofon, Standort, Bezahlen und USB sind über `Permissions-Policy` abgeschaltet; braucht eine neue Funktion davon etwas, muss `netlify.toml` angepasst werden (`tests/unit/sicherheitsregeln.test.mjs` prüft die Einstellungen).
- **iPhone und iPad (Safari):** Safari zeichnet Datum-, Zeit-, Zahl- und Auswahlfelder anders als Chrome. Darum haben alle einzeiligen Felder am Ende von `app/style.css` dieselbe Höhe (48 Pixel), `appearance: none` und `min-width: 0`; Auswahlfelder bekommen einen eigenen Pfeil. Formularkarten haben keine Unschärfe, weil Safari Überschriften in unscharfen Karten verwischt. Der Design-Test prüft, dass Felder in ihrer Karte bleiben, gleich hoch sind und sich nicht überlappen. Ein echtes iPhone ersetzt das nicht: Neues am besten dort kurz ansehen.
- **Gleiche Namen:** `startseite.css` und `style.css` teilen sich eine Seite. Klassennamen deshalb nicht doppelt vergeben (so war die Rechte-Erklärung in den Einstellungen mit dem Diagramm-Legendenstil vermischt und deshalb schief).

---

## 11a. Schnelle Suche und Excel-Export (seit 19.12.2026)

**Suche:** Oben in der Seitenleiste steht ein Suchfeld. Am PC springt man mit `Strg+K` (Mac: `Cmd+K`, wirkt
überall) oder `/` hinein (`/` nur, wenn man nicht gerade in einem anderen Feld schreibt). Schon ab dem ersten Buchstaben
erscheinen bis zu 8 Treffer: aktive Personen zuerst, Ausgetretene danach. Umlaute und Akzente sind egal
(„muller“ findet „Müller“). Pfeiltasten und Enter oder ein Tippen öffnen die Akte, `Esc` leert das Feld.
Jeder findet nur, wen er auch in der Mitarbeiterliste sieht (gleiche Datenbankfunktion
`mitarbeiter_verzeichnis`). Ist die geladene Liste älter als eine Minute, holt die Suche sie beim Klick ins Feld
neu, damit gerade angelegte Personen gefunden werden. Beim Abmelden wird alles geleert.

**Export:** Über der Mitarbeiterliste steht „Als Excel herunterladen“. Exportiert wird genau das, was gerade
angezeigt wird (Filter, Suche, Sortierung), als CSV mit Semikolon, die Excel direkt öffnet
(`mitarbeiter_JJJJ-MM-TT.csv`).
- Wer exportieren darf, steht in der Rechtetabelle in der Spalte **„Liste exportieren“** (Voreinstellung:
  Admin, Geschäftsführung, Personalbüro).
- Kontakt und Arbeitszeit kommen nur in die Datei, wenn die Rolle diese Datenstufen sieht.
  **Versicherungsnummer und IBAN kommen nie in den Export.**
- Jeder Export wird vorher im Protokoll vermerkt (`audit_log`, Tabelle `mitarbeiterliste`, Aktion `export`,
  mit Anzahl der Zeilen und Filter). Lehnt die Datenbank ab, entsteht keine Datei.
- **Ehrlich gesagt:** Das Recht steuert den Knopf und sorgt für den Vermerk. Die Daten selbst stehen ohnehin schon
  in der Liste im Browser. Es ist also ein Protokoll, keine Sperre. Wer etwas nicht sehen soll, bekommt die
  Datenstufe nicht.
- Zellen, die mit `=`, `+`, `-` oder `@` beginnen, bekommen ein Hochkomma davor, damit Excel nichts als Formel
  ausführt. Telefonnummern werden darum als `0043 …` statt `+43 …` geschrieben, und eine
  Nummer ohne Leerzeichen bekommt eines nach der Vorwahl. Sonst würde Excel die führende Null streichen.
- Technisch: `app/export.js` (CSV), `app/suche.js` (Suche), Migrationen 041 und 042, DB-Test 21.

## 11c. Das Organigramm (seit 20.12.2026, nach Rollen seit Migration 047)

**Wozu:** Wer leitet gerade was? Das Büro sieht Wechsel sofort, jeder Mitarbeiter weiß, wer seine Vorgesetzten sind.

**Wer was sieht** (entscheidet die Datenbank, Funktion `public.organigramm`):

| Rolle (Reichweite) | sieht |
|---|---|
| Büro (Reichweite „alle“: Admin, Geschäftsführung, Personalbüro, Verwaltung, Buchhaltung) | alle: Geschäftsführung, Leitungen im Büro, alle Regionen und Studios |
| Studio- und Regionalleitung („zugeordnet“) | Geschäftsführung und Büro, die eigenen Studios mit ihrer Leitung und die zuständige Regionalleitung |
| Mitarbeiter („eigene“) | nur die eigene Studioleitung und Regionalleitung (wer im Büro arbeitet: Geschäftsführung und Leitungen im Büro) |

- Telefon und E-Mail nur mit der Datenstufe **Kontakt**. Mitarbeiter sehen daher in der Voreinstellung nur Namen.
- Der Name ist nur dann ein Link zur Akte, wenn man diese Akte auch öffnen darf.
- Damit ein Mitarbeiter seine Vorgesetzten sieht, muss sein Zugang mit seiner Person verknüpft sein
  (`profil.mitarbeiter_id`, siehe „Einen neuen Benutzer freischalten“).

**Welche Funktion wo erscheint:** In den Einstellungen bei den Funktionen gibt es die Spalte **„Im Organigramm“**:
Geschäftsführung, Leitung im Büro, Regionalleitung, Studioleitung oder „Nicht zeigen“. Migration 047 hat sie aus dem
Namen vorbelegt (z. B. „Studioleitung“ → Studioleitung, „Personalleitung“ im Büro → Leitung im Büro). Bitte einmal
prüfen, besonders für den Chef (Funktion z. B. „Geschäftsführer“).

**Welche Studios eine Regionalleitung betreut:** Hat sie einen eigenen Zugang mit zugeordneten Studios
(`zustaendigkeit`), gelten diese. Sonst alle Studios der GmbH ihres Arbeitsorts.

**Was man sieht (Büro und Leitungen):**
- Oben „Was sich gerade ändert“: wer in den nächsten 60 Tagen geht, wer in den nächsten 60 Tagen beginnt,
  wer seit höchstens 30 Tagen neu ist.
- Darunter die Geschäftsführung mit den Leitungen im Büro, dann je GmbH die Regionalleitung und die Studios.
- Ein Studio ohne Leitung ist orange gestrichelt. Ein Suchfeld filtert nach Name, Studio, Abteilung oder GmbH.
- Nicht angetreten, Storno ausständig, abgemeldet oder schon ausgetreten zählt nicht.

**Ohne Migration 047** (z. B. eine ältere Datenbank) rechnet die App wie in der ersten Fassung aus der
Mitarbeiterliste, Mitarbeiter sehen dann nichts.

Technisch: Migration 047, DB-Test 25, `app/organigramm.js`, Tests `tests/unit/organigramm.test.mjs` und
`tests/ui/organigramm.test.js`.

## 11d. Öffentliche Startseite und Demo-Zugang (seit 20.12.2026)

**Was Besucher sehen:** Die Adresse der App (`/`) zeigt jetzt eine Vorstellungsseite (`app/index.html`,
`willkommen.css`, `willkommen.js`). Oben stehen „Anmelden“ (führt zu `app.html`, der bisherigen Anmeldung)
und „7 Tage kostenlos testen“ (am Handy „Kostenlos testen“); alle Knöpfe zur Demo heißen so, der Knopf im
Dialog heißt „Demo-Firma anlegen“. Das Demo-Fenster schließt nur mit X, „Abbrechen“ oder Esc, nie durch einen Klick
daneben; die Eingaben bleiben stehen. Während die Demo angelegt wird, ist es gesperrt und lässt sich nicht schließen. Alte Links wie `/#akte/…` leiten automatisch ins Programm weiter.
Die Bilder liegen in `app/bilder/` und entstehen aus erfundenen Daten:
`NODE_PATH=$(npm root -g) node tests/ui/demo_vorstellung.js app app/bilder`. Das Skript macht aus jedem
JPG zusätzlich ein kleineres WebP (braucht `python3` mit Pillow); die Startseite nimmt WebP und fällt sonst auf JPG
zurück. Die neutralen Namen auf den Bildern („Muster Gruppe“, „Filialleitung“) setzt nur dieses Skript (Liste `NEUTRAL`),
die Testdaten bleiben unverändert. Auch die drei Ausschnitte unter „Funktionen“ (`dienstzettel`, `unterschrift`, `fristen`) macht dieses Skript. Fehlt ein Feld im Demo-Dialog, steht die Meldung direkt unter diesem Feld (roter Rahmen).

**3D-Bühne (seit 25.12.2026):** Oben auf der Startseite steht das Programm auf vier drehbaren Geräten: Kennzahlen am
Laptop, Personalakte am iPad, Unterschrift am Handy, Team am Bildschirm. Die Bühne ist in hell und dunkel immer dunkel.
Besucher wechseln unten mit den Karten, den Pfeilen oder der Tastatur und drehen das Gerät mit Maus oder Finger.
„In 3D ansehen“ stellt es groß in die Mitte: nach links und rechts drehen, Bildschirm hell oder dunkel, schließen (auch mit Esc).

- Der Aufbau der Geräte steht in `index.html` (`.v-ansicht`), Maße und Aussehen in `buehne.css`. Jedes Teil ist eine
  `.v-platte` mit `--w`, `--h`, `--d`, `--r` (Breite, Höhe, Dicke, Rundung in Einheiten). Die Kanten ringsum baut
  `buehne.js` aus diesen Zahlen. Größer oder kleiner wird eine Ansicht mit `--faktor`, die Ruhelage steht in `--gier` und `--nick`.
- `opacity`, `overflow`, `filter` und `clip-path` nie auf `.v-flug`, `.v-dreh`, `.v-geraet` oder `.v-platte` setzen, sonst wird das Gerät flach.
- Nur das erste Bild lädt sofort. Die anderen lädt das Skript kurz vor dem Wechsel und wartet höchstens 1,2 Sekunden.
- Beim Scrollen kommen Abschnitte weich herein. Versteckt wird nur, was `buehne.js` selbst vorbereitet hat; ohne
  JavaScript, beim Drucken und im ruhigen Modus des Geräts (`prefers-reduced-motion`) ist alles sofort da.
- Keine neuen `#…`-Links für Ansichten anlegen: `willkommen.js` leitet unbekannte Anker ins Programm weiter.
- Solange die 3D-Ansicht offen ist, scrollt die Seite nicht. Ein Klick auf Logo oder Abschnitte in der Leiste oben schließt sie.
  In der normalen Ansicht dreht sich ein verdrehtes Gerät nach kurzer Zeit von selbst zurück.
- Test: `tests/ui/buehne.test.js`.

**Zugangscode (seit 25.12.2026):** Eine Demo entsteht nur mit einem Code, den Mansur persönlich verschickt. Er steht im
Geheimnis `DEMO_ZUGANGSCODE` der Edge Function `demo` (Supabase → **Edge Functions** → **Secrets**), nie im Code auf GitHub.
Mehrere Codes mit Komma trennen, jeder mindestens 8 Buchstaben (a bis z) oder Ziffern. Groß und klein, Leerzeichen und
Bindestriche sind egal. Eine Änderung gilt sofort, laufende Demos bleiben. Fehlt das Geheimnis, kann niemand eine Demo anlegen.
Nimm nur zufällige Codes (Claude erzeugt gern einen), keine Wörter wie „STAFF2026“: Falsche Versuche werden nicht gezählt.
Einspielen: zuerst das Geheimnis setzen, dann `demo` mit dem neuen Commit hochladen. Bis dahin bleibt die Demo offen.

- Am einfachsten einen Link schicken: `https://<Adresse der App>/#demo=CODE`. Das Fenster öffnet sich, der Code ist ausgefüllt.
- Der Code gilt für alle, die ihn haben, und beliebig oft (Höchstzahlen siehe unten). Taucht er wo auf, wo er nicht soll: im Geheimnis ändern.
- Der Code gilt unabhängig vom Mail-Versand. Soll die Demo später wieder für alle offen sein, muss Claude das Feld und die Prüfung ausbauen.

**Schalter für den Mail-Versand:** Das Geheimnis `MAIL_VERSAND` der Edge Function `demo` (`an` = ein, alles andere
oder fehlend = aus). Die App fragt mit `{"aktion":"status"}` nach. Einrichten und testen:
`docs/mail-versand-einrichten.md`.

| | Aus | An |
|---|---|---|
| Demo anlegen | Firma entsteht sofort, der Besucher ist gleich angemeldet | Zuerst „Schau in dein Postfach“; die Firma entsteht erst nach der Bestätigung |
| „Passwort vergessen?“ | ehrlicher Hinweis, dass es noch nicht geht | Link per Mail |

**E-Mail bestätigen (Schalter an):** `demo` legt den Zugang unbestätigt an und lässt Supabase die Mail schicken.
Der Link führt zu `app.html#bestaetigen=…`. Erst der Knopf „E-Mail bestätigen“ löst ihn ein, denn manche
Mail-Programme öffnen Links zur Prüfung von selbst. Danach ruft die App `demo` mit `{"aktion":"starten"}` und dem eigenen Token
auf; die Funktion prüft bei Supabase, wem es gehört, ob die Adresse bestätigt und der Zugang vom Server als Demo markiert
ist (`app_metadata.demo`), und legt die Firma an. Die 7 Tage zählen ab hier. Bricht das ab, klappt es bei der nächsten
Anmeldung. Jeder Zugang bekommt nur eine Demo (`app_metadata.demo_gestartet`). Gibt es die Adresse schon bestätigt, ist die
Antwort dieselbe, aber es geht keine Mail hinaus. Gibt es sie nur unbestätigt, löscht `demo_unbestaetigt_loeschen`
(Migration 052) den alten Zugang und es geht von vorne los. Nie bestätigte Zugänge verschwinden nach einem Tag.

**Passwort zurücksetzen (alle Zugänge):** Link `app.html#passwort=…`, Ansicht „Neues Passwort“. Der Link wird erst beim
Speichern eingelöst, danach ist man auf allen Geräten abgemeldet. Der Schlüssel aus dem Link verschwindet sofort aus der
Adresszeile und wird nirgends gespeichert. Links gelten 1 Stunde und einmal.

**Passwort-Regeln** (nur für neue Passwörter): mindestens 10 Zeichen, höchstens 72 Bytes, Buchstaben (a bis z) und Ziffern,
kein häufiges Passwort (auch nicht mit angehängten Ziffern), nicht der eigene Name oder die eigene E-Mail. Sie stehen zweimal
im Code: `app/passwort.js` und `supabase/functions/demo/ablauf.js`. Ein Test vergleicht beide. Umlaute im Passwort werden vor
dem Prüfen, Speichern und Anmelden vereinheitlicht (NFC), damit sie auf jedem Gerät gleich sind.

**E-Mail-Prüfung:** `demo` fragt den DNS-Dienst Quad9 (Schweiz, `dns10.quad9.net`, ohne Sperrliste), ob die Domain Mails
empfangen kann. Übermittelt wird nur der Teil nach dem @. Abgelehnt wird nur, wenn es sicher nicht geht; antwortet der Dienst
nicht innerhalb von 3 Sekunden, geht es weiter. Umlaut-Domains wandeln Browser (`emailNormal`) und Funktion (`emailAscii`) gleich um:
`müller.at` steht in Supabase als `xn--mller-kva.at`.

**Wie die Demo funktioniert:**

1. Der Besucher gibt Zugangscode, Vorname, E-Mail, Passwort und freiwillig einen Firmennamen ein.
2. Die Edge Function `demo` legt den Zugang an und (bei eingeschaltetem Mail-Versand erst nach der Bestätigung) ruft `demo_firma_anlegen` auf (Migration 048).
   Die Datenbank kopiert die Vorlage „Muster Gruppe“ aus `seed_demo.sql` (Filialen, GmbHs, Funktionen,
   Vorlagen, Texte, Begriffe wie „Filiale“ und „Filialleitung“) und legt 30 erfundene Mitarbeiter an.
   Der Besucher ist dort Admin. Bleibt das Feld für den Firmennamen leer, heißt die Demo „Muster Gruppe“.
   Die Demo-Firma ist bewusst branchenneutral (Entscheidung 22.12.2026). Die Funktionen werden über ihre
   festen IDs in der Vorlage gefunden, nicht über den Namen; Namen und Texte der Vorlage dürfen sich also ändern.
3. Wer schon arbeitet (Eintritt heute oder früher, auch Ausgetretene), bekommt eine fertige Akte
   (Migration 050): Die Edge Function fragt `demo_akten_plan` nach den nötigen Dateien, legt kleine,
   einseitige PDFs (Titel mit „DEMO“, unten auf der Seite „DEMO, erfunden …“) und zwei erfundene
   Unterschriftsbilder je Person im Speicher ab und ruft
   dann `demo_akten_eintragen` auf. Dienstzettel (und Dienstvertrag, wenn die Firma ihn in der Mappe hat)
   sind von beiden Seiten unterschrieben, übermittelt und ausgehändigt, alle Onboarding-Unterlagen erledigt
   (freiwillige teils abgelehnt), datiert drei bzw. zwei Tage vor dem Eintritt. Freiwillig ist in der Vorlage
   nur die „Bildaufnahme“ (Einwilligung); sie ist bei etwa jeder dritten Person abgelehnt. Das zeigt die Akte
   als „abgelehnt“, ohne Klärung und ohne offenen Punkt. Die Unterlage zur Arbeitszeit heißt
   „Kenntnisnahme Arbeitszeitaufzeichnung“: Der Mitarbeiter bestätigt, dass er informiert wurde (keine
   Einwilligung). Migration 050 stellt beides auch in der schon eingespielten Vorlage um. So verlangt die Mappe bei
   niemandem einen Grund für eine dringende Anmeldung. Offen bleiben nur die drei, die in den nächsten Tagen
   beginnen: Daran probieren Besucher die Unterschriftsmappe aus. Fehlt eine Datei, bleibt diese Person
   offen wie vorher; die Demo funktioniert trotzdem.
4. Danach meldet sich der Browser ganz normal an. In der Seitenleiste steht „Demo bis … · noch n Tage“.
   Auf der Startseite steht ein ruhiger Kasten „Zum Ausprobieren: …“ mit dem Knopf „Mappe von … öffnen“
   (`demoTipp` in `app/startseite.js`). Verlinkt wird der nächste neue Mitarbeiter, dessen Beginn die
   Anmeldefrist einhält (frühester Dienstantritt nach den Firmen-Einstellungen, sonst würde die Mappe einen
   Grund für eine dringende Anmeldung verlangen) und dessen Dienstzettel laut offenen Punkten noch fehlt.
   Gibt es niemanden, fehlt der Kasten. Nur in Demos und nur für die Zentrale.
5. Nach 7 Tagen liefert `app.organisation_id()` für diese Firma nichts mehr, und die Schnittstelle lehnt
   jede Anfrage dieses Zugangs ab (`public.demo_sperre`, läuft vor jeder Anfrage, eingestellt über
   `pgrst.db_pre_request`). Nur die Frage nach dem Ende bleibt erlaubt: Die Anmeldung sagt „Deine Demo
   ist am … abgelaufen“.
6. Jede Stunde (Zeitplan `demo-aufraeumen` in der Datenbank, pg_cron) ruft die Datenbank die
   Funktion `demo` mit `{"aktion":"aufraeumen"}` auf. Sie löscht abgelaufene Demos ganz: erst die Dateien,
   dann in einem Schritt Daten, Firma und Zugang (`demo_loeschen`).
   Eine Firma, die sich nicht löschen lässt, kommt beim nächsten Lauf zuletzt dran. Gelöscht werden nur
   Zugänge mit dem Merkmal `app_metadata.demo` (setzt nur die Edge Function).
   Das Aufräumen von außen geht nur mit dem geheimen Wert (siehe „Einspielen“).
   Stündlich löscht `demo-reste-loeschen` Demo-Zugänge ohne Firma (älter als 1 Tag) und alte Prüfwerte.
7. Das Ende der Demo (`demo_bis`) kann im Programm niemand ändern, auch der Demo-Admin nicht. So wird
   aus einer Demo nie ein kostenloser Dauerzugang.

**Schutz vor Missbrauch:**
- Der Browser muss vor dem Anlegen eine kleine Rechenaufgabe lösen (1 bis 2 Sekunden, gilt 10 Minuten).
  Für Programme, die tausende Demos anlegen wollen, wird das teuer.
- Höchstens 50 Demos pro Tag insgesamt und 3 pro Anschluss. Geprüft wird VOR dem Anlegen des Zugangs
  (`demo_platz_reservieren`). Die Adresse wird nicht gespeichert, nur ein Prüfwert (HMAC mit geheimem
  Schlüssel und Tagesdatum) in `app.demo_anfrage`. Diese Einträge werden nach 2 Tagen gelöscht.
- Ein für Menschen unsichtbares Lockfeld im Formular.
- Speicher: Eine Demo-Firma darf ungefähr 50 Dateien mit zusammen 100 MB ablegen (Migration 051,
  `app.demo_speicher_frei`, geprüft in der Zugriffsregel fürs Hochladen). Ist er voll, sagt die App „In der Demo
  ist der Speicher voll“. Echte Firmen haben diese Grenze nicht. Die Edge Function `mappe` legt ihre PDFs mit
  dem Dienst-Schlüssel ab; sie fragt darum vorher selbst nach (`public.demo_speicher_frei_dienst`, nur für den
  Dienst) und bricht bei vollem Speicher mit derselben Meldung ab. Die Anmeldebestätigungen legt `demo` nur
  einmal beim Anlegen in die leere Firma; sie zählen mit. „Ungefähr“, weil gleichzeitige Uploads die Grenze um
  wenige Dateien überschreiten können. **Nach Migration 051 muss die Edge Function `mappe` neu eingespielt
  werden**, sonst gilt die Grenze für die PDFs der Mappe noch nicht.
- Echte Firmen (ohne `demo_bis`) kann `demo_loeschen` nie löschen.

**Wichtig, die Vorlage:** Die Firma „Muster Gruppe“ (`seed_demo.sql`, feste Kennung
`de000000-0000-0000-0000-000000000001`) wird an **jeden** Demo-Besucher kopiert: Studios, GmbHs, Funktionen,
Vorlagen, Textbausteine, Dienstvertrag. Dort dürfen darum **nie echte Daten** stehen (keine echten Firmennamen,
Adressen, Personen, Verträge). Was dort geändert wird, sehen alle neuen Demo-Besucher.

**Impressum und Datenschutz:** `impressum.html` und `datenschutz.html` stammen von der Rolle Recht &
Datenschutz. Vor dem Start müssen alle Platzhalter in [eckigen Klammern] ausgefüllt werden (Anschrift,
E-Mail, Telefon, Gewerbe, Behörde, WKO, Datum, Log-Dauer bei Netlify). Ändert sich etwas an der Demo
(Dauer, Daten, Dienste), muss die Datenschutzerklärung mit. Verlinkt sind beide unten auf der Startseite,
auf der Anmeldung und im Demo-Formular.

**Einspielen:** Migration `048_demo_zugang` einspielen (legt auch die beiden Zeitpläne und die Sperre an
der Schnittstelle an), dann die Edge Function `demo` mit **verify_jwt = aus** hochladen (Besucher haben
noch keinen Zugang). Migration `049_demo_aufraeumen_schluessel` vor der Edge Function einspielen: Sie erzeugt den geheimen
Wert für das Aufräumen zufällig im Vault (`demo_aufraeumen`), und die Edge Function lässt ihn von der
Datenbank prüfen. Niemand muss den Wert sehen oder abtippen. Ein altes Geheimnis
`DEMO_AUFRAEUMEN_SCHLUESSEL` bei der Edge Function wird nicht mehr gebraucht. Freiwillig: einen Zufallswert als Geheimnis
`DEMO_HMAC_SCHLUESSEL` bei der Edge Function hinterlegen (sonst wird der Dienst-Schlüssel genommen). Die Vorlage
„Muster Gruppe“ (früher „Demo Fitness Gruppe“, feste ID `de000000-0000-0000-0000-000000000001`) muss in der
Datenbank stehen (`seed_demo.sql`). Migration 050 benennt eine schon eingespielte Fitness-Vorlage branchenneutral
um (nur Felder, die noch den alten Demo-Text haben). Migration `050_demo_fertige_akten`
zuerst einspielen, dann die Edge Function neu hochladen (eine ältere Edge Function läuft mit 050 weiter wie
bisher; eine neue ohne 050 auch, nur ohne fertige Akten). Migration `051_demo_speicher_grenze`
(Speicher-Obergrenze) nach 050 einspielen und danach die Edge Function `mappe` neu hochladen (sie fragt die
Grenze vor dem Ablegen der PDFs ab). `supabase/config.toml` hält fest, dass `demo` ohne Anmeldung laufen
muss (für das Supabase-Werkzeug auf der Kommandozeile; beim Hochladen im Chat `verify_jwt` genauso setzen).
Migration `052_demo_bestaetigung` einspielen (ohne sie kann `demo` nach der Bestätigung keine Firma anlegen: `demo_hat_firma`), dann die Edge Function `demo` neu hochladen, dann die App veröffentlichen;
`MAIL_VERSAND` bleibt dabei aus, bis `docs/mail-versand-einrichten.md` abgearbeitet ist.
Datenbank-Tests: `supabase/tests/26_demo_zugang.sql`, `27_demo_fertige_akten.sql`, `28_demo_grenzen.sql`
(Speicher, 3 Demos pro Anschluss, 50 pro Tag) und `29_demo_bestaetigung.sql`.

Stand 25.12.2026: Migration 052 ist eingespielt. Hochgeladen ist für `demo` nur eine kleine `index.ts`, die den Code
fest von einem bestimmten Commit auf GitHub lädt (wie bei `mappe` und `analyse`). Nach einer Änderung an
`supabase/functions/demo/` muss sie mit dem neuen Commit noch einmal hochgeladen werden.

## 11b. Der Dienstvertrag (seit 19.12.2026)

Zusätzlich zum Dienstzettel kann die Unterschriftsmappe einen **Dienstvertrag** enthalten. Die Reihenfolge ist
immer: Dienstzettel → Dienstvertrag → Onboarding-Unterlagen. Rechtlich ist das nur eine Orientierung; den
Vertragstext sollte eine Fachperson (Arbeitsrecht) freigeben.

**Einschalten:** Einstellungen → „Dienstvertrag“ → „Dienstvertrag in der Unterschriftsmappe verwenden“ (nur Admin).
Ab dem Einschalt-Tag gilt er für neue Dienstverhältnisse mit Dienstantritt ab diesem Tag (`organisation.vertrag_ab`).
Bestehende Mappen ändern sich nicht.

**Vorlagen:** Der Text besteht aus Abschnitten (Titel, Text, „Erscheint“). „Erscheint“ kann `immer`, „nur wenn
befristet“, „nur wenn unbefristet“, „nur bei Teilzeit“, „nur wenn geringfügig“ oder „nur mit Zulage“ sein.
- Eine Vorlage gilt für alle, für eine Funktion, für eine GmbH oder für Funktion und GmbH. Es gilt die genaueste
  eingeschaltete Vorlage. Pro Bereich darf nur eine eingeschaltet sein.
- Platzhalter in doppelten geschweiften Klammern, z. B. `{{vorname}}`, `{{brutto}}`, `{{taetigkeit}}`. Die Knöpfe
  unter den Abschnitten fügen sie an der Schreibstelle ein. Ein Tippfehler wird beim Speichern abgelehnt, mit
  Vorschlag („`{{gehalt}}` gibt es nicht. Meintest du `{{brutto}}`?“). Die Vorschau zeigt den Text mit einer
  erfundenen Beispielperson.
- Jede Änderung ist eine **neue Fassung**; die alte bleibt (`ersetzt_durch`). Jedes unterschriebene Dokument merkt
  sich seine Fassung (`dokument.vertragsvorlage_id`). Nichts wird gelöscht.
- Die **Tätigkeit** je Funktion steht in der Funktionen-Tabelle (Spalte „Tätigkeit“). Sie erscheint auch im
  Dienstzettel („Servicekraft – Beratung und Betreuung der Kunden“).

**In der Mappe:** Den Vertrag kann man nicht ablehnen. Bei langen Verträgen gibt es oben eine Inhaltsübersicht.
Fehlt eine Angabe, die ein Platzhalter braucht (z. B. Adresse oder Tätigkeit), ist „Unterschreiben“ gesperrt und
die Mappe sagt, was fehlt. Am Ende fragt die Mappe: „Wie möchtest du deine Unterlagen erhalten?“ (ausgedruckt oder
per E-Mail). Das Büro sieht die Wahl beim Vermerk „Ausgehändigt …“ in der Akte schon vorausgewählt.

**Arbeitgeber:** Unter „Zu unterschreiben“ steht der Vertrag direkt nach dem Dienstzettel derselben Person, mit
eigenem Merkmal. Jedes Dokument wird einzeln unterschrieben.

**Unterschiede zum Dienstzettel:** Der Vertrag geht **nicht** an den Lohnverrechner (kein Knopf „übermittelt“).
„Neu unterschreiben lassen“ beim Dienstzettel fordert den Vertrag mit an. Eine Papier-Notlösung für den Vertrag gibt
es noch nicht.

**Offene Punkte:** „Dienstvertrag fehlt“ und (nur Büro) „Vertragsvorlage fehlt“, wenn für eine Funktion keine
Vorlage greift.

Technisch: Migrationen 043–046, DB-Tests 22–24, `app/einstellungen_vertrag.js`, `app/vertrag.js`,
`app/mappe.js`, Edge Function `mappe` (Muster-PDF: `node supabase/functions/mappe/muster.mjs`), UI-Test
`tests/ui/vertrag.test.js`.

## 12. Tests ausführen

| Art | Wie | Bestanden, wenn |
|---|---|---|
| Einheitstests und Browser-Tests | im Terminal: `tests/lauf.sh` | am Ende „Alle Tests bestanden.“, keine Zeile mit „FEHL“ |
| Datenbank-Tests, lokal | im Terminal: `tests/datenbank.sh` (braucht Postgres, dauert wenige Sekunden) | am Ende „Alle Datenbank-Tests bestanden“ |
| Datenbank-Tests, echt | Inhalt einer Datei aus `supabase/tests/` im Supabase **SQL Editor** ausführen | Ergebnis „alle Tests bestanden“ |
| Test der Datensicherung | im Terminal: `tests/sicherung/lauf.sh` (braucht Docker, `age`, `jq`; ohne Live-Datenbank) | am Ende „Alle Tests bestanden.“ |

`tests/lauf.sh` lässt alle Tests durchlaufen, auch wenn einer scheitert, und listet am Ende die
gescheiterten auf (Rückgabewert dann ungleich 0). Die Browser-Tests starten einen kleinen Server auf
Port 8765; mit `UI_PORT=8790 tests/lauf.sh` nimmt er einen anderen Port, so können zwei Läufe
gleichzeitig laufen.

`tests/datenbank.sh` baut eine vorübergehende Datenbank auf dem eigenen Rechner auf und räumt sie wieder weg. Sie ist ein
**Nachbau** von Supabase und ersetzt die Prüfung im echten Supabase nicht.

Die Datenbank-Tests legen Testpersonen nur innerhalb einer Transaktion an und machen am Ende
alles rückgängig (`rollback`). Sie brauchen einmalig die Testhilfen aus `supabase/tests/_hilfen.sql`
(Schema `testhilfe`, nur für den Betreiber nutzbar).

---

### Beispielwerte zum Testen

Nie echte Daten zum Testen verwenden. Die Prüfung rechnet nur die Prüfziffer nach; sie fragt nicht bei
Bank oder Sozialversicherung nach. Diese erfundenen Werte bestehen die Prüfung:

| Feld | Beispielwerte |
|---|---|
| Versicherungsnummer | 1238 010190, 1231 150385, 4562 220791, 7892 010600 |
| IBAN Österreich | AT61 1904 3002 3457 3201 |
| IBAN Deutschland | DE89 3704 0044 0532 0130 00 |
| IBAN Litauen (z. B. Revolut) | LT12 1000 0111 0100 1000 |
| IBAN Irland | IE29 AIBK 9311 5212 3456 78 |

Ändert man an einer gültigen IBAN oder Versicherungsnummer eine einzige Ziffer, wird sie ungültig.
Genau dafür ist die Prüfziffer da: Sie fängt Tippfehler ab.

---

## 13. Begriffe

| Begriff | Bedeutung |
|---|---|
| Migration | Eine nummerierte Änderung an der Datenbank. Die Nummern zeigen die Reihenfolge. |
| Zugriffsregel (RLS) | Regel in der Datenbank, welche Zeilen eine Person sehen oder ändern darf |
| Rolle | Was jemand im Betrieb ist (z. B. Verwaltung). Bestimmt die Rechte. |
| Mandant / Organisation | Eine Kundenfirma. Jede sieht nur ihre eigenen Daten. |
| Deploy | Eine veröffentlichte Version der App auf Netlify |
| Commit | Eine gespeicherte Änderung im Code auf GitHub |
| Platzhalter | Stelle in einer Vorlage, z. B. `{{name}}`, die automatisch befüllt wird |
| Stand | Arbeitszeit, die ab einem Datum gilt („gültig ab“) |
| Storno | Ein Eintrag gilt nicht mehr, bleibt aber sichtbar |
| Nachweis | Unterschriebenes oder amtliches Dokument, das eine Änderung belegt |
| Fingerabdruck (SHA-256) | Prüfwert einer Datei; ändert sich die Datei, ändert sich der Wert |
| Signierter Link | Zeitlich begrenzte Adresse, über die man eine private Datei öffnen kann |
| Edge Function | Kleines Programm, das bei Supabase läuft (hier: erzeugt das PDF der Unterschriftsmappe) |
| Einfache elektronische Signatur | Unterschrift auf dem Bildschirm; rechtlich schwächer als eine qualifizierte Signatur |
| Fassung | Fingerabdruck des Inhalts, der unterschrieben wurde |
| Dringende Anmeldung | Dienstantritt vor dem frühesten Termin, mit Grund und Verantwortung der Leitung |
