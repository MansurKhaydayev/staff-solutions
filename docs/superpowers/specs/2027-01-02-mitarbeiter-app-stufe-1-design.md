# Mitarbeiter-App, Urlaub und Krankenstand (Stufe 1): Konzept (Entwurf zur Freigabe)

Stand: 02.01.2027 · Auftraggeber: Mansur Khaydayev · Projekt: Staff-Solutions

## 1. Worum es geht

Mitarbeiter bekommen einen eigenen Zugang am Handy: eigene Dokumente ansehen, Urlaub beantragen, sich krank melden.
Die Filialleitung genehmigt mit einem Klick, das Büro sieht alle Abwesenheiten und den Resturlaub.

**Warum zuerst:** Zeiterfassung (Stufe 2) und Dienstplan (Stufe 3) brauchen den Zugang und müssen wissen, wer fehlt.

**Maßstab:** ein großer Hauptknopf je Seite, keine Fachwörter, höchstens drei Schritte bis zum Ziel.

**Nicht in Stufe 1:** Stempeln, Dienstplan, Mails und Push-Nachrichten, Eintrag im App Store, Unterschreiben am Handy,
Pflegefreistellung und andere Abwesenheiten, Urlaubsersatzleistung in Euro, Pakete. Bewusst nie: Ortung, Diagnosen,
Ranglisten nach Krankenstand.

## 2. Wege, die zur Wahl standen

| Weg | Vorteil | Nachteil |
|---|---|---|
| A: eigene Ansicht in `app.html` | nur eine Datei | Das Handy lädt das ganze Büro-Programm, und jede Büro-Änderung kann die Mitarbeiter-Ansicht stören |
| **B: eigene Seite `app/mein.html`** (Empfehlung) | klein und schnell, gleiche Anmeldung, gleiche Farben, als Symbol auf den Startbildschirm legbar | eine Seite mehr zu pflegen |
| C: App für App Store und Play Store | Push-Nachrichten, bekannter Weg | Zwei Stores, Prüfungen und laufende Kosten, obwohl es noch keinen Kunden gibt |

Wer die Rolle „Mitarbeiter“ hat, landet nach dem Anmelden immer auf `mein.html`, alle anderen wie bisher im Programm. Eine
Filialleitung ist selbst angestellt und erreicht ihre eigene Ansicht über „Meine Seite“ im Menü.

## 3. Der Zugang

Heute wird jeder Zugang von Hand in Supabase angelegt. Bei vielen Filialen und hoher Fluktuation geht das nicht. Neu:

1. Büro oder Filialleitung tippt beim Eintritt in der Akte auf **„Handy-Zugang anlegen“**. Es erscheint ein Code mit QR-Bild.
2. Die Person scannt ihn mit dem eigenen Handy, prüft ihren Vornamen und legt E-Mail und Passwort fest.
3. Fertig. Auf Wunsch zeigt die Seite, wie man das Symbol auf den Startbildschirm legt.

- Der Code gilt 24 Stunden und nur einmal. Gespeichert wird nur sein Fingerabdruck (Hash). Nach 5 falschen Versuchen
  ist er ungültig. Ein neuer Code macht den alten ungültig. Vor dem Passwort zeigt die Seite nur den Vornamen.
- Die E-Mail ist nur der Anmeldename. Vorgeschlagen wird die Adresse aus der Akte. Wird sie hier geändert, ändert sich
  die Akte nicht. Ist die Adresse schon vergeben, kommt eine klare Meldung ohne Angaben zum anderen Zugang.
- **Passwort vergessen:** Solange der Mail-Versand aus ist, gibt es einen neuen Code **nur vom Büro**. Er beendet alle alten
  Anmeldungen. Die Filialleitung darf nur den ersten Code anlegen. Sonst könnte sie einen fremden Zugang übernehmen und
  im Namen der Person Urlaub beantragen, den sie danach selbst genehmigt.
- Jeder Code steht im Protokoll und erscheint beim Büro unter „Offene Punkte“, bis es ihn als gesehen abhakt.
- Die Rolle ist immer „Mitarbeiter“, sie lässt sich über den Code nicht wählen. Für Personen, die schon einen Zugang
  mit einer anderen Rolle haben, gibt es keinen Code.
- **Abmelden:** wie bisher nach einer Stunde ohne Eingabe. Beim Einrichten fragt die Seite „Ist das dein eigenes Handy?“.
  Nur wer das bejaht, bleibt 30 Tage angemeldet. Im Büro-Programm gibt es das nicht.
- **Austritt:** Anträge gehen nur bis zum letzten Arbeitstag. Eigene Dokumente bleiben danach 30 Tage abrufbar, dann endet
  der Zugang von selbst. Vorher steht oben „Bitte sichere deine Dokumente“, später gibt es Kopien über das Büro. Bei
  „nicht angetreten“ endet er sofort.
- **Ohne Handy:** Niemand muss die App verwenden. Filialleitung und Büro können alles für die Person eintragen.

Technisch: Edge Function `zugang` (legt den Benutzer an), Tabelle `zugang_code`, `profil.mitarbeiter_id` wird gesetzt.

## 4. Was die Mitarbeiter sehen

| Seite | Inhalt |
|---|---|
| Start | „Hallo Lena“, Resturlaub („5 davon angefragt“), Anträge, Knöpfe „Urlaub beantragen“ und „Krank melden“ |
| Start, wenn krank gemeldet | „Krank gemeldet seit …“ und als Hauptknopf „Ich bin wieder gesund“ |
| Urlaub | Von, bis, die App zeigt die Tage und den Rest danach, „Antrag senden“. Darunter bisherige Anträge mit Status |
| Dokumente | Nur eigene, fertige Dokumente: Dienstzettel, Dienstvertrag, Vereinbarungen |
| Daten | Name, Adresse, Kontakt, Filiale, Wochenstunden. Nur ansehen; „Stimmt etwas nicht?“ nennt den Ansprechpartner |

Unten steht eine Leiste mit vier gleich breiten Feldern, jedes mit Symbol und Wort. Unterseiten haben oben links „Zurück“.

Entwürfe, interne Dokumente und die Austrittsmeldung sind nicht sichtbar. **Dafür muss eine alte Regel enger werden:**
`eigene_dokumente` erlaubt Mitarbeitern heute, die Einträge (nicht die Dateien) aller eigenen Dokumente zu lesen, auch
Entwürfe. Bisher gibt es keine Mitarbeiter-Zugänge, es ist also nichts passiert. Die Regel wird vor dem ersten Zugang geändert.

## 5. Urlaub

### Ablauf

`offen` → `genehmigt` oder `abgelehnt` (mit kurzer Begründung). Solange er offen ist, kann die Person ihn zurückziehen.
Genehmigter Urlaub ist eine Vereinbarung: Eine Seite allein kann ihn nicht löschen. Wer ihn ändern möchte, stellt eine
Anfrage, die andere Seite stimmt zu.

- Genehmigen dürfen das Büro und die zuständige Filial- oder Regionalleitung. Niemand genehmigt den eigenen Urlaub.
- Nach „Genehmigen“ steht 10 Sekunden lang „Urlaub genehmigt. Rückgängig“ da, erst danach gilt es. Beim Ablehnen gibt es
  fertige Gründe zum Antippen und ein freies Feld.
- Beim Genehmigen sieht die Leitung, wer in der Filiale in dieser Zeit sonst noch fehlt, ohne Grund.
- Überschneidet sich ein Antrag mit einem eigenen anderen, wird er abgelehnt, bevor er gesendet wird.
- Ist die Person für diese Zeit schon krank gemeldet, lässt sich der Urlaub nicht genehmigen
  ([§ 4 UrlG](https://www.jusline.at/gesetz/urlaubsg/paragraf/4)).
- Reicht der Rest nicht, erscheint eine Warnung. Genehmigen kann dann nur das Büro (Urlaub im Vorgriff).

### Persönlicher Feiertag

Einmal im Urlaubsjahr darf jede Person einen Urlaubstag selbst bestimmen, drei Monate vorher und schriftlich
([§ 7a ARG](https://www.jusline.at/gesetz/arg/paragraf/7a.pdf)). Er ist eine eigene Antragsart **ohne „Ablehnen“**. Die App
prüft nur die Frist und dass es der erste im Jahr ist. Der Betrieb kann die Person höchstens bitten, zu verzichten.

### Die Rechnung

- Anspruch: 5 Wochen pro Arbeitsjahr, 6 Wochen nach 25 anrechenbaren Jahren. Die sechste Woche hakt das Büro an, weil
  Vordienstzeiten geprüft werden müssen. Tage = Wochen × Arbeitstage pro Woche: bei 5 Tagen 25, bei 3 Tagen 15
  ([WKO](https://www.wko.at/arbeitsrecht/urlaubsanspruch)).
- Das Urlaubsjahr beginnt mit dem Eintritt; hat der Betrieb ein anderes vereinbart, ist der Beginn einstellbar. In den ersten 6 Monaten wächst der Anspruch Tag für Tag, danach steht er voll zu.
- **Das Konto wird in Wochen geführt und in Tagen angezeigt.** Ändern sich die Arbeitstage, bleiben die Wochen gleich und
  der Rest wird richtig umgerechnet ([WKO, OGH 8 ObA 35/12y](https://www.wko.at/arbeitsrecht/urlaubsanspruch-wechsel-teilzeit-vollzeit)).
- Jede Änderung ist eine eigene Buchung (Anspruch, Verbrauch, Rückgabe, Anfangsstand, Korrektur mit Grund). Buchungen
  werden nie überschrieben und erst nach Ablauf der festgelegten Löschfrist gelöscht. Der Rest ist ihre Summe.
- **Wie viele Tage kostet ein Antrag?** In der Akte kann das Büro die üblichen Arbeitstage ankreuzen (z. B. Mo, Mi, Fr).
  Dann zählt die App genau diese Tage und lässt gesetzliche Feiertage aus. Sind keine angekreuzt, schlägt sie die
  Arbeitstage pro Woche vor, und die Leitung bestätigt oder ändert die Zahl beim Genehmigen. Die Person sieht dann
  „Voraussichtlich 5 Tage. Deine Filialleitung prüft das.“
- Bei Karenz oder Wiedereintritt rechnet die App nicht selbst, das Büro bucht den richtigen Wert.
- Für Personen, die schon vor der Einführung da waren, trägt das Büro den Anfangsstand ein. Bis dahin steht bei ihnen
  „Resturlaub wird noch eingetragen“ statt einer falschen Zahl.
- Alter Urlaub verfällt im Programm nie von selbst. Zu Beginn jedes Urlaubsjahres sieht die Person ihre offenen Tage, die
  Aufforderung, sie zu verbrauchen, und das Datum der möglichen Verjährung. Die App speichert, wann das angezeigt wurde. Wer
  keinen Zugang hat, bekommt einen Ausdruck. Ohne diesen Hinweis verjährt Urlaub nicht
  ([OGH 8 ObA 23/23z](https://www.icon.at/news/detail/urlaubsverjaehrung-ogh-statuiert-aufforderungs-und-hinweispflicht)).

## 6. Krankenstand

1. Die Person tippt auf **„Krank melden“**, wählt den ersten Tag und, wenn bekannt, das voraussichtliche Ende.
2. Die Filialleitung sieht es sofort auf ihrer Startseite. Auf dem Handy steht: „Bitte ruf zusätzlich in deiner Filiale
   an.“ Ohne Push-Nachricht würde eine Meldung am frühen Morgen sonst übersehen. Der Hinweis steht über dem Sendeknopf. Nach dem Senden erscheint „Krankmeldung gesendet“ mit dem Knopf
   „Filiale anrufen“. Der Text ist je Firma änderbar.
3. Die Person meldet sich gesund, oder Leitung oder Büro trägt das Ende ein.

- **Kein Feld für den Grund.** Darunter steht: „Bitte keine Diagnose angeben.“
- Den Status „krank“ sehen nur das Büro und die zuständige Leitung, Kollegen sehen nichts.
- **Bestätigung:** Der Betrieb muss sie ausdrücklich verlangen ([WKO](https://www.wko.at/arbeitsrecht/krankenstandsbestaetigung)).
  Dafür gibt es den Knopf „Bestätigung verlangen“. Die Person sieht das mit Datum am Handy. Das Büro hakt ab, wenn sie
  da ist, ohne die Ursache zu speichern. Der Knopf lässt sich bei längerer Krankheit erneut verwenden. Hochladen kann man sie in Stufe 1 nicht, damit keine Gesundheitsunterlagen im Programm landen.
- **Krank im Urlaub:** Dauert die Krankheit länger als drei Kalendertage, zählen die Arbeitstage darin nicht als Urlaub,
  wenn sie rechtzeitig gemeldet und mit ärztlichem Zeugnis belegt sind
  ([§ 5 UrlG](https://www.jusline.at/gesetz/urlaubsg/paragraf/5)). Die App schlägt die Rückgabe vor. Das Büro hakt ab:
  nach drei Tagen gemeldet, Zeugnis bei Dienstantritt, bei Krankheit im Ausland der zusätzliche Nachweis.
- Die App rechnet keine Entgeltfortzahlung. Das bleibt beim Lohnverrechner.

## 7. Was Leitung und Büro sehen

- Neue Seite **„Abwesenheiten“**: oben offene Anträge mit „Genehmigen“ und „Ablehnen“, darunter wer heute und in den
  nächsten 14 Tagen fehlt.
- Startseite: „3 Urlaubsanträge offen“, „Heute krank gemeldet: 1“.
- Akte: neuer Reiter „Abwesenheiten“ mit Resturlaub, Buchungen und Verlauf.
- Excel-Liste der Abwesenheiten je Monat für den Lohnverrechner. Jeder Download wird vermerkt wie bei der Mitarbeiterliste.

## 8. Rechte und Datenschutz

- Neue Spalte `sieht_abwesenheit` in `rollen_recht`. Vorgabe: Zentrale, Filial- und Regionalleitung ja, Verwaltung und
  Buchhaltung nein. Genehmigen ist eine eigene Spalte `darf_abwesenheit`.
- Geschrieben wird nur über Datenbankfunktionen, die Rolle, Zuständigkeit und Zustand prüfen. Direktes Schreiben ist gesperrt.
- Alles steht im Protokoll. Darin steht „Abwesenheit geändert“, die Art sieht nur, wer Abwesenheiten sehen darf.
- Auch „Bestätigung verlangt“ oder „Rückgabe wegen Krankheit“ erscheinen ohne dieses Recht neutral, denn sie verraten den
  Krankenstand.
- **Betriebsrat:** Urlaub und Krankenstand sind je Firma ausgeschaltet, bis das Büro bestätigt: „Wir haben keinen
  Betriebsrat“ oder „Der Betriebsrat ist informiert und seine Zustimmung ist geklärt“
  ([§ 96a ArbVG](https://www.jusline.at/gesetz/arbvg/paragraf/96a.pdf)).
- Krankenstände sind Gesundheitsdaten. Löschfristen, Auftragsverarbeitung und Folgenabschätzung klärt eine Fachperson,
  bevor echte Daten hineinkommen, ebenso ob die App beim persönlichen Feiertag als „schriftlich“ gilt. Bis dahin gibt es nur Demo-Daten.

## 9. Bau in drei Schritten

Jeder Schritt ist für sich nutzbar und bekommt einen eigenen Pull Request mit Tests, Handbuch und Demo-Daten.

1. **Zugang und eigene Dokumente:** Regel aus Abschnitt 4 enger machen, Code, `mein.html`, Ende beim Austritt.
2. **Urlaub:** Konto, Antrag, Genehmigung, Seite „Abwesenheiten“.
3. **Krankenstand:** Meldung, Bestätigung, Krank im Urlaub, Monatsliste.

Vor Schritt 2 und 3 kommen noch Bilder dazu: Abwesenheiten am iPad, Ablehnen mit Grund, Fehlermeldungen.

**Tests:** Datenbank-Tests je Rolle (fremde Filiale, fremde Firma, eigener Antrag), Einheitstests der Urlaubsrechnung
(erste 6 Monate, Wechsel der Arbeitstage, Feiertage, 29. Februar), Browser-Tests am Handy und iPad, hell und dunkel.
