# Schnelle Suche und Excel-Export: Umsetzungsplan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Mitarbeiter von jeder Seite aus finden, die gefilterte Liste als CSV für Excel herunterladen (protokolliert), und auf der Startseite die ersten offenen Punkte direkt zeigen.

**Architecture:** Reine Logik in zwei neuen ES-Modulen (`app/suche.js`, `app/export.js`), mit Node getestet. Die Oberfläche hängt sich in `index.html`/`app.js`/`startseite.js` ein. Die Datenbank bekommt nur ein neues Recht `darf_liste_export` und die Funktion `liste_export_vermerken`, sonst nichts.

**Tech Stack:** HTML/CSS/JavaScript ohne Framework (ES-Module), Supabase (Postgres, RLS), Node `node:test`, Playwright mit `tests/ui/mock.js`.

**Spec:** `docs/superpowers/specs/2026-12-19-suche-export-design.md`

## Global Constraints

- Nächste Nummern: Migration **041** (Dateiname `supabase/migrations/20261219xxxxxx_041_liste_export.sql`), DB-Test **21**.
- Schreiben nur über Funktionen: `security definer`, `set search_path = ''`, Recht **in** der Funktion prüfen, kein `revoke`, kein `delete`.
- Texte auf Deutsch, Österreich (Jänner, TT.MM.JJJJ, Beträge mit Komma).
- Versicherungsnummer und IBAN kommen nie in den Export.
- Knöpfe, Felder und Trefferzeilen mindestens 48 px hoch; Kontrast mindestens 4,5:1 (der Design-Test prüft das).
- Commits enden mit den Zeilen `Co-Authored-By` / `Claude-Session` der Sitzung. Push mit `git -c push.negotiate=true push`.
- Ohne grünen Gesamttestlauf (`bash tests/lauf.sh` und alle DB-Tests) wird nichts zusammengeführt.

## Review Focus

1. Suche mit Umlauten und Akzenten („muller“ findet „Müller“, „renee“ findet „Renée“), Leerzeichen am Rand, mehrere Wörter in beliebiger Reihenfolge. Test in Task 1.
2. Tastenkürzel `/` und `Strg+K` dürfen nicht auslösen, während man in einem anderen Feld tippt (z. B. Dienstzettel-Formular). Test in Task 2.
3. CSV-Zellen mit `;`, `"`, Zeilenumbruch oder führendem `=`/`+`/`-`/`@` (Formel-Einschleusung). Test in Task 3.
4. Export ohne Recht oder bei Fehler des Vermerks: Es darf keine Datei entstehen. Test in Task 4.
5. Startseite mit 0 offenen Punkten und mit mehr als 5: ruhiger Satz bzw. „Alle 12 offenen Punkte“. Test in Task 5.

---

### Task 1: Suchlogik

**Files:**
- Create: `app/suche.js`
- Test: `tests/unit/suche.test.mjs`

**Interfaces:**
- Consumes: Zeilen aus `stand.liste` (Form wie in `listeLaden()` in `app/app.js`: `{ id, person: { vorname, nachname }, funktion_id, heimstandort_id, status, austritt, angemeldet }`) und `imDienst(status, austritt, heute)` aus `app/kennzahlen.js` bzw. wie `app.js` es importiert.
- Produces:
  - `normalisieren(text: string) -> string`: klein, ohne Akzente (`NFD` + Entfernen von `\p{M}`), `ß` → `ss`, Ränder ohne Leerzeichen.
  - `sucheTreffer(liste: Zeile[], eingabe: string, heute: string, max = 8) -> Zeile[]`: jedes Wort der Eingabe muss in „vorname nachname“ vorkommen; Aktive vor Ausgetretenen, darin nach Nachname, Vorname (`localeCompare(…, "de")`); leere Eingabe → `[]`.

- [ ] **Step 1: Failing tests schreiben** – `normalisieren("  Müller ") === "muller"`, `normalisieren("Renée") === "renee"`, `normalisieren("Straße") === "strasse"`; `sucheTreffer` findet „Berger Anna“ mit „anna ber“ und „BER“, findet „Müller“ mit „muller“, liefert `[]` bei `""` und `"   "`, begrenzt auf `max`, sortiert eine ausgetretene „Aigner“ hinter eine aktive „Zach“.
- [ ] **Step 2: Laufen lassen, muss fehlschlagen** – `NODE_PATH=$(npm root -g) node --test tests/unit/suche.test.mjs` → FAIL (Modul fehlt).
- [ ] **Step 3: `app/suche.js` mit den beiden Funktionen schreiben.**
- [ ] **Step 4: Test grün** – gleicher Befehl → PASS.
- [ ] **Step 5: Commit** – `Suche: Logik mit Umlauten und Sortierung`.

### Task 2: Suchfeld in der Seitenleiste

**Files:**
- Modify: `app/index.html` (Suchfeld oben in `.kopf-menue`, vor `<nav class="navigation">`), `app/style.css`, `app/app.js`
- Modify: `app/suche.js` (DOM-Teil)
- Test: `tests/ui/suche_export.test.js` (neu, Aufbau wie `tests/ui/rollen.test.js`)

**Interfaces:**
- Consumes: `sucheTreffer`, `normalisieren` (Task 1); `listeLaden()` aus `app/app.js`.
- Produces: `sucheEinrichten({ liste: () => Zeile[], laden: () => Promise<void>, beschreiben: (z) => string, oeffnen: (id) => void })` in `app/suche.js`. `app.js` ruft sie einmal nach der Anmeldung auf; `beschreiben` liefert „Funktion · Arbeitsort · Status“, `oeffnen` setzt `location.hash = "#akte/<id>"`.
- Markup: `<input type="search" id="schnellsuche" role="combobox" aria-expanded aria-controls="schnellsuche-treffer" aria-label="Mitarbeiter suchen">` und `<ul id="schnellsuche-treffer" role="listbox">` mit `<li role="option" id="treffer-<n>">`; aktive Zeile über `aria-activedescendant`.

- [ ] **Step 1: Failing UI-Test** – als `hr@demo.invalid`: `Strg+K` fokussiert `#schnellsuche`; Eingabe „ber“ zeigt `li[role=option]` mit „Berger Anna“; `ArrowDown` + `Enter` → `location.hash === "#akte/<id>"`; „xyz“ zeigt „Niemand gefunden“; `Escape` leert die Liste. Im Dienstzettel-Formular `/` in das Feld Vorname tippen → Fokus bleibt dort und der Wert enthält „/“. Als Standortleitung erscheint eine Person außerhalb ihrer Reichweite nicht (Mock-`mitarbeiter_verzeichnis` liefert sie nicht). Am Handy (390 px) steht das Feld im aufgeklappten Menü. Keine JS-Fehler.
- [ ] **Step 2: Laufen lassen** – `NODE_PATH=$(npm root -g) node tests/ui/suche_export.test.js app /tmp/ui` → FAIL.
- [ ] **Step 3: Markup, Stil und `sucheEinrichten` bauen.** Ist `stand.liste` leer, beim ersten Fokus `laden()` aufrufen. Tastenkürzel nur, wenn `document.activeElement` kein `input`, `textarea`, `select` oder `[contenteditable]` ist; `Strg+K`/`Cmd+K` mit `preventDefault`.
- [ ] **Step 4: Test grün, dazu `node tests/ui/design.test.js app /tmp/ui`** (Kontrast, 48 px) → PASS.
- [ ] **Step 5: Commit** – `Schnelle Suche in der Seitenleiste (Strg+K)`.

### Task 3: CSV-Erzeugung

**Files:**
- Create: `app/export.js`
- Test: `tests/unit/export.test.mjs`

**Interfaces:**
- Produces:
  - `csvZelle(wert: unknown) -> string`: `null`/`undefined` → `""`; Text mit führendem `=`, `+`, `-`, `@`, Tab oder CR bekommt `'` davor; Zellen mit `;`, `"`, `\n` oder `\r` in Anführungszeichen, `"` verdoppelt.
  - `csvAus(spalten: { titel: string, wert: (z) => unknown }[], zeilen: object[]) -> string`: `"\uFEFF"` + Kopfzeile + Zeilen, Trenner `;`, Zeilenende `\r\n`.
  - `exportDateiname(heute: string) -> string`: `mitarbeiter_<heute>.csv`.

- [ ] **Step 1: Failing tests** – `csvZelle("=HYPERLINK()") === "'=HYPERLINK()"`, `csvZelle("-5")` → `"'-5"`, `csvZelle('a;b"c')` → `"\"a;b\"\"c\""`, `csvZelle(null) === ""`; `csvAus` beginnt mit `\uFEFF`, Kopfzeile `Name;Arbeitsort`, Umlaute bleiben („Müller“); `exportDateiname("2026-12-19") === "mitarbeiter_2026-12-19.csv"`.
- [ ] **Step 2: Laufen lassen** → FAIL.
- [ ] **Step 3: `app/export.js` schreiben.**
- [ ] **Step 4: Test grün** → PASS.
- [ ] **Step 5: Commit** – `Export: CSV für Excel mit Formelschutz`.

### Task 4: Recht, Protokoll und Export-Knopf

**Files:**
- Create: `supabase/migrations/20261219xxxxxx_041_liste_export.sql`, `supabase/tests/21_liste_export.sql`
- Modify: `app/index.html` (Knopf `#liste-export` „Als Excel herunterladen“ über `#liste`; Spalte „Liste exportieren“ in der Rechtetabelle), `app/app.js`, `app/einstellungen.js`, `tests/ui/suche_export.test.js`, `docs/handbuch.md`

**Interfaces:**
- Consumes: `csvAus`, `exportDateiname` (Task 3); die gefilterten und sortierten Zeilen, die `listeZeigen()` gerade zeichnet (dafür `listeZeigen` die Zeilen in `stand.angezeigt` ablegen lassen); `datumAT` aus `app/pruefungen.js`.
- Produces:
  - Spalte `public.rollen_recht.darf_liste_export boolean not null default false`; gesetzt `true` für `gruppe = 'zentrale'` (mit `where`); `app.standard_rechte` mit der neuen Spalte neu anlegen (letzte Fassung aus Migration 036 als Grundlage, die Werte der Rollen-Namen dort übernehmen).
  - `public.liste_export_vermerken(p_anzahl int, p_filter jsonb) returns bigint`: ohne Recht Fehler „Mit deinem Zugang kannst du die Liste nicht exportieren.“; `p_anzahl` null oder < 0 → „Ungültige Anzahl.“; schreibt `audit_log` mit `tabelle = 'mitarbeiterliste'`, `aktion = 'export'`, `neu = jsonb_build_object('anzahl', p_anzahl, 'filter', p_filter)`; gibt die Protokoll-Id zurück. `grant execute … to authenticated`.
  - Exportierte Spalten: Name, Funktion, Arbeitsort, Status, Dienstantritt, Befristet bis, Austritt, dazu Telefon/E-Mail nur mit `sieht_kontakt`, Wochenstunden/Beschäftigungsart nur mit `sieht_personendaten`. Keine SV-Nummer, keine IBAN.

- [ ] **Step 1: Failing DB-Test `21_liste_export.sql`** (Aufbau wie `15_analyse_export.sql`): Admin, GF und HR bekommen eine Protokollnummer, Eintrag mit `anzahl` steht im `audit_log`; Standortleitung und Buchhaltung → Fehler „nicht exportieren“, kein Eintrag; `p_anzahl = -1` → „Ungültige Anzahl“; neue Organisation (über `app.standard_rechte`) hat `darf_liste_export` nur bei der Gruppe zentrale; Eintrag im `audit_log` lässt sich nicht löschen.
- [ ] **Step 2: Migration mit `apply_migration` einspielen, Test mit `execute_sql`** → zuerst FAIL ohne Migration, danach PASS.
- [ ] **Step 3: Failing UI-Test** – HR sieht `#liste-export`, Standortleitung nicht; Klick ruft RPC `liste_export_vermerken` mit `p_anzahl` = angezeigte Zeilen und löst einen Download `mitarbeiter_<heute>.csv` aus, dessen Inhalt die gefilterten Namen enthält und kein „AT61“/IBAN-Muster; antwortet der Mock mit Fehler 400, gibt es keinen Download und eine Fehlermeldung; die Rechtetabelle zeigt die Spalte „Liste exportieren“.
- [ ] **Step 4: Knopf, Download (Blob + `a[download]`) und Spalte in der Rechtetabelle bauen**; erst nach erfolgreichem Vermerk die Datei erzeugen.
- [ ] **Step 5: UI-Test grün** → PASS.
- [ ] **Step 6: Handbuch** – kurzer Abschnitt „Suche und Export“ (Kürzel, wer exportieren darf, was nie im Export steht, wo der Vermerk im Protokoll steht).
- [ ] **Step 7: Commit** – `Mitarbeiterliste als Excel exportieren (Recht, Protokoll, Migration 041, DB-Test 21)`.

### Task 5: Offene Punkte direkt auf der Startseite

**Files:**
- Modify: `app/startseite.js` (`teilAchtung`), `app/offene_punkte.js` (`ueberfaellig` exportieren), `app/startseite.css`
- Test: `tests/ui/startseite.test.js`

**Interfaces:**
- Consumes: `punktText(p)` und `ueberfaellig(p, heute)` aus `app/offene_punkte.js`; `geladen.offen`, `geladen.unterschreiben` (schon in `startseiteZeigen`).
- Produces: in `teilAchtung` statt der Kachel „Offene Punkte“ ein Kasten mit höchstens 5 Zeilen (`<a href="#akte/<dienstverhaeltnis_id>">Nachname Vorname</a>` + `punktText` + Datum), überfällige zuerst und mit der Klasse `ueberfaellig`, darunter `<a href="#offen">Alle N offenen Punkte</a>` (nur bei N > 5). Gleiches für „Zu unterschreiben“ mit Link `#unterschreiben`. Bei N = 0 kein Kasten.

- [ ] **Step 1: Failing UI-Test** – 7 offene Punkte (einer `abmeldung` mit Datum gestern): Startseite zeigt 5 Zeilen, die erste ist die überfällige, Link „Alle 7 offenen Punkte“ führt zu `#offen`; Klick auf einen Namen öffnet die Akte; bei 0 Punkten kein Kasten und keine JS-Fehler.
- [ ] **Step 2: Laufen lassen** → FAIL.
- [ ] **Step 3: `teilAchtung` umbauen, Stil in `startseite.css`.**
- [ ] **Step 4: `bash tests/lauf.sh`** → alles PASS.
- [ ] **Step 5: Commit** – `Startseite: erste offene Punkte direkt anzeigen`.

### Task 6: Abschluss

- [ ] **Step 1:** Bildschirmfotos Suche, Export-Knopf, Startseite (hell/dunkel, Handy, iPad, PC) nach `/mnt/project-files/vertrag/bilder/`.
- [ ] **Step 2:** Unabhängige Prüfung des ganzen Zweigs; wichtige Funde mit Test beheben.
- [ ] **Step 3:** Gesamttestlauf (`bash tests/lauf.sh` + alle `supabase/tests/*.sql`), `get_advisors` ohne neue Hinweise.
- [ ] **Step 4:** Pull Request öffnen; zusammenführen erst nach Freigabe durch Mansur.
