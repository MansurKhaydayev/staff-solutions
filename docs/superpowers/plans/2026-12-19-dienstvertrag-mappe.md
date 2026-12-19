# Dienstvertrag in der Unterschriftsmappe: Umsetzungsplan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Vertragsvorlagen mit Abschnitten, Bedingungen und Platzhaltern pflegen; den Dienstvertrag in der Mappe nach dem Dienstzettel unterschreiben lassen, vom Arbeitgeber gegenzeichnen und in der Akte ablegen; die Wahl „Unterlagen elektronisch erhalten“ festhalten.

**Architecture:** Der Vertrag nutzt dieselbe Technik wie der Dienstzettel. Die Datenbank baut den Inhalt (`app.dienstvertrag_inhalt`) im Format, das `pdf.js` schon kennt (`felder`, `abschnitte`, `unterschrift_zeilen`). `mappe_inhalt` bekommt einen Schritt `dienstvertrag`, `mappe_ablegen`/`arbeitgeber_*` und die Edge Function lernen den Dokumenttyp `dienstvertrag`. Vorlagen sind unveränderlich: Speichern legt eine neue Fassung an.

**Tech Stack:** Supabase (Postgres, RLS, Edge Function Deno + pdf-lib 1.17.1), HTML/CSS/JS ohne Framework, Node `node:test`, Playwright mit `tests/ui/mock.js`.

**Spec:** `docs/superpowers/specs/2026-12-19-dienstvertrag-mappe-design.md`

## Global Constraints

- Baut auf dem Plan `2026-12-19-suche-export.md` auf: Migrationen ab **042**, DB-Tests ab **22**.
- Jede Änderung als neue Migration; alte nie ändern. Funktionen `security definer`, `set search_path = ''`, Rechte in der Funktion; Trigger `app.nur_ueber_funktionen` und `loeschen_verboten` auf jede neue Tabelle.
- Nichts wird gelöscht oder überschrieben: Vorlagen bekommen Fassungen (`ersetzt_durch`), Dokumente bleiben.
- Die Rollen sind neutral (`standortleitung`, `bereichsleitung`, Gruppen `zentrale`/`leitung`/`sonstige`, Migrationen 036–040). Keine festen Rollennamen im neuen Code, sondern `app.ist_buero()`, Gruppe und Rechte.
- Nur Demo-Texte; die Demo-Vertragstexte orientieren sich an `vorlagen/demo/Dienstvertrag_Servicekraft.docx`.
- Edge Function: `index.ts`, `ablauf.js`, `pdf.js` mit `deploy_edge_function` (`verify_jwt: true`) hochladen; `schrift.js` holt `index.ts` selbst.
- Commits mit `Co-Authored-By`/`Claude-Session`; ohne Gesamttestlauf kein Zusammenführen.

## Review Focus

1. Platzhalter in einem durch Bedingung **ausgeblendeten** Abschnitt (z. B. `{{befristet_bis}}` bei unbefristet) darf die Unterschrift nicht blockieren. Test in Task 2.
2. Vorlage wird geändert, während die Mappe offen ist → „Die Daten wurden geändert. Bitte die Mappe neu öffnen.“ und keine Unterschrift auf alter Fassung. Test in Task 3.
3. Dienstzettel neu angefordert → Vertrag ebenfalls neu angefordert; „Neu unterschreiben“ lässt keinen alten Vertrag als aktuell stehen. Test in Task 3.
4. Firma hat „Dienstvertrag in der Mappe“ aus oder keine passende Vorlage → Mappe läuft wie heute; beim Fehlen erscheint der offene Punkt fürs Büro. Test in Task 3.
5. Standortleitung sieht den Vertrag nach der Mitarbeiter-Unterschrift nicht mehr (Gehalt). Test in Task 3.

---

### Task 1: Vorlagen, Tätigkeit und Einstellung (Datenbank)

**Files:**
- Create: `supabase/migrations/20261219xxxxxx_042_vertragsvorlage.sql`, `supabase/tests/22_vertragsvorlage.sql`
- Modify: `supabase/seed_demo.sql` (Demo-Vorlage „Dienstvertrag allgemein“ mit 10–12 Abschnitten, Tätigkeit für jede Demo-Funktion)

**Interfaces:**
- Produces:
  - `public.funktion.taetigkeit text not null default ''`.
  - `public.organisation.vertrag_in_mappe boolean not null default false` (Demo: `true`).
  - Tabelle `public.vertragsvorlage (id, organisation_id, name, funktion_id null, gesellschaft_id null, aktiv bool, ersetzt_durch uuid null, erstellt_von, created_at)`.
  - Tabelle `public.vertragsabschnitt (id, vorlage_id, organisation_id, reihenfolge int, titel text, text text, bedingung text check in ('immer','befristet','unbefristet','teilzeit','geringfuegig','zulage'))`.
  - `public.vertragsvorlage_speichern(p_vorlage_id uuid null, p_name text, p_funktion_id uuid, p_gesellschaft_id uuid, p_abschnitte jsonb) returns uuid`: nur wer `darf_verwalten` hat oder zur Gruppe zentrale gehört (wie Textbausteine heute); legt **immer** eine neue Vorlage an und setzt bei der alten `ersetzt_durch`; prüft jeden `{{…}}` gegen `app.vertrag_platzhalter()` und lehnt ab mit „`{{x}}` gibt es nicht.“.
  - `public.vertragsvorlage_aktiv_setzen(p_vorlage_id uuid, p_aktiv boolean)`.
  - `app.vertrag_platzhalter() returns text[]`: `anrede, vorname, nachname, geburtsdatum, adresse, arbeitgeber, arbeitgeber_adresse, arbeitsort, funktion, taetigkeit, eintritt, probezeit, befristet_bis, wochenstunden, arbeitstage, beschaeftigungsart, brutto, zulagen, sonderzahlungen`.
  - `app.vertragsvorlage_fuer(p_dv uuid) returns uuid`: aktive, nicht ersetzte Vorlage in der Reihenfolge Funktion+GmbH, Funktion, GmbH, Firma; sonst `null`.

- [ ] **Step 1: Failing DB-Test 22** – Auswahl in allen vier Stufen; Speichern erzeugt neue Id, alte hat `ersetzt_durch`; unbekannter Platzhalter abgelehnt; Standortleitung darf nicht speichern; direktes `insert`/`update`/`delete` auf beide Tabellen abgelehnt; `funktion.taetigkeit` über bestehende Funktions-Änderung setzbar.
- [ ] **Step 2: Migration einspielen (`apply_migration`), Test laufen lassen (`execute_sql`)** → PASS.
- [ ] **Step 3: Seed ergänzen und einmal ausführen**; Test 22 und die bestehenden Tests 01–21 laufen grün.
- [ ] **Step 4: Commit** – `Vertragsvorlagen mit Fassungen und Platzhalterprüfung (Migration 042, DB-Test 22)`.

### Task 2: Vertragsinhalt und Tätigkeit im Dienstzettel

**Files:**
- Create: `supabase/migrations/20261219xxxxxx_043_vertrag_inhalt.sql`, `supabase/tests/23_vertrag_inhalt.sql`

**Interfaces:**
- Consumes: Task 1.
- Produces:
  - `app.vertrag_werte(p_dv uuid) returns jsonb`: alle Platzhalter-Werte als Text, formatiert wie in `app.dienstzettel_inhalt` (Datum `DD.MM.YYYY`, `app.betrag`, `app.zahl`).
  - `app.dienstvertrag_inhalt(p_dv uuid) returns jsonb` mit `art = 'dienstvertrag'`, `titel = 'DIENSTVERTRAG'`, `vorlage_id`, `felder` (Arbeitgeber, Arbeitnehmer/in), `abschnitte` (nur passende Bedingungen, fortlaufend „§ n Titel“, Platzhalter ersetzt), `unterschrift_zeilen` wie beim Dienstzettel, `fehlend text[]` (Platzhalter in sichtbaren Abschnitten ohne Wert).
  - `app.dienstzettel_inhalt` neu: Feld „Tätigkeit“ = `Funktion – Tätigkeit`, wenn `taetigkeit` nicht leer.

- [ ] **Step 1: Failing DB-Test 23** – befristeter Teilzeit-Demo-Mitarbeiter: Abschnitt „befristet“ und „teilzeit“ da, „unbefristet“ fehlt, Nummern lückenlos; kein `{{` im Ergebnis; ohne Adresse steht `adresse` in `fehlend`; `{{befristet_bis}}` im ausgeblendeten Abschnitt steht **nicht** in `fehlend`; Dienstzettel-Feld „Tätigkeit“ enthält die Beschreibung.
- [ ] **Step 2: Migration einspielen, Test laufen lassen** → PASS; Tests 01–22 grün.
- [ ] **Step 3: Commit** – `Dienstvertrag: Inhalt aus Vorlage, Tätigkeit im Dienstzettel (Migration 043, DB-Test 23)`.

### Task 3: Vertrag in Mappe, Arbeitgeber-Liste, offene Punkte, elektronische Übergabe

**Files:**
- Create: `supabase/migrations/20261219xxxxxx_044_vertrag_mappe.sql`, `supabase/tests/24_vertrag_mappe.sql`

**Interfaces:**
- Consumes: Task 2.
- Produces:
  - `app.aktueller_dienstvertrag(p_dv uuid) returns public.dokument` (wie `app.aktueller_dienstzettel`).
  - `mappe_inhalt`: nach dem Dienstzettel ein Schritt `{ art: 'dienstvertrag', status, fassung, inhalt | dokument_id }`, nur wenn `organisation.vertrag_in_mappe` und `app.vertragsvorlage_fuer` nicht `null`. Neu im Ergebnis: `uebergabe` (`null` | `'ausdruck'` | `'email'`).
  - `mappe_ablegen` akzeptiert `p_art = 'dienstvertrag'` (Typ `dienstvertrag`, Kategorie Vereinbarung, Status `unterschrieben`, `vorlage_id` am Dokument); lehnt ab, wenn `fehlend` nicht leer ist: „Im Vertrag fehlt: Adresse.“.
  - `arbeitgeber_offen`, `arbeitgeber_inhalt`, `arbeitgeber_ablegen`, `arbeitgeber_offen_hinweise`, `dienstzettel_neu_anfordern` (fordert den Vertrag mit an), `dienstzettel_vermerken` (ausgehändigt/übermittelt gilt je Dokument) und das Zurückweisen gelten für `typ in ('dienstzettel','dienstvertrag')`; „übermittelt“ bleibt nur beim Dienstzettel.
  - Neue Tabelle `public.unterlagen_uebergabe (id, organisation_id, dienstverhaeltnis_id, art text check in ('ausdruck','email'), erfasst_von, erfasst_am)` und `public.uebergabe_festhalten(p_dienstverhaeltnis_id uuid, p_art text) returns void` (gleiche Rechte wie die Mappe; jede Wahl neue Zeile, die letzte gilt).
  - `offene_punkte`: neue Art `vertrag_vorlage` („Keine Vertragsvorlage für Funktion X“, nur Büro) und `dienstvertrag` („Dienstvertrag unterschreiben lassen“); Arbeitgeber-Punkt auch für Verträge.

- [ ] **Step 1: Failing DB-Test 24** – Mappe mit Einstellung an zeigt den Schritt, mit aus nicht; ohne Vorlage kein Schritt, aber offener Punkt `vertrag_vorlage` fürs Büro und nicht für die Leitung; Ablegen mit falscher Fassung abgelehnt; Vorlage nach Öffnen geändert → andere Fassung; Standortleitung sieht nach Unterschrift das Vertrags-Dokument nicht; Arbeitgeber-Unterschrift setzt `abgeschlossen`; `dienstzettel_neu_anfordern` fordert auch den Vertrag an; `uebergabe_festhalten` speichert, letzte Wahl gilt; nichts löschbar.
- [ ] **Step 2: Migration einspielen, Tests 01–24 laufen lassen** → PASS.
- [ ] **Step 3: Commit** – `Dienstvertrag in Mappe und Arbeitgeber-Liste, Wahl der Übergabe (Migration 044, DB-Test 24)`.

### Task 4: Edge Function

**Files:**
- Modify: `supabase/functions/mappe/ablauf.js`, `supabase/functions/mappe/pdf.js` (nur falls nötig: Abschnittstitel fett, Seitenumbruch vor Unterschriften)
- Test: `tests/unit/mappe_ablauf.test.mjs`, `tests/unit/mappe_pdf.test.mjs`
- Modify: `supabase/functions/mappe/muster.mjs` → erzeugt zusätzlich `docs/muster/dienstvertrag-muster.pdf`

**Interfaces:**
- Consumes: Task 3 (`mappe_inhalt` Schritt `dienstvertrag`, `mappe_ablegen` mit `p_art = 'dienstvertrag'`, `arbeitgeber_inhalt` liefert `typ`).
- Produces: Aktion `mitarbeiter` akzeptiert `art: 'dienstvertrag'` (Ordner `vereinbarung`, nicht ablehnbar: `ergebnis = 'abgelehnt'` → „Den Vertrag kann man nicht ablehnen.“). Aktion `arbeitgeber` meldet bei Verträgen „Dieser Vertrag ist schon fertig unterschrieben.“.

- [ ] **Step 1: Failing Unit-Tests** – Vertrag mit 12 Abschnitten ergibt mehrseitiges PDF mit „Seite x von y“ und beiden Unterschriften; `ergebnis: 'abgelehnt'` beim Vertrag → 400 mit dem Text oben; falsche Fassung → 400 „Die Daten wurden geändert …“; erneutes Absenden derselben Fassung liefert dieselbe `dokument_id`.
- [ ] **Step 2: `bash tests/lauf.sh` nur Unit-Teil** (`node --test tests/unit/mappe_*.test.mjs`) → FAIL, dann bauen, dann PASS.
- [ ] **Step 3: Muster-PDF erzeugen** und ansehen (Umbruch, Sonderzeichen).
- [ ] **Step 4: Edge Function hochladen (Version 5)**.
- [ ] **Step 5: Commit** – `Edge Function: Dienstvertrag in Mappe und Arbeitgeber-Unterschrift, Muster-PDF`.

### Task 5: Oberfläche

**Files:**
- Modify: `app/mappe.js` (Schritt „Dienstvertrag“ mit Inhaltsübersicht, Abschluss-Frage „Wie möchtest du deine Unterlagen erhalten?“), `app/arbeitgeber.js` (Typ anzeigen, Vertrag direkt nach dem Dienstzettel derselben Person), `app/offene_punkte.js` (zwei neue Arten), `app/einstellungen.js` + `app/index.html` (Bereich „Dienstvertrag“: Schalter, Vorlagenliste mit Geltungsbereich, Abschnitte mit Bedingung und Reihenfolge, Platzhalter-Liste zum Einfügen, Vorschau mit einem Demo-Mitarbeiter; Feld „Tätigkeit“ je Funktion), `app/akte_dokumente.js` (Ausgehändigt-Vermerk mit vorausgefüllter Übergabe), `app/api.js`, `app/style.css`
- Test: `tests/ui/mappe.test.js`, `tests/ui/vertrag.test.js` (neu)

**Interfaces:**
- Consumes: RPCs aus Task 1–3 und Edge-Function-Aktionen aus Task 4.

- [ ] **Step 1: Failing UI-Tests** – Mappe: Dienstzettel → Dienstvertrag → Onboarding → Übergabe-Frage; Vertrag hat keinen „Lehnt ab“-Knopf; Inhaltsübersicht springt zu § 5; Meldung bei `fehlend`. Arbeitgeber: Vertrag erscheint nach dem Dienstzettel. Einstellungen: unbekannter Platzhalter zeigt die Meldung der Datenbank; Vorschau ersetzt Platzhalter; Tätigkeit speichern. Akte: Vertrag unter Dokumente herunterladbar. Handy, iPad hoch/quer, PC; Kontrast und 48 px (`design.test.js`).
- [ ] **Step 2: Laufen lassen** → FAIL; bauen; `bash tests/lauf.sh` → PASS.
- [ ] **Step 3: Handbuch** – Kapitel „Dienstvertrag“ (Vorlagen anlegen, Bedingungen, Platzhalter, was passiert bei Änderung, Übergabe-Wahl).
- [ ] **Step 4: Commit** – `Oberfläche Dienstvertrag: Mappe, Zu unterschreiben, Einstellungen, Akte`.

### Task 6: Abschluss

- [ ] **Step 1:** Bildschirmfotos Mappe, Einstellungen, Akte (hell/dunkel, vier Größen) und Muster-PDF nach `/mnt/project-files/vertrag/`.
- [ ] **Step 2:** Unabhängige Prüfung des ganzen Zweigs; wichtige Funde mit Test beheben.
- [ ] **Step 3:** Gesamttestlauf, `get_advisors`.
- [ ] **Step 4:** Pull Request; zusammenführen erst nach Mansurs Freigabe. `projekt-kontext.md` aktualisieren (nächste Nummern, Entscheidungen).
