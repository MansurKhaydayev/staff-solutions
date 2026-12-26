# shellcheck shell=bash disable=SC1111,SC2034
# Gemeinsame Teile von sicherung.sh und wiederherstellen.sh (wird nur eingebunden, nicht direkt gestartet).
# Alle Datenbank-Werkzeuge laufen in einer Wegwerf-Datenbank (Docker). Auf dem Rechner selbst braucht es nur
# docker, age, curl und jq.

# Dieselbe Datenbank-Software wie bei Supabase, auf eine genaue Fassung festgelegt.
# Muss dieselbe Hauptversion haben wie die Live-Datenbank (derzeit 17).
POSTGRES_ABBILD="${POSTGRES_ABBILD:-supabase/postgres:17.6.1.063@sha256:178f0976b54a39237096bfa310c1a352dbc82fb1b08dda45cdb8acb5d40c1426}"

# Bereiche, die Supabase selbst verwaltet. Sie gehören nicht in unsere Sicherung; was wir daraus brauchen
# (Zugänge, Dateiliste), steht in PLATTFORM_TABELLEN. Jeder andere Bereich wird automatisch mitgesichert.
SUPABASE_BEREICHE="'auth','storage','extensions','graphql','graphql_public','realtime','_realtime','vault','pgsodium',
  'pgsodium_masks','pgbouncer','supabase_functions','cron','net','pgtle','repack','tiger','tiger_data','topology',
  'information_schema'"
# Sitzungen und Anmelde-Links bleiben absichtlich weg: Nach einer Wiederherstellung melden sich alle neu an.
PLATTFORM_TABELLEN="'auth.users','auth.identities','auth.mfa_factors','storage.buckets','storage.objects'"

ARBEIT=""
PROBE=""

melde() { echo "$(date '+%d.%m.%Y %H:%M:%S')  $*"; }
abbruch() { echo "FEHLER: $*" >&2; exit 1; }

brauche() {
  local w
  for w in "$@"; do command -v "$w" >/dev/null || abbruch "Das Programm „$w“ fehlt auf diesem Rechner."; done
}

# Räumt am Ende auf, auch nach einem Fehler. Nach einem harten Abbruch (Stromausfall) erledigt das am
# Server der nächste Lauf von sicherung.sh, siehe reste_loeschen. Am PC den Ordner /tmp/.arbeit.* selbst löschen.
aufraeumen() {
  [ -z "$PROBE" ] || docker rm -f -v "$PROBE" >/dev/null 2>&1 || true
  [ -z "$ARBEIT" ] || rm -rf "$ARBEIT"
}

# Aufruf: vorbereiten ORDNER. Dort entsteht der Arbeitsordner mit den unverschlüsselten Daten.
vorbereiten() {
  umask 077
  trap aufraeumen EXIT
  trap 'exit 1' INT TERM HUP
  ARBEIT="$(mktemp -d "$1/.arbeit.XXXXXX")"
}

# Löscht, was ein hart abgebrochener früherer Lauf übrig gelassen hat. Nur aufrufen, wenn die Sperre gesetzt ist.
reste_loeschen() {
  docker ps -aq --filter "label=staff-solutions=sicherung" | xargs -r docker rm -f -v >/dev/null
  find "$1" -mindepth 1 -maxdepth 1 \( -name '.arbeit.*' -o -name '.staff-solutions-*.teil' \) -exec rm -rf {} +
}

# Startet die leere Wegwerf-Datenbank. Sie ist von außen nicht erreichbar.
probe_starten() {
  local versuch
  PROBE="staff-solutions-probe-$$"
  POSTGRES_PASSWORD="$(head -c 24 /dev/urandom | od -An -tx1 | tr -d ' \n')"
  export POSTGRES_PASSWORD
  docker run -d --name "$PROBE" --label "staff-solutions=${PROBE_ART:-pruefung}" ${DOCKER_NETZ:+--network "$DOCKER_NETZ"} -e POSTGRES_PASSWORD "$POSTGRES_ABBILD" >/dev/null
  # Beim ersten Start richtet sie sich ein und startet dabei neu. Über das Netz (-h) antwortet sie erst danach.
  for versuch in {1..90}; do
    if probe_sql -c 'select 1' >/dev/null 2>&1; then return 0; fi
    sleep 1
  done
  abbruch "Nach $versuch Versuchen: Die Wegwerf-Datenbank startet nicht."
}

# Bei einem Datenbank-Fehler zeigt psql sonst die betroffene Zeile an, also Personaldaten. Darum nur die Fehlernummer.
STUMM=(-v VERBOSITY=sqlstate -v SHOW_CONTEXT=never)

# psql in der Wegwerf-Datenbank. Mit PROBE_BENUTZER=postgres genau mit den Rechten, die man auch bei Supabase hat.
probe_sql() {
  PGPASSWORD="$POSTGRES_PASSWORD" docker exec -i -e PGPASSWORD "$PROBE" \
    psql -X -q -At "${STUMM[@]}" -v ON_ERROR_STOP=1 -h 127.0.0.1 -U "${PROBE_BENUTZER:-supabase_admin}" -d postgres "$@"
}

# Ein Datenbank-Werkzeug (psql, pg_dump) mit Verbindung zu einer fremden Datenbank.
# Das Passwort steht dabei nie in der Befehlszeile. Aufruf: fern WERKZEUG [Angaben …]
# Mit dem Supabase-Zertifikat (DB_ZERTIFIKAT) wird geprüft, dass wirklich Supabase antwortet.
zertifikat_laden() {
  [ -n "${DB_SSL:-}" ] && return 0
  [ -r "${DB_ZERTIFIKAT:-}" ] || abbruch "Das Supabase-Zertifikat (DB_ZERTIFIKAT) fehlt oder ist nicht lesbar."
  docker exec -i "$PROBE" sh -c 'cat > /tmp/zertifikat.crt' < "$DB_ZERTIFIKAT"
}
fern() {
  local werkzeug="$1"; shift
  [ "$werkzeug" != psql ] || set -- "${STUMM[@]}" "$@"
  PGPASSWORD="$DB_PASSWORT" docker exec -i -e PGPASSWORD -e PGHOST="$DB_HOST" -e PGPORT="${DB_PORT:-5432}" \
    -e PGUSER="$DB_BENUTZER" -e PGDATABASE=postgres -e PGSSLMODE="${DB_SSL:-verify-full}" -e PGSSLROOTCERT=/tmp/zertifikat.crt -e PGCONNECT_TIMEOUT=20 \
    "$PROBE" "$werkzeug" "$@"
}

# Liest „Bereich.Tabelle, Zeilen, Prüfwert“ für alle gesicherten Tabellen. Der Prüfwert ändert sich,
# sobald sich in irgendeiner Zeile irgendetwas ändert. Dazu die Anzahl der Funktionen, Regeln usw.
# Aufruf: inhalt_abfrage SICHERUNGSORDNER | psql … | LC_ALL=C sort
# Die Abfragen für die Supabase-eigenen Tabellen liegen fertig in der Sicherung (plattform_vergleich.sql). Sie nennen
# jede Spalte einzeln: Hat ein neues Projekt schon zusätzliche Spalten, stört das nicht.
inhalt_abfrage() {
  cat <<SQL
set statement_timeout = 0; set timezone = 'UTC'; set datestyle = 'ISO, YMD'; set extra_float_digits = 1; set search_path = '';
select format('select %L, count(*), coalesce(sum(hashtextextended(t::text, 0)::numeric), 0) from %I.%I t;',
              n.nspname || '.' || c.relname, n.nspname, c.relname)
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where c.relkind = 'r' and c.relpersistence = 'p'
  and n.nspname not in ($SUPABASE_BEREICHE) and n.nspname not like 'pg\_%'
  and not exists (select 1 from pg_depend d where d.objid = c.oid and d.deptype = 'e') \gexec
with b as (select oid, nspname from pg_namespace where nspname not in ($SUPABASE_BEREICHE) and nspname not like 'pg\_%')
select 'Funktionen', count(*), coalesce(sum(hashtextextended(pg_get_functiondef(p.oid), 0)::numeric), 0)
  from pg_proc p join b on b.oid = p.pronamespace where p.prokind in ('f', 'p')
union all select 'Zugriffsregeln', count(*), coalesce(sum(hashtextextended(concat_ws('|', schemaname, tablename, policyname,
    permissive, roles::text, cmd, qual, with_check), 0)::numeric), 0)
  from pg_policies where schemaname in (select nspname from b) or (schemaname, tablename) = ('storage', 'objects')
union all select 'Zeilenschutz', count(*), 0 from pg_class c join b on b.oid = c.relnamespace where c.relrowsecurity
union all select 'Auslöser', count(*), 0 from pg_trigger t join pg_class c on c.oid = t.tgrelid
  join b on b.oid = c.relnamespace where not t.tgisinternal
union all select 'Bedingungen', count(*), 0 from pg_constraint k join b on b.oid = k.connamespace
union all select 'Indizes', count(*), 0 from pg_index i join pg_class c on c.oid = i.indrelid join b on b.oid = c.relnamespace
union all select 'Sichten', count(*), 0 from pg_class c join b on b.oid = c.relnamespace where c.relkind in ('v', 'm')
union all select 'Zähler', count(*), 0 from pg_class c join b on b.oid = c.relnamespace where c.relkind = 'S'
union all select 'Rechte', count(*), coalesce(sum(hashtextextended(r, 0)::numeric), 0) from (
  select concat_ws('|', c.oid::regclass, coalesce(g.rolname, 'alle'), a.privilege_type)
    from pg_class c join b on b.oid = c.relnamespace cross join aclexplode(c.relacl) a left join pg_roles g on g.oid = a.grantee
   where c.relkind <> 'i' and a.grantee <> c.relowner
  union all select concat_ws('|', p.oid::regprocedure, coalesce(g.rolname, 'alle'), a.privilege_type)
    from pg_proc p join b on b.oid = p.pronamespace cross join aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
    left join pg_roles g on g.oid = a.grantee
   where a.grantee <> p.proowner
  union all select concat_ws('|', b.nspname, coalesce(g.rolname, 'alle'), a.privilege_type)
    from b join pg_namespace n on n.oid = b.oid cross join aclexplode(n.nspacl) a left join pg_roles g on g.oid = a.grantee
   where a.grantee <> n.nspowner) x (r);
SQL
  cat "$1/plattform_vergleich.sql"
}

# Baut aus einem Sicherungs-Auszug das SQL zum Zurückspielen. Aufruf: auszug_sql DATEI [Angaben für pg_restore …]
# Der Inhalt läuft in einem einzigen Schritt: Entweder klappt alles, oder es ändert sich nichts.
auszug_sql() {
  local datei="$1"; shift
  docker exec -i "$PROBE" sh -c 'cat > /tmp/auszug.dump' < "$datei"
  # „public“ gibt es schon. Voreinstellungen der Supabase-eigenen Rollen darf und muss niemand setzen.
  docker exec "$PROBE" sh -c \
    "pg_restore -l /tmp/auszug.dump | grep -vE ' SCHEMA - public | DEFAULT ACL .* supabase_[a-z_]+\$' > /tmp/liste"
  docker exec "$PROBE" pg_restore --no-owner -L /tmp/liste "$@" -f - /tmp/auszug.dump
}

# Alles, was in die Datenbank gehört, in der richtigen Reihenfolge. Die Auslöser („Trigger“) der App laufen dabei nicht.
rueckspiel_sql() {
  local quelle="$1"
  echo "begin; set local client_min_messages = warning; set session_replication_role = replica;"
  # Supabase gibt neuen Tabellen und Funktionen von selbst Rechte für alle. Beim Zurückspielen muss das aus sein,
  # sonst wäre danach mehr erlaubt als vorher. Die ursprünglichen Voreinstellungen kommen mit dem Auszug zurück.
  cat <<'SQL'
do $voreinstellungen$ declare r record; begin
  for r in select distinct n.nspname, d.defaclobjtype as art, g.rolname from pg_default_acl d
      left join pg_namespace n on n.oid = d.defaclnamespace cross join aclexplode(d.defaclacl) a
      join pg_roles g on g.oid = a.grantee
      where d.defaclrole = current_user::regrole and a.grantee <> d.defaclrole and d.defaclobjtype in ('r', 'S', 'f') loop
    execute format('alter default privileges %s revoke all on %s from %I', coalesce('in schema ' || quote_ident(r.nspname), ''),
      case r.art when 'r' then 'tables' when 'S' then 'sequences' else 'functions' end, r.rolname);
  end loop;
end $voreinstellungen$;
SQL
  auszug_sql "$quelle/plattform.dump" --data-only
  # pg_restore stellt den Suchpfad um; die Bereiche der App bringen alles mit vollem Namen mit.
  auszug_sql "$quelle/app.dump"
  echo "set session_replication_role = origin;"
  cat "$quelle/dateiregeln.sql"
  echo "commit;"
}

# Spielt eine (entschlüsselte) Sicherung in die Wegwerf-Datenbank zurück und vergleicht jede Tabelle mit den
# Prüfwerten aus der Live-Datenbank.
probe_rueckspielen() {
  local quelle="$1"
  {
    # Die Wegwerf-Datenbank kennt die Tabellen für Zugänge und Dateien noch nicht: aus der Sicherung nachbauen.
    echo "set client_min_messages = warning; drop schema auth cascade; create schema auth; drop schema if exists storage cascade; create schema storage;"
    echo "grant usage on schema auth, storage to anon, authenticated, service_role, postgres;"
    cat "$quelle/plattform_vorbau.sql"
    auszug_sql "$quelle/plattform.dump" --section=pre-data
    cat "$quelle/plattform_schluessel.sql"
    echo "grant usage, create on schema auth, storage to postgres; grant all on all tables in schema auth, storage to postgres with grant option;"
  } > "$ARBEIT/vorbau.sql"
  probe_sql < "$ARBEIT/vorbau.sql" >/dev/null || abbruch "Der Vorbau für die Rückspiel-Probe ist gescheitert."
  rueckspiel_sql "$quelle" > "$ARBEIT/rueckspiel.sql"
  PROBE_BENUTZER=postgres probe_sql < "$ARBEIT/rueckspiel.sql" >/dev/null || abbruch "Die Sicherung lässt sich nicht zurückspielen."
  inhalt_abfrage "$quelle" | probe_sql | LC_ALL=C sort > "$ARBEIT/inhalt_probe.txt"
  if ! diff "$quelle/inhalt.txt" "$ARBEIT/inhalt_probe.txt" > "$ARBEIT/unterschied.txt"; then
    cut -d'|' -f1,2 "$ARBEIT/unterschied.txt" >&2
    abbruch "Die zurückgespielte Sicherung stimmt nicht mit der Live-Datenbank überein."
  fi
}

# Pfad einer Datei für eine Internet-Adresse umschreiben (Leerzeichen, Umlaute …)
pfad_url() { jq -rn --arg p "$1" '$p | split("/") | map(@uri) | join("/")'; }
