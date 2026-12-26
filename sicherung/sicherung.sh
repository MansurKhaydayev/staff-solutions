#!/usr/bin/env bash
# Tägliche Datensicherung für Staff-Solutions. Anleitung: docs/datensicherung.md
#
# 1. holt die ganze Datenbank und alle Dateien der Personalakten (nur lesend),
# 2. spielt sie zur Probe in eine Wegwerf-Datenbank zurück und vergleicht jede Tabelle,
# 3. verschlüsselt alles und legt EINE Datei ab,
# 4. löscht Sicherungen, die älter als AUFBEWAHREN_TAGE sind.
#
# Aufruf: sicherung/sicherung.sh [EINSTELLUNGEN]   (Voreinstellung: /etc/staff-solutions/sicherung.env)
# In den Meldungen stehen nie Personaldaten.
# shellcheck disable=SC1111,SC2153
set -euo pipefail
cd "$(dirname "$0")"
# shellcheck source=sicherung/gemeinsam.sh
. ./gemeinsam.sh

EINSTELLUNGEN="${1:-/etc/staff-solutions/sicherung.env}"
[ -r "$EINSTELLUNGEN" ] || abbruch "Die Einstellungen „$EINSTELLUNGEN“ fehlen oder sind nicht lesbar."
# shellcheck disable=SC1090
. "$EINSTELLUNGEN"
for w in API_URL API_SCHLUESSEL DB_HOST DB_BENUTZER DB_PASSWORT DATEI_EMAIL DATEI_PASSWORT EMPFAENGER ZIEL; do
  [ -n "${!w:-}" ] || abbruch "In den Einstellungen fehlt „$w“."
done
AUFBEWAHREN_TAGE="${AUFBEWAHREN_TAGE:-30}"
[[ "$AUFBEWAHREN_TAGE" =~ ^[1-9][0-9]*$ ]] || abbruch "AUFBEWAHREN_TAGE muss eine ganze Zahl ab 1 sein."
brauche docker age curl jq tar sha256sum flock

umask 077
mkdir -p "$ZIEL"
exec 9> "$ZIEL/.sperre"
flock -n 9 || abbruch "Es läuft schon eine Sicherung."
reste_loeschen "$ZIEL"
vorbereiten "$ZIEL"
INHALT="$ARBEIT/inhalt"
mkdir -p "$INHALT/dateien"

melde "Sicherung beginnt."
PROBE_ART=sicherung probe_starten
zertifikat_laden

# --- 1. Datenbank -----------------------------------------------------------------------------------------
# Eine offene Verbindung hält einen festen Zeitpunkt fest. Alle Auszüge sehen genau diesen Stand, auch wenn
# währenddessen jemand arbeitet.
coproc HALTER { fern psql -X -q -At -v ON_ERROR_STOP=1 2> "$ARBEIT/halter.log"; }
halter_ein="${HALTER[1]}"; halter_aus="${HALTER[0]}"; halter_pid="$HALTER_PID"
echo "begin isolation level repeatable read read only; select pg_export_snapshot();" >&"$halter_ein"
stand=""
read -r -t 60 stand <&"$halter_aus" || true
if [ -z "$stand" ]; then
  cat "$ARBEIT/halter.log" >&2
  abbruch "Keine Verbindung zur Live-Datenbank. Host, Benutzer oder Passwort prüfen; ist das Projekt pausiert?"
fi

# Abfrage im festgehaltenen Zeitpunkt
abfrage() {
  { echo "begin isolation level repeatable read read only; set transaction snapshot '$stand';"; cat; echo "commit;"; } \
    | fern psql -X -q -At -v ON_ERROR_STOP=1
}

haupt_live="$(fern psql -X -At -c "select current_setting('server_version_num')::int / 10000" < /dev/null)"
haupt_probe="$(probe_sql -c "select current_setting('server_version_num')::int / 10000" < /dev/null)"
[ "$haupt_live" = "$haupt_probe" ] \
  || abbruch "Supabase läuft mit Postgres $haupt_live, die Probe mit $haupt_probe. POSTGRES_ABBILD in gemeinsam.sh anpassen."

bereiche="$(abfrage <<SQL
select quote_ident(nspname) from pg_namespace where nspname not in ($SUPABASE_BEREICHE) and nspname not like 'pg\_%' order by 1;
SQL
)"
grep -qx app <<< "$bereiche" || abbruch "Der Bereich „app“ fehlt in der Live-Datenbank. Falsches Projekt?"
nimm=(); while read -r b; do nimm+=(-n "$b"); done <<< "$bereiche"
fern pg_dump -Fc --snapshot="$stand" "${nimm[@]}" > "$INHALT/app.dump" < /dev/null

plattform="$(abfrage <<SQL
select quote_ident(n.nspname) || '.' || quote_ident(c.relname) from pg_class c join pg_namespace n on n.oid = c.relnamespace
where c.relkind = 'r' and n.nspname || '.' || c.relname in ($PLATTFORM_TABELLEN) order by 1;
SQL
)"
nimm=(); while read -r t; do nimm+=(-t "$t"); done <<< "$plattform"
fern pg_dump -Fc --no-acl --snapshot="$stand" "${nimm[@]}" > "$INHALT/plattform.dump" < /dev/null

# Was pg_dump aus den Supabase-eigenen Bereichen nicht mitnimmt
abfrage > "$INHALT/erweiterungen.sql" <<'SQL'
select format('create extension if not exists %I with schema %I;', e.extname, n.nspname)
from pg_extension e join pg_namespace n on n.oid = e.extnamespace
where e.extname not in ('plpgsql', 'pg_cron', 'supabase_vault', 'pg_graphql') order by 1;
select 'create extension if not exists pg_cron;' from pg_extension where extname = 'pg_cron';
SQL
abfrage > "$INHALT/dateiregeln.sql" <<'SQL'
select format('drop policy if exists %1$I on %2$I.%3$I; create policy %1$I on %2$I.%3$I as %4$s for %5$s to %6$s%7$s%8$s;',
  policyname, schemaname, tablename, permissive, cmd, (select string_agg(quote_ident(r), ', ') from unnest(roles) r),
  ' using (' || qual || ')', ' with check (' || with_check || ')')
from pg_policies where (schemaname, tablename) = ('storage', 'objects') order by policyname;
SQL
abfrage > "$INHALT/einstellungen.sql" <<'SQL'
select format('alter role authenticator set %s = %L;', split_part(e, '=', 1), substr(e, strpos(e, '=') + 1))
from pg_roles, unnest(rolconfig) e where rolname = 'authenticator' and e like 'pgrst.%' order by 1;
SQL
abfrage > "$INHALT/zeitplaene.sql" <<'SQL'
select exists (select 1 from pg_extension where extname = 'pg_cron') as zeitplaene \gset
\if :zeitplaene
select format('select cron.schedule(%L, %L, %L);', jobname, schedule, command) from cron.job where active and jobname is not null order by jobname;
\endif
SQL

# Nur für die Probe: eigene Datentypen und Hilfsfunktionen, die die Supabase-Tabellen und unsere Regeln brauchen
abfrage > "$INHALT/plattform_vorbau.sql" <<'SQL'
select 'set check_function_bodies = off;';
select format('create type %I.%I as enum (%s);', n.nspname, t.typname, string_agg(quote_literal(e.enumlabel), ', ' order by e.enumsortorder))
from pg_type t join pg_namespace n on n.oid = t.typnamespace join pg_enum e on e.enumtypid = t.oid
where n.nspname in ('auth', 'storage') group by n.nspname, t.typname order by n.nspname, t.typname;
select pg_get_functiondef(p.oid) || ';' from pg_proc p join pg_namespace n on n.oid = p.pronamespace
join pg_language l on l.oid = p.prolang
where (n.nspname = 'auth' and p.proname in ('uid', 'role', 'jwt', 'email')
    or n.nspname = 'storage' and p.proname in ('foldername', 'filename', 'extension')) and l.lanname in ('sql', 'plpgsql');
SQL
abfrage > "$INHALT/plattform_schluessel.sql" <<SQL
select format('alter table %s add constraint %I %s;', k.conrelid::regclass, k.conname, pg_get_constraintdef(k.oid))
from pg_constraint k join pg_class c on c.oid = k.conrelid join pg_namespace n on n.oid = c.relnamespace
where k.contype in ('p', 'u') and n.nspname || '.' || c.relname in ($PLATTFORM_TABELLEN) order by k.contype, 1;
SQL
abfrage > "$INHALT/plattform_vergleich.sql" <<SQL
select format('select %L, count(*), coalesce(sum(hashtextextended(row(%s)::text, 0)::numeric), 0) from %I.%I;',
  n.nspname || '.' || c.relname, string_agg(quote_ident(a.attname), ', ' order by a.attname collate "C"), n.nspname, c.relname)
from pg_class c join pg_namespace n on n.oid = c.relnamespace
join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
where c.relkind = 'r' and n.nspname || '.' || c.relname in ($PLATTFORM_TABELLEN) group by n.nspname, c.relname;
SQL
inhalt_abfrage "$INHALT" | abfrage | LC_ALL=C sort > "$INHALT/inhalt.txt"
abfrage > "$ARBEIT/dateiliste.jsonl" <<'SQL'
select json_build_object('b', bucket_id, 'n', name, 'g', (metadata->>'size')::bigint) from storage.objects
where metadata is not null order by bucket_id, name;
SQL
ausgelassen="$(abfrage <<'SQL'
select exists (select 1 from pg_extension where extname = 'pg_cron') as zeitplaene \gset
select count(*) from storage.objects where metadata is null;
\if :zeitplaene
select count(*) from cron.job where jobname is null or not active;
\else
select 0;
\endif
SQL
)"
[ "$ausgelassen" = $'0\n0' ] \
  || melde "Hinweis: nicht gesichert wurden Dateieinträge ohne Inhalt und Zeitpläne, die aus sind oder keinen Namen haben: $(xargs <<< "$ausgelassen")"
echo "rollback;" >&"$halter_ein"
exec {halter_ein}>&-
wait "$halter_pid" || true
melde "Datenbank geholt."

# --- 2. Dateien der Personalakten --------------------------------------------------------------------------
# Eigener Zugang, der nur lesen darf. Schlüssel gehen über Dateien, damit sie in keiner Prozessliste stehen.
E="$DATEI_EMAIL" P="$DATEI_PASSWORT" jq -n '{email: env.E, password: env.P}' > "$ARBEIT/anmeldung.json"
anmelden() {
  printf 'apikey: %s\n' "$API_SCHLUESSEL" > "$ARBEIT/kopf"
  curl -fsS --retry 3 -m 60 -H @"$ARBEIT/kopf" -H 'Content-Type: application/json' --data @"$ARBEIT/anmeldung.json" \
    "$API_URL/auth/v1/token?grant_type=password" > "$ARBEIT/sitzung.json" \
    || abbruch "Die Anmeldung für die Dateien ist gescheitert (DATEI_EMAIL, DATEI_PASSWORT)."
  jq -er '"Authorization: Bearer " + .access_token' "$ARBEIT/sitzung.json" >> "$ARBEIT/kopf" \
    || abbruch "Die Anmeldung für die Dateien hat keinen Zugang geliefert."
  angemeldet_seit=$SECONDS
}
anmelden

anzahl=0; weg=0
: > "$INHALT/dateien.jsonl"
while IFS= read -r zeile; do
  # Eine Anmeldung gilt bei Supabase eine Stunde
  [ $((SECONDS - angemeldet_seit)) -lt 1800 ] || anmelden
  bucket="$(jq -r .b <<< "$zeile")"; name="$(jq -r .n <<< "$zeile")"; groesse="$(jq -r .g <<< "$zeile")"
  # Abgelegt wird unter einer laufenden Nummer: Namen aus der Datenbank bestimmen nie einen Pfad auf diesem Rechner.
  nummer=$((anzahl + 1)); ziel="$INHALT/dateien/$nummer"
  if curl -fsS --retry 3 -m 300 -H @"$ARBEIT/kopf" -o "$ziel" \
       "$API_URL/storage/v1/object/authenticated/$(pfad_url "$bucket")/$(pfad_url "$name")" 2> "$ARBEIT/curl.log"; then
    [ "$(stat -c %s "$ziel")" = "$groesse" ] || abbruch "Datei Nr. $nummer ist unvollständig angekommen."
    anzahl=$nummer
    jq -c --arg nr "$nummer" --arg s "$(sha256sum < "$ziel" | cut -d' ' -f1)" '. + {nr: $nr, sha256: $s}' <<< "$zeile" >> "$INHALT/dateien.jsonl"
  else
    rm -f "$ziel"
    # Wurde sie inzwischen gelöscht (z. B. eine abgelaufene Demo), ist das in Ordnung. Sonst ist es ein Fehler.
    noch_da="$(printf "select count(*) from storage.objects where bucket_id = :'b' and name = :'n';\n" \
      | fern psql -X -At -v ON_ERROR_STOP=1 -v b="$bucket" -v n="$name")"
    [ "$noch_da" = 0 ] || abbruch "Datei Nr. $nummer lässt sich nicht herunterladen. Darf der Datei-Zugang lesen?"
    weg=$((weg + 1))
  fi
done < "$ARBEIT/dateiliste.jsonl"
melde "$anzahl Dateien geholt$([ "$weg" = 0 ] || echo ", $weg inzwischen gelöscht")."

# --- 3. Probe: zurückspielen und vergleichen ----------------------------------------------------------------
probe_rueckspielen "$INHALT"
melde "Probe bestanden: $(wc -l < "$INHALT/inhalt.txt") Vergleiche, alle gleich."

# --- 4. Verschlüsseln und ablegen ---------------------------------------------------------------------------
(cd "$INHALT" && find . -type f ! -name pruefsummen.txt -print0 | sort -z | xargs -0 sha256sum) > "$ARBEIT/pruefsummen.txt"
mv "$ARBEIT/pruefsummen.txt" "$INHALT/pruefsummen.txt"
printf '%s\n' "$EMPFAENGER" | tr ' ' '\n' | grep . > "$ARBEIT/empfaenger"
datei="staff-solutions-$(date +%Y-%m-%d-%H%M%S).tar.age"
tar -C "$INHALT" -cf - . | age -R "$ARBEIT/empfaenger" -o "$ZIEL/.$datei.teil"
mv "$ZIEL/.$datei.teil" "$ZIEL/$datei"
melde "Gespeichert: $ZIEL/$datei ($(du -h "$ZIEL/$datei" | cut -f1))"

# --- 5. Alte Sicherungen löschen ----------------------------------------------------------------------------
# Erst nach einer gelungenen Sicherung. So löscht eine Störung nie die letzte brauchbare Kopie.
find "$ZIEL" -maxdepth 1 -type f -name 'staff-solutions-*.tar.age' \
  -mmin +$((AUFBEWAHREN_TAGE * 1440 - 60)) -delete

# Lebenszeichen: Bleibt es aus, schickt der Wächter-Dienst eine Mail (enthält keine Daten).
if [ -n "${LEBENSZEICHEN_URL:-}" ]; then
  curl -fsS --retry 3 -m 30 -o /dev/null "$LEBENSZEICHEN_URL" || melde "Hinweis: Das Lebenszeichen ließ sich nicht senden."
fi
melde "Fertig."
