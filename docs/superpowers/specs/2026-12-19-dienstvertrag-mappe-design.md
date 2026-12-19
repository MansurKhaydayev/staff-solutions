# Dienstvertrag in der Unterschriftsmappe: Konzept (Entwurf zur Freigabe)

Stand: 19.12.2026 · Auftraggeber: Mansur Khaydayev · Projekt: Staff-Solutions

## 1. Worum es geht und warum

Heute unterschreibt der neue Mitarbeiter am iPad den **Dienstzettel** und die Onboarding-Unterlagen.
Der Dienstzettel enthält nur die Eckdaten. Der Auftraggeber möchte zusätzlich den **vollständigen
Dienstvertrag** mit Tätigkeitsbereich in der Mappe. Er soll unterschrieben, in der Akte abgelegt und
herunterladbar sein.

Rechtlich wäre beides nicht nötig: Ein schriftlicher Vertrag mit allen Pflichtangaben ersetzt den
Dienstzettel (§ 2 AVRAG). Entschieden ist trotzdem **Option A: beides**. Der Mitarbeiter soll den ganzen
Vertrag kennen, und für ein späteres SaaS ist es so flexibler: Jede Firma kann den Vertrag einschalten
oder nicht.

Dazu kommt ein kleiner Punkt aus der Marktanalyse: Seit der AVRAG-Novelle 2024 darf der Dienstzettel
**elektronisch** übergeben werden, wenn der Mitarbeiter das wählt. Diese Wahl wird in der Mappe
festgehalten.

*Rechtliches nur als Orientierung, keine Rechtsberatung. Die echten Vertragstexte kommen von der Firma
oder einem Juristen, nicht von der App.*

## 2. Ziele

1. **Vertragsvorlagen in den Einstellungen:** Ein Vertrag besteht aus nummerierten Abschnitten
   (§ 1 Beginn, § 2 Tätigkeit, …) mit Platzhaltern wie `{{vorname}}` oder `{{brutto}}`. Eine Vorlage gilt
   für die ganze Firma, für eine Funktion, für eine GmbH oder für Funktion und GmbH zusammen.
2. **Tätigkeitsbeschreibung je Funktion** in den Einstellungen (z. B. „Betreuung der Mitglieder auf der
   Trainingsfläche, Probetrainings, Reinigung der Geräte …“). Sie steht im Vertrag (`{{taetigkeit}}`) und
   zusätzlich als „kurze Beschreibung der Tätigkeit“ im Dienstzettel, wie es § 2 AVRAG seit 2024 verlangt.
3. **Mappe:** Dienstzettel, dann **Dienstvertrag**, dann Onboarding-Unterlagen. Den Vertrag kann man wie
   den Dienstzettel nicht ablehnen. Ohne Unterschrift bleibt er ein Entwurf.
4. **PDF auf dem Server** (Edge Function `mappe`) im gleichen Stil wie der Dienstzettel: mit Dokument-Nr.,
   Fingerabdruck, Seitenzahl und Unterschriften. Der Inhalt kommt nur aus der Datenbank.
5. **Arbeitgeber-Unterschrift** auch für den Vertrag unter „Zu unterschreiben“, mit demselben Recht wie
   beim Dienstzettel.
6. **In der Akte:** Unter Dokumente, Kategorie „Vereinbarung“, herunterladbar. Es gelten die gleichen
   Sichtregeln wie beim Dienstzettel.
7. **Wahl „Unterlagen elektronisch erhalten“** am Ende der Mappe: „ausgedruckt“ oder „per E-Mail“. Gespeichert
   werden Wahl, Zeitpunkt und wer die Mappe geöffnet hat. Beim Vermerk „ausgehändigt“ ist die Wahl
   schon vorausgefüllt.
8. **Ein- und ausschaltbar:** Die Einstellung „Dienstvertrag in der Mappe“ gilt je Firma (Vorgabe in der
   Demo: ein).
9. Muster-PDF mit Demo-Daten zum Vorzeigen, Handbuch-Kapitel, Tests wie bisher.

## 3. Nicht-Ziele (später)

- Einzelvereinbarungen (Leiterzulage, Sonderzahlungen) in der Mappe.
- Word-Vorlagen hochladen. Die Edge Function kann Word nicht in PDF umwandeln. Die bestehenden Demo-Word-Dateien
  dienen nur als Vorlage für die Demo-Texte.
- Vertragsnachträge bei Stundenanpassung oder Gehaltsänderung.
- Qualifizierte Signatur mit ID Austria.
- Automatischer Mail-Versand an den Mitarbeiter.
- Bestehende Mitarbeiter nachträglich mit Vertrag ausstatten. Technisch fällt es aber ab: Hat jemand einen
  unterschriebenen Dienstzettel und noch keinen Vertrag, bietet die Mappe nur den Vertrag an.

## 4. Anti-Ziele (wäre ein Misserfolg)

- Der Vertrag enthält etwas anderes als der Dienstzettel oder die Datenbank (z. B. anderes Gehalt).
- Ein Platzhalter bleibt im PDF als `{{…}}` stehen oder wird still leer gelassen.
- Eine geänderte Vorlage ändert einen schon unterschriebenen Vertrag.
- Die Leitung sieht nach der Unterschrift das Gehalt im Vertrag.
- Die Mappe wird am iPad mühsam (langer Text ohne Gliederung, kleine Schrift).

## 5. Vertragsvorlagen

**Aufbau:** Eine Vorlage hat einen Namen, einen Geltungsbereich (Firma, Funktion, GmbH) und Abschnitte.
Jeder Abschnitt hat eine Nummer, einen Titel, einen Text und optional eine **Bedingung**:

| Bedingung | Abschnitt erscheint nur, wenn … |
|---|---|
| immer | (Vorgabe) |
| befristet | ein Befristungsende eingetragen ist |
| unbefristet | kein Befristungsende eingetragen ist |
| Teilzeit | weniger als die Vollzeit-Stunden |
| geringfügig | das Entgelt unter der Geringfügigkeitsgrenze liegt |
| mit Zulage | eine Zulage eingetragen ist |

So braucht eine Firma nicht für jeden Fall eine eigene Vorlage. Die Abschnitte werden fortlaufend
nummeriert, ausgeblendete Abschnitte hinterlassen keine Lücke.

**Welche Vorlage gilt?** Die genaueste aktive: Funktion und GmbH, dann Funktion, dann GmbH, dann Firma.
Gibt es keine, fehlt der Vertrag in der Mappe. Stattdessen erscheint für das Büro der offene Punkt
„Keine Vertragsvorlage für Funktion X“ (Entscheidung von Claude: Die Mappe soll nicht blockieren, wenn die
Firma noch keine Vorlage gepflegt hat).

**Platzhalter (feste Liste, aus der Datenbank):** Anrede, Vor- und Nachname, Geburtsdatum, Adresse,
Arbeitgeber (Name, Adresse, Sitz), Arbeitsort, Funktion, Tätigkeit, Dienstantritt, Probezeit,
Befristungsende, Wochenstunden, Tage pro Woche, Beschäftigungsart, Brutto, Zulagen, Kollektivvertrag und
Einstufung (falls vorhanden), Mitarbeitervorsorgekasse und Sozialversicherungsträger (aus den
Textbausteinen). Die genaue Liste legt der Plan fest.

**Prüfung beim Speichern:** Ein unbekannter Platzhalter wird abgelehnt („`{{gehalt}}` gibt es nicht. Meintest
du `{{brutto}}`?“). Daneben zeigt eine **Vorschau** die Vorlage mit einem Demo-Mitarbeiter.

**Prüfung beim Unterschreiben:** Ist ein Platzhalter leer, der nicht durch eine Bedingung ausgeblendet ist
(z. B. Adresse fehlt), lässt sich der Vertrag nicht unterschreiben. Die Mappe nennt das fehlende Feld.

**Änderungen an Vorlagen:** Eine Vorlage wird nie überschrieben. Beim Speichern entsteht eine neue Fassung,
und die alte bleibt erhalten. Ein Vertrag merkt sich, mit welcher Fassung er erstellt wurde
(Beweissicherung wie bisher).

## 6. Ablauf

```
Leitung erfasst Dienstzettel ──► Mappe am iPad
                                   1. Dienstzettel      unterschreiben
                                   2. Dienstvertrag     unterschreiben   (neu)
                                   3. Onboarding        unterschreiben / lehnt ab
                                   4. „Wie möchtest du deine Unterlagen erhalten?“  (neu)
                                         │
Chefin: „Zu unterschreiben“ ──► Dienstzettel und Vertrag nacheinander unterschreiben
                                         │
Büro: wie bisher übermitteln, „ausgehändigt“ vermerken (Wahl vorausgefüllt)
```

- **Status des Vertrags:** wie beim Dienstzettel `entwurf` → `unterschrieben` → `abgeschlossen`.
- **Unterschrieben wird genau die angezeigte Fassung.** Hat sich seit dem Öffnen etwas geändert
  (Daten oder Vorlage), erscheint wie bisher „Die Daten wurden geändert. Bitte die Mappe neu öffnen.“
- **Neu unterschreiben lassen, Zurückweisen, Papier als Notlösung:** genau wie beim Dienstzettel. Wird
  der Dienstzettel neu angefordert, wird der Vertrag ebenfalls neu angefordert (Entscheidung von Claude:
  sonst widersprechen sich die beiden Dokumente).
- **Hinweis bei geänderten Stammdaten** seit der Mitarbeiter-Unterschrift: wie beim Dienstzettel unter
  „Zu unterschreiben“.
- **Übermittlung an den Lohnverrechner:** bleibt beim Dienstzettel. Der Vertrag wird nicht mitgeschickt
  (Entscheidung von Claude, siehe offene Fragen).
- **Abbruch:** Die Mappe geht beim nächsten Öffnen bei der ersten offenen Unterlage weiter.

## 7. Aussehen

**PDF:** A4, gleiche Schrift und Kopfzeile wie der Dienstzettel. Titel „DIENSTVERTRAG“, darunter die
Vertragsparteien, dann die Abschnitte „§ 1 Titel“ mit Text, am Ende Ort, Datum und beide Unterschriften.
Fußzeile mit Dokument-Nr., Fingerabdruck und „Seite x von y“.

**Am iPad:** Die Abschnitte stehen als aufgeräumte Liste mit Überschriften. Oben steht eine kleine
Inhaltsübersicht zum Springen, weil ein Vertrag mehrere Seiten lang ist. Unten folgen „Ich habe den Vertrag
gelesen“ und das Unterschriftsfeld wie beim Dienstzettel.

**Einstellungen:** neuer Bereich „Dienstvertrag“ mit der Liste der Vorlagen und dem Geltungsbereich, je
Vorlage die Abschnitte (verschieben, Bedingung wählen), die Liste der Platzhalter zum Anklicken und die
Vorschau.

## 8. Rechte

| Wer | Vorlagen pflegen | Vertrag in der Mappe unterschreiben lassen | Arbeitgeber-Unterschrift | Vertrag nach Unterschrift sehen |
|---|---|---|---|---|
| Admin, Geschäftsführung | ja | ja | ja (einstellbar) | ja |
| HR | ja | ja | nein (einstellbar) | ja |
| Standort-/Bereichsleitung | nein | für eigene Standorte | nein | nein (wie Dienstzettel) |
| Verwaltung, Buchhaltung | nein | nein | nein | je nach Datenstufe „Dokumente“ und „Entgelt“ |

## 9. Tests

- Datenbank (neuer Test 21 ff.): Auswahl der Vorlage, Bedingungen, Platzhalter-Prüfung, neue Fassung statt
  Überschreiben, Sichtregeln, nichts löschbar, kein direktes Schreiben.
- Edge Function (Node): PDF mit Abschnitten, Umbruch über mehrere Seiten, Sonderzeichen, Fassung abgelehnt.
- Browser: Mappe mit Vertrag, Wahl „elektronisch“, Einstellungen mit Vorschau, Handy und iPad.
- Muster-PDF `docs/muster/dienstvertrag-muster.pdf`.

## 10. Offene Fragen an den Auftraggeber

1. Soll der Vertrag auch an den Lohnverrechner gehen? Empfehlung: nein, er braucht nur den Dienstzettel.
2. Gibt es in eurer Firma heute schon einen Vertragstext, den die Chefin verwendet? Er kommt erst nach der
   Rechteklärung ins Programm, bis dahin nur Demo-Text.
3. Soll die Chefin Dienstzettel und Vertrag mit **einer** Unterschrift abschließen können (schneller) oder
   jedes einzeln (so ist es auf Papier)? Empfehlung: einzeln, aber direkt nacheinander auf einer Seite.
