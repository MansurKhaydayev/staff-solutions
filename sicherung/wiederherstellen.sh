#!/usr/bin/env bash
# Eine Sicherung prüfen oder zurückspielen. Anleitung: docs/datensicherung.md
#
#   sicherung/wiederherstellen.sh pruefen  SICHERUNG.tar.age SCHLUESSELDATEI
#       Entschlüsselt, spielt in eine Wegwerf-Datenbank zurück und vergleicht. Ändert sonst nichts.
#
#   sicherung/wiederherstellen.sh einspielen SICHERUNG.tar.age SCHLUESSELDATEI EINSTELLUNGEN
#       Spielt in ein NEUES, LEERES Supabase-Projekt ein. Ist dort schon etwas, bricht es ab.
#       EINSTELLUNGEN enthält NEU_API_URL, NEU_GEHEIMSCHLUESSEL, DB_HOST, DB_BENUTZER, DB_PASSWORT, DB_ZERTIFIKAT.
# shellcheck disable=SC1111,SC2153
set -euo pipefail
hier="$(cd "$(dirname "$0")" && pwd)"
# shellcheck source=sicherung/gemeinsam.sh
. "$hier/gemeinsam.sh"

art="${1:-}"; sicherung="${2:-}"; schluessel="${3:-}"
case "$art" in pruefen|einspielen) ;; *) sed -n '4,9s/^# \{0,1\}//p' "$0"; exit 2 ;; esac
[ -r "$sicherung" ] || abbruch "Die Sicherung „$sicherung“ fehlt."
[ -r "$schluessel" ] || abbruch "Die Schlüsseldatei „$schluessel“ fehlt."
brauche docker age curl jq tar sha256sum
if [ "$art" = einspielen ]; then
  [ -r "${4:-}" ] || abbruch "Die Einstellungen für das neue Projekt fehlen."
  # shellcheck disable=SC1090
  . "$4"
  for w in NEU_API_URL NEU_GEHEIMSCHLUESSEL DB_HOST DB_BENUTZER DB_PASSWORT; do
    [ -n "${!w:-}" ] || abbruch "In den Einstellungen fehlt „$w“."
  done
fi

vorbereiten "${TMPDIR:-/tmp}"
INHALT="$ARBEIT/inhalt"; mkdir "$INHALT"
age -d -i "$schluessel" -o "$ARBEIT/sicherung.tar" "$sicherung" || abbruch "Entschlüsseln gescheitert. Passt der Schlüssel zur Sicherung?"
tar -C "$INHALT" -xf "$ARBEIT/sicherung.tar"
rm "$ARBEIT/sicherung.tar"
(cd "$INHALT" && sha256sum --quiet -c pruefsummen.txt) || abbruch "Die Sicherung ist beschädigt."
melde "Entschlüsselt und unbeschädigt."
probe_starten

if [ "$art" = pruefen ]; then
  probe_rueckspielen "$INHALT"
  melde "In Ordnung: $(wc -l < "$INHALT/inhalt.txt") Vergleiche gleich, $(wc -l < "$INHALT/dateien.jsonl") Dateien vorhanden."
  exit 0
fi

# --- Einspielen in ein neues Projekt ------------------------------------------------------------------------
zertifikat_laden
leer="$(fern psql -X -At -v ON_ERROR_STOP=1 <<'SQL'
select (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname in ('public', 'app') and c.relkind in ('r', 'v'))
     + (select count(*) from auth.users) + (select count(*) from storage.buckets);
SQL
)" || abbruch "Keine Verbindung zum neuen Projekt."
[ "$leer" = 0 ] || abbruch "Das Ziel ist nicht leer. Es wird nur in ein neues, leeres Projekt eingespielt."

fern psql -X -q -v ON_ERROR_STOP=1 < "$INHALT/erweiterungen.sql" > /dev/null
rueckspiel_sql "$INHALT" > "$ARBEIT/rueckspiel.sql"
fern psql -X -q -v ON_ERROR_STOP=1 < "$ARBEIT/rueckspiel.sql" > /dev/null \
  || abbruch "Das Einspielen ist gescheitert. Das neue Projekt ist unverändert leer."
fern psql -X -q -v ON_ERROR_STOP=1 < "$INHALT/einstellungen.sql" > /dev/null
# Der Schnittstelle von Supabase sagen, dass es neue Tabellen und Einstellungen gibt (sonst greift die Demo-Sperre nicht)
fern psql -X -q -v ON_ERROR_STOP=1 -c "notify pgrst, 'reload config'" -c "notify pgrst, 'reload schema'" < /dev/null
inhalt_abfrage "$INHALT" | fern psql -X -q -At -v ON_ERROR_STOP=1 | LC_ALL=C sort > "$ARBEIT/inhalt_neu.txt"
# Tabellen und Bestand müssen gleich sein. (Die Dateiliste ändert sich beim Hochladen und wird darum jetzt verglichen.)
if ! diff "$INHALT/inhalt.txt" "$ARBEIT/inhalt_neu.txt" > "$ARBEIT/unterschied.txt"; then
  cut -d'|' -f1,2 "$ARBEIT/unterschied.txt" >&2
  abbruch "Das neue Projekt stimmt nicht mit der Sicherung überein. Nicht verwenden: löschen und mit einem neuen beginnen."
fi
melde "Datenbank eingespielt und verglichen."

printf 'apikey: %s\nAuthorization: Bearer %s\n' "$NEU_GEHEIMSCHLUESSEL" "$NEU_GEHEIMSCHLUESSEL" > "$ARBEIT/kopf"
anzahl=0
while IFS= read -r zeile; do
  bucket="$(jq -r .b <<< "$zeile")"; name="$(jq -r .n <<< "$zeile")"; nr="$(jq -r .nr <<< "$zeile")"
  adresse="$NEU_API_URL/storage/v1/object"; pfad="$(pfad_url "$bucket")/$(pfad_url "$name")"
  art_datei="$(printf "select coalesce(metadata->>'mimetype', 'application/octet-stream') from storage.objects where bucket_id = :'b' and name = :'n';\n" \
    | fern psql -X -At -v ON_ERROR_STOP=1 -v b="$bucket" -v n="$name")"
  curl -fsS --retry 3 -m 300 -o /dev/null -X POST -H @"$ARBEIT/kopf" -H "Content-Type: $art_datei" -H 'x-upsert: true' \
    --data-binary @"$INHALT/dateien/$nr" "$adresse/$pfad" || abbruch "Datei Nr. $nr lässt sich nicht hochladen."
  soll="$(jq -r .sha256 <<< "$zeile")"
  ist="$(curl -fsS --retry 3 -m 300 -H @"$ARBEIT/kopf" "$adresse/authenticated/$pfad" | sha256sum | cut -d' ' -f1)"
  [ "$soll" = "$ist" ] || abbruch "Datei Nr. $nr ist im neuen Projekt nicht gleich."
  anzahl=$((anzahl + 1))
done < "$INHALT/dateien.jsonl"
melde "$anzahl Dateien hochgeladen und verglichen."

cp "$INHALT/zeitplaene.sql" "$PWD/zeitplaene.sql"
melde "Fertig. Noch von Hand (docs/datensicherung.md, „Nach dem Einspielen“): Löschungen nachziehen, Schlüssel anlegen,"
melde "Edge Functions hochladen, Adresse in app/config.js und Zeitpläne ($PWD/zeitplaene.sql, zeigen noch auf das alte Projekt)."
