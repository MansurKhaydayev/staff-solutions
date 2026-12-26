# Datensicherung

Stand: 26.12.2026. Diese Anleitung ist für Mansur. Du brauchst dafür kein Programmierwissen.

**Stand der Dinge:** Die Sicherung ist fertig gebaut und mit erfundenen Daten getestet, aber **nicht eingeschaltet**. Im
Gratis-Tarif von Supabase gibt es keine Sicherung, die du zurückspielen kannst. Darum gilt: **Echte Mitarbeiterdaten
kommen erst in das Programm, wenn diese Sicherung läuft.**

## Was die Sicherung macht

Jede Nacht um etwa 02:30 Uhr passiert auf einem kleinen eigenen Server in der EU Folgendes:

1. Der Server holt die ganze Datenbank und alle Dateien der Personalakten. Er darf dabei nur lesen und nichts ändern.
2. Er spielt alles zur Probe in eine Wegwerf-Datenbank zurück und vergleicht jede Tabelle mit dem Original.
3. Nur wenn alles stimmt, verschlüsselt er die Sicherung und legt sie als eine Datei ab.
4. Sicherungen, die älter als 30 Tage sind, löscht er.

Die Dateien kann nur öffnen, wer den **geheimen Sicherungs-Schlüssel** hat. Der liegt bei dir und nie auf dem Server.

**Nicht enthalten** sind Anmelde-Sitzungen (nach dem Zurückspielen melden sich alle neu an, die Passwörter bleiben gleich),
der Programmcode (liegt auf GitHub) und die Einstellungen im Supabase-Dashboard (siehe „Nach dem Einspielen“).

**Warum nicht über GitHub?** Das wäre gratis. Die Daten lägen dabei aber kurz unverschlüsselt auf einem Rechner von GitHub.
Für Gratis-Konten haben wir keinen Vertrag zur Auftragsverarbeitung gefunden, und unser Repository ist öffentlich.
Für Personaldaten passt das nicht.

**Kosten:** ein kleiner Server bei Hetzner, ab 5,49 € netto im Monat (Stand 26.12.2026). Mit Umsatzsteuer und eigener
Internet-Adresse sind es ungefähr 7 €. Prüf den Preis vor dem Bestellen.

## Wann einschalten

Erst wenn diese Punkte geklärt sind:

- [ ] Mit der Chefin und der Geschäftsführung ist geklärt, ob und wie das Programm eingesetzt wird.
- [ ] Es ist geklärt, wer für die Daten verantwortlich ist (Firma oder dein Gewerbe) und auf wen der Server läuft.
- [ ] Mit Supabase gibt es einen Vertrag zur Auftragsverarbeitung.
- [ ] Eine Fachperson hat Verträge und Löschfristen angesehen. Wegen der Krankenstände soll sie auch sagen, ob eine Datenschutz-Folgenabschätzung nötig ist.

## Einschalten, Schritt für Schritt

Plane etwa eine Stunde ein. Sag Claude vorher: „Wir schalten die Datensicherung ein.“ Claude hilft dir bei jedem Schritt.
**Passwörter und Schlüssel schreibst du nie in den Chat.**

### 1. Den Sicherungs-Schlüssel machen (an deinem PC)

1. Öffne das Startmenü, tippe `PowerShell` und öffne es.
2. Gib ein: `winget install FiloSottile.age`. Danach PowerShell schließen und neu öffnen.
3. Gib ein: `age-keygen -o "$HOME\Documents\sicherungs-schluessel.txt"`.
4. PowerShell zeigt jetzt eine Zeile mit `age1…`. Das ist der **öffentliche** Teil. Den brauchst du in Schritt 4.
5. Die Datei `sicherungs-schluessel.txt` ist der **geheime** Teil. Bewahre sie an **zwei** Orten auf, zum Beispiel im
   Passwort-Manager und auf einem USB-Stick in einer versperrten Lade. Lösche sie danach vom PC.

**Geht der geheime Schlüssel verloren, kann niemand mehr eine Sicherung öffnen.** Auch Claude nicht.

### 2. Den Server bestellen

1. Lege ein Konto bei [Hetzner](https://www.hetzner.com/de/cloud/) an.
2. Schließe im Kundenkonto den Vertrag zur Auftragsverarbeitung (AVV) ab und speichere ihn als PDF. Das geht mit einem Klick.
3. Bestelle einen kleinen Cloud-Server: Standort **Falkenstein** oder **Nürnberg**, System **Ubuntu 24.04**, mindestens
   4 GB Arbeitsspeicher und 40 GB Speicher. Bei „SSH-Key“ hilft dir Claude.
4. Richte eine Firewall ein, die nur SSH (Port 22) hereinlässt.

Verwende den Server für nichts anderes. Verbinde ihn auch nicht mit GitHub.

### 3. Lesezugänge in Supabase anlegen

1. Öffne in Supabase **Authentication → Users → Add user**. E-Mail: `sicherung@staff-solutions.invalid`.
   Lass den Passwort-Manager ein langes Passwort erzeugen und speichere es dort. „Auto Confirm User“ muss angehakt sein.
2. Öffne den **SQL Editor**, füge den Inhalt von `sicherung/lesezugang.sql` ein und klicke auf **Run**.
3. Unten erscheint ein Passwort. Es ist nur jetzt sichtbar. Speichere es im Passwort-Manager.
4. Klicke oben auf **Connect** und dann auf **Session pooler**. Du brauchst die Adresse, die auf `pooler.supabase.com` endet.
5. Öffne **Database → Settings → SSL Configuration** und lade das Zertifikat herunter. Damit prüft der Server, dass er
   wirklich mit Supabase spricht. Das Zertifikat ist nicht geheim.

Beide Zugänge können nur lesen. Selbst wenn jemand sie stiehlt, kann er bei Supabase nichts ändern oder löschen. **Lesen
könnte er aber alles.** Bei einem Verdacht führst du die Datei aus Punkt 2 noch einmal aus. Dann gilt das alte
Datenbank-Passwort nicht mehr. Ändere auch das Passwort des Benutzers aus Punkt 1 und ruf Claude.

### 4. Den Server einrichten

Melde dich am Server an und gib diese Zeilen ein:

```bash
apt update && apt install -y docker.io age jq curl git unattended-upgrades
git clone https://github.com/MansurKhaydayev/staff-solutions /opt/staff-solutions
mkdir -p -m 700 /etc/staff-solutions
install -m 600 /opt/staff-solutions/sicherung/sicherung.env.beispiel /etc/staff-solutions/sicherung.env
nano /etc/staff-solutions/supabase.crt
nano /etc/staff-solutions/sicherung.env
```

Die vorletzte Zeile öffnet eine leere Datei. Öffne das Zertifikat aus Schritt 3, Punkt 5 am PC mit dem Editor, kopiere den
ganzen Text und füge ihn dort ein. Die letzte Zeile öffnet die Einstellungen. Trage die fehlenden Werte zwischen den Anführungszeichen ein:

| Feld | Was hinein gehört |
|---|---|
| `API_SCHLUESSEL` | der öffentliche Schlüssel aus `app/config.js` |
| `DB_HOST` | die Adresse aus Schritt 3, Punkt 4 |
| `DB_PASSWORT` | das Passwort aus Schritt 3, Punkt 3 |
| `DATEI_PASSWORT` | das Passwort aus Schritt 3, Punkt 1 |
| `EMPFAENGER` | die Zeile mit `age1…` aus Schritt 1 |

Speichern mit Strg+O und Eingabe, schließen mit Strg+X.

### 5. Datenschutz-Texte veröffentlichen

Sag Claude: „Veröffentliche die Datenschutz-Texte für die Datensicherung.“ Sie müssen online sein, bevor die erste Sicherung
läuft, denn auch Vorname und E-Mail von Demo-Benutzern sind echte Daten. Die Texte stehen ganz unten.

### 6. Ausprobieren

1. Starte die erste Sicherung: `/opt/staff-solutions/sicherung/sicherung.sh`
2. Am Ende muss „Probe bestanden“, „Gespeichert“ und „Fertig“ dastehen. Bei „FEHLER“ kopierst du die Meldung zu Claude.
   Darin stehen keine Personaldaten: Bei Fehlern der Datenbank zeigt das Skript nur eine Fehlernummer.
3. Prüfe **einmal mit deinem geheimen Schlüssel**, ob sich die Sicherung öffnen lässt. Das machst du am PC und nicht am
   Server (siehe „Eine Sicherung am PC prüfen“).
4. Erst wenn das klappt, schaltest du die tägliche Sicherung ein:

```bash
cp /opt/staff-solutions/sicherung/staff-solutions-sicherung.* /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now staff-solutions-sicherung.timer
```

### 7. Den Wächter einschalten

Eine Sicherung, die still ausfällt, merkt sonst niemand.

1. Lege bei einem Wächter-Dienst wie [healthchecks.io](https://healthchecks.io/) einen Eintrag an: „erwartet alle 1 Tag, Nachfrist 3 Stunden“.
2. Trage die Adresse, die du dort bekommst, als `LEBENSZEICHEN_URL` in die Einstellungen am Server ein.
3. Der Server meldet sich dort nach jeder gelungenen Sicherung. Bleibt die Meldung aus, bekommst du eine Mail. Der Dienst
   sieht nur, **dass** der Server sich gemeldet hat, und dessen Internet-Adresse. Er bekommt keine Personaldaten.

## Im Alltag

- **Einmal im Monat:** Schau am Server mit `ls -lh /var/backups/staff-solutions` nach, ob jeden Tag eine Datei da ist.
- **Zweimal im Jahr:** Prüfe eine Sicherung am PC mit deinem geheimen Schlüssel.
- **Bleibt die Sicherung aus,** löscht der Server keine alten Kopien, damit nie die letzte verschwindet. Behebe die Störung
  darum bald, sonst liegen Daten länger als 30 Tage dort.
- **Verlangt jemand die Löschung seiner Daten,** stehen sie noch bis zu 30 Tage in den Sicherungen. Sag das der Person.
  Schreib in eine Liste nur die Kennung und das Datum der Löschung. Nach einem Zurückspielen muss sie wiederholt werden.
- **Hebt Supabase die Datenbank auf eine neue Hauptversion,** bricht die Sicherung mit einer klaren Meldung ab. Claude passt
  dann `POSTGRES_ABBILD` in `sicherung/gemeinsam.sh` an.

## Eine Sicherung am PC prüfen

**Einmalig vorbereiten:**

1. Öffne PowerShell und gib `wsl --install` ein. Das installiert Ubuntu für Windows. Danach den PC neu starten.
2. Installiere [Docker Desktop](https://www.docker.com/products/docker-desktop/). Schalte dort unter
   **Settings → Resources → WSL integration** Ubuntu ein.
3. Öffne Ubuntu im Startmenü und gib ein:

```bash
sudo apt update && sudo apt install -y age jq curl git
git clone https://github.com/MansurKhaydayev/staff-solutions ~/staff-solutions
mkdir -p -m 700 ~/sicherung-privat
```

**Prüfen:** Kopiere deine Schlüsseldatei nach `~/sicherung-privat`. Die zweite Zeile holt die Sicherung vom Server; ersetze
`SERVER` durch dessen Adresse und nimm den Namen einer vorhandenen Sicherung.

```bash
cd ~/sicherung-privat
scp root@SERVER:/var/backups/staff-solutions/staff-solutions-2027-01-15-023412.tar.age .
~/staff-solutions/sicherung/wiederherstellen.sh pruefen staff-solutions-2027-01-15-023412.tar.age sicherungs-schluessel.txt
```

Fragt der Befehl nach einem Passwort oder lehnt er ab, liegt dein SSH-Schlüssel nur unter Windows. Claude hilft dir dann.
Stürzt der PC während der Prüfung ab, lösche in Ubuntu die Reste: `rm -rf /tmp/.arbeit.*`

Lösche danach die Schlüsseldatei wieder aus diesem Ordner. Die Prüfung ändert nichts an Supabase. Am Ende muss „In Ordnung“ dastehen.

## Der Ernstfall: Daten zurückspielen

Mach das nicht allein, sondern ruf Claude dazu. Eingespielt wird immer in ein **neues, leeres** Supabase-Projekt. Das alte
bleibt unberührt. Ist im Ziel schon etwas, bricht das Skript ab.

1. Lege in Supabase ein neues Projekt an: Region **Irland (eu-west-1)**, dieselbe Postgres-Hauptversion. Hake die Einstellung
   für automatischen Zeilenschutz („automatic RLS“) **nicht** an, falls sie angeboten wird. Unsere Regeln stecken in der Sicherung.
2. Schreib die Zugangsdaten des neuen Projekts in eine Datei `neu.env`, im Ordner `~/sicherung-privat`:

   ```bash
   NEU_API_URL='https://NEUES-PROJEKT.supabase.co'
   NEU_GEHEIMSCHLUESSEL='…'          # Project Settings → API Keys → service_role
   DB_HOST='….pooler.supabase.com'   # Connect → Session pooler
   DB_BENUTZER='postgres.NEUES-PROJEKT'
   DB_PASSWORT='…'
   DB_ZERTIFIKAT='supabase.crt'      # wie in Schritt 3, Punkt 5, aus dem neuen Projekt
   ```
3. Starte im Ordner `~/sicherung-privat`:
   `~/staff-solutions/sicherung/wiederherstellen.sh einspielen SICHERUNG.tar.age sicherungs-schluessel.txt neu.env`
4. Lösche `neu.env` danach wieder. Bricht das Einspielen mittendrin ab, lösche das neue Projekt und beginne mit einem frischen.

### Nach dem Einspielen

Das erledigt Claude mit dir, bevor sich wieder jemand anmeldet:

1. **Löschungen nachziehen:** alles aus der Löschliste, was seit dem Tag der Sicherung gelöscht wurde. Zugänge, die seither
   gesperrt wurden, wieder sperren.
2. **Geheimen Wert für das Aufräumen der Demos** neu anlegen (SQL Editor):
   `select vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'demo_aufraeumen');`
3. **Edge Functions** `mappe`, `analyse` und `demo` hochladen und ihre Geheimnisse eintragen (Handbuch 8 und 11d).
4. **Adresse und Schlüssel** des neuen Projekts eintragen in `app/config.js`, `netlify.toml` und `supabase/config.toml`.
5. **Zeitpläne:** Das Skript legt die Datei `zeitplaene.sql` ab. Darin die alte Projekt-Kennung durch die neue ersetzen
   und die Datei dann im SQL Editor ausführen. Erst danach löscht die stündliche Aufräumung abgelaufene Demos.
6. **Anmeldung:** Passwort-Regeln und Mail-Einstellungen wie in `docs/mail-versand-einrichten.md`.
7. **Datensicherung** auf das neue Projekt umstellen (Schritt 3 und 4 oben; den Benutzer gibt es schon).
   In den Einstellungen am Server auch `API_URL`, `DB_BENUTZER` und das Zertifikat ändern.
8. **Prüfen:** anmelden, eine Akte und ein PDF öffnen, eine Test-Unterschrift machen.

Waren Personaldaten verloren oder in fremden Händen, kann eine Meldung an die Datenschutzbehörde binnen 72 Stunden nötig
sein (Art. 33 DSGVO). Hol dir dann sofort Rat bei einer Fachperson.

## Für Entwickler

| Datei | Aufgabe |
|---|---|
| `sicherung/sicherung.sh` | tägliche Sicherung |
| `sicherung/wiederherstellen.sh` | Sicherung prüfen oder in ein leeres Projekt einspielen |
| `sicherung/gemeinsam.sh` | gemeinsame Teile: Wegwerf-Datenbank, Vergleich, Reihenfolge beim Zurückspielen |
| `sicherung/lesezugang.sql` | Nur-Lese-Zugänge; bewusst keine Migration |
| `sicherung/staff-solutions-sicherung.service`, `.timer` | Zeitplan am Server |
| `tests/sicherung/lauf.sh` | Test von Anfang bis Ende mit nachgebautem Supabase (Docker, etwa zwei Minuten) |

- Eigene Bereiche (`app`, `public`, neue) kommen automatisch mit. Aus den Supabase-Bereichen kommen nur die Tabellen in
  `PLATTFORM_TABELLEN`, dazu die Regeln für `storage.objects`, die `pgrst.`-Einstellungen und die Zeitpläne.
  Eigene Auslöser auf `auth`- oder `storage`-Tabellen gibt es derzeit nicht; sie müssten in `sicherung.sh` ergänzt werden.
- Alle Auszüge sehen denselben Zeitpunkt (`pg_export_snapshot`). Verglichen werden Inhalt jeder Tabelle, Funktionen,
  Zugriffsregeln und Rechte.
- Vor dem Zurückspielen werden die Supabase-Voreinstellungen für Rechte zurückgenommen. Sonst hätten `anon` und
  `authenticated` danach mehr Rechte als vorher.

## Datenschutz-Texte (erst beim Einschalten veröffentlichen)

Entwurf der Rolle `recht-datenschutz` vom 26.12.2026, ersetzt keine Rechtsberatung.

`app/datenschutz.html`, Abschnitt 4, an „Speicherdauer“ anhängen:

> In verschlüsselten Sicherungskopien können Ihre Daten nach dieser Löschung noch bis zu 30 Tage enthalten sein. Danach
> werden auch die Sicherungskopien automatisch gelöscht. Wir verwenden sie nur, um das System nach einem Ausfall
> wiederherzustellen. Bereits gelöschte Daten löschen wir dabei erneut. Rechtsgrundlage ist Art. 6 Abs. 1 lit. f DSGVO;
> unser berechtigtes Interesse ist der Schutz vor Datenverlust.

Abschnitt 7, neuer Punkt in der Liste der Empfänger:

> Hetzner Online GmbH (Deutschland) als Auftragsverarbeiter. Auf einem Server in [Standort] werden Sicherungskopien
> erstellt, geprüft, verschlüsselt und nur verschlüsselt gespeichert. Grundlage ist ein Vertrag nach Art. 28 DSGVO.

Gleichzeitig anpassen: die Stellen in `app/index.html`, die versprechen, dass nach Ablauf der Demo alles gelöscht wird, und
der Textbaustein „Speicherdauer“ in `docs/mail-versand-einrichten.md`.

Verzeichnis der Verarbeitungstätigkeiten:

> Datensicherung | Zweck: Wiederherstellung nach einem Ausfall | Betroffene: Demo-Nutzer | Daten: Vorname, E-Mail,
> Passwort-Hash, Firmenname, Inhalte | Rechtsgrundlage: Art. 6 Abs. 1 lit. f DSGVO | Empfänger: Supabase, Hetzner |
> Drittland: Hetzner keines, Supabase laut Vertrag prüfen | Löschung: 30 Tage | Schutz: Verschlüsselung, geheimer
> Schlüssel nicht am Server, Lesezugang, tägliche Rückspiel-Probe

Für Kundenfirmen braucht es zusätzlich einen Eintrag als Auftragsverarbeiter (Art. 30 Abs. 2 DSGVO), und Hetzner muss in
deren Vertrag als weiterer Auftragsverarbeiter stehen.

## Quellen

Geprüft am 26.12.2026:
[Supabase: Sicherungen](https://supabase.com/docs/guides/platform/backups),
[Supabase: Sichern und Wiederherstellen](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore),
[Hetzner Cloud](https://www.hetzner.com/cloud/),
[Hetzner: Datenschutz und AVV](https://docs.hetzner.com/de/general/company-and-policy/data-protection-at-hetzner/),
[GitHub: Verträge](https://www.github.com/customer-terms),
[§ 4 DSG](https://www.ris.bka.gv.at/Dokumente/Bundesnormen/NOR40212006/NOR40212006.html).
