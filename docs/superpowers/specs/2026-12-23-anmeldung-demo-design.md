# Anmeldung und Demo-Zugang professionell machen (23.12.2026)

## Warum
Mansur hat beim Ausprobieren gefunden: Das Demo-Fenster schließt beim Markieren mit der Maus, erfundene
E-Mail-Adressen werden angenommen und nie bestätigt, schwache Passwörter gehen durch, das Passwort lässt sich
nicht ansehen und nicht zurücksetzen. Das wirkt unprofessionell und ist unsicher.

## Wege, die verglichen wurden
1. **Mail-Versand über Supabase Auth mit eigenem SMTP-Dienst (gewählt).** Ein Dienst für alle Mails, Links und
   Begrenzung kommen fertig von Supabase, kein geheimer Schlüssel im Code.
2. Mails selbst aus der Edge Function verschicken: mehr eigener Code, eigener Schlüssel, Sicherheit selbst bauen.
3. Nur strengere Prüfung ohne Mail: beweist nicht, dass die Adresse der Person gehört.

## Ein Schalter für den Mail-Versand
Supabase verschickt ohne eigenen SMTP-Dienst nur an Team-Adressen. Damit die Demo bis dahin weiterläuft, gibt es genau
einen Schalter: das Geheimnis `MAIL_VERSAND` der Edge Function `demo` (`an` = eingeschaltet, sonst aus).
- `demo` mit `{"aktion":"status"}` antwortet `{ "mail": true|false }`.
- **Aus:** Demo entsteht sofort wie bisher (mit neuer Passwort- und Domain-Prüfung). „Passwort vergessen“ sagt ehrlich,
  dass das Zurücksetzen per Mail noch nicht eingeschaltet ist, und verweist auf das Personalbüro (Demo: neu anlegen).
- **An:** Ablauf unten.

## Demo-Fenster (index.html)
- Schließt nur über X, „Abbrechen“ und Esc, nie durch Klick oder Markieren daneben. Eingaben bleiben erhalten.
- Passwortfeld mit Auge und sichtbaren Regeln. Knopf bleibt „Demo-Firma anlegen“.

## Passwort-Regeln (gleich in Browser und Edge Function, Test vergleicht beide)
Mindestens 10 Zeichen (höchstens 72 Bytes), Buchstaben **und** Ziffern, kein häufiges Passwort (kleine Sperrliste,
auch mit angehängten Ziffern, z. B. „passwort123“; keine reinen Wiederholungen), nicht die eigene E-Mail oder der Vorname als
Kern. Regeln stehen mit Häkchen und Text unter dem Feld und ändern sich beim Tippen. Gelten für neue Passwörter, nicht beim Anmelden.

## E-Mail-Prüfung
Server prüft die Form streng und ob die Domain Mails empfangen kann: DNS-Anfrage (DoH, RFC 8484) an
`https://dns10.quad9.net/dns-query` (Schweiz, Angemessenheitsbeschluss), nur der Teil nach dem @. Ablehnen nur bei
„Domain gibt es nicht“, Null-MX oder weder MX noch A/AAAA. Antwortet der Dienst nicht (3 s), durchlassen.
Läuft nach der Rechenaufgabe und vor dem Reservieren des Platzes.

## Bestätigung (Schalter an)
1. `demo` legt den Zugang unbestätigt an (`email_confirm: false`, `user_metadata` vorname und firma,
   `app_metadata.demo`) und löst die Mail über `POST /auth/v1/resend` `{type:"signup", email}` aus. Antwort
   `{ ok: true, bestaetigung: true }`. Gibt es die Adresse schon bestätigt: gleiche Antwort, keine Mail.
   Gibt es sie unbestätigt als Demo: alten Zugang löschen (`demo_unbestaetigt_loeschen`, Migration 052) und neu anlegen.
   Schlägt der Mail-Versand fehl: Zugang wieder löschen, verständliche Meldung.
2. Browser zeigt „Schau in dein Postfach“ mit Adresse, Spam-Hinweis, „Mail erneut senden“ (60 s Pause, gezählt),
   „Andere E-Mail-Adresse verwenden“, Hinweis auf „Passwort vergessen“ für alle, die schon einen Zugang haben.
3. Link in der Mail: `{{ .SiteURL }}/app.html#bestaetigen={{ .TokenHash }}`. Seite mit Knopf „E-Mail bestätigen“
   (Mail-Scanner verbrauchen den Link sonst). Knopf → `POST /auth/v1/verify` `{type:"email", token_hash}` → angemeldet.
4. Angemeldet, kein Profil, `app_metadata.demo` → App ruft `demo` `{"aktion":"starten"}` mit dem eigenen Token auf.
   Die Funktion fragt `GET /auth/v1/user`, verlangt `email_confirmed_at` und `app_metadata.demo === true` und legt die Firma an
   (7 Tage ab hier). Gibt es sie schon: ok. Bricht das ab, klappt es bei der nächsten Anmeldung.
5. Unbestätigte Zugänge löscht `demo_reste_loeschen` nach einem Tag (gibt es schon).
6. Anmeldung mit unbestätigter Adresse: „Bitte bestätige zuerst deine E-Mail-Adresse“ mit „Mail erneut senden“.

## Passwort zurücksetzen (alle Zugänge)
- „Passwort vergessen?“ unter dem Passwortfeld, E-Mail wird übernommen → `POST /auth/v1/recover`. Antwort immer gleich:
  „Wenn es zu dieser Adresse einen Zugang gibt, bekommst du gleich eine Mail.“
- Link `{{ .SiteURL }}/app.html#passwort={{ .TokenHash }}` → „Neues Passwort“ mit Auge und Regeln. Erst beim Speichern
  wird der Link eingelöst (`verify` `{type:"recovery"}`), dann `PUT /auth/v1/user`, dann `logout?scope=global`, zurück zur Anmeldung
  mit „Dein Passwort ist geändert …“. Lehnt Supabase das Passwort ab, kann man es ohne neuen Link noch einmal versuchen.
- Abgelaufener oder benutzter Link: eigene Ansicht mit „Neuen Link anfordern“.
- Der Schlüssel verschwindet sofort aus der Adresszeile und landet in keinem Protokoll (Teil nach dem #).

## Nicht dabei
Zweite Stufe bei der Anmeldung, Passwort ändern im Programm, Abgleich mit geleakten Passwörtern (Pro-Tarif),
Umbau der Startseite (Empfehlung liegt vor, Mansur entscheidet).
