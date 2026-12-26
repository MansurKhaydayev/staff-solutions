#!/usr/bin/env bash
# Führt die Datenbank-Tests (supabase/tests/*.sql) auf dem eigenen Rechner aus, ohne das Live-System zu berühren:
#   tests/datenbank.sh         alle Tests
#   tests/datenbank.sh 26 30   nur die Tests, deren Dateiname so beginnt
#
# Startet dafür eine eigene, vorübergehende Postgres-Datenbank in einem temporären Ordner (kein Netz, nur eine
# Socket-Datei in diesem Ordner), spielt alle Migrationen, die Demo-Daten und die Testhilfen ein, führt die Tests
# aus und räumt danach nur diese eigene Datenbank wieder weg. Als root läuft Postgres unter dem Benutzer „postgres“.
#
# WICHTIG: Die Supabase-Teile (Anmeldung, Dateispeicher, Zeitpläne) sind ein vereinfachter NACHBAU
# (tests/datenbank/supabase_nachbau.sql). Bestehen die Tests hier, ist das ein gutes Zeichen, ersetzt aber nicht die
# Prüfung im echten Supabase nach dem Einspielen (Handbuch, Abschnitt 12).
# Einige Tests rechnen mit dem Tag in Weltzeit: Zwischen Mitternacht und 2 Uhr früh (Wien) können sie deshalb scheitern.
#
# Braucht Postgres (Ubuntu/Debian: sudo apt install postgresql, Mac: brew install postgresql). Liegt es an einem
# ungewöhnlichen Ort: POSTGRES_BIN=/pfad/bin tests/datenbank.sh
set -uo pipefail
cd "$(dirname "$0")/.."
unset "${!PG@}" 2>/dev/null || true   # keine fremden Verbindungs-Einstellungen (PGHOST, PGDATABASE …) übernehmen

bin="${POSTGRES_BIN:-}"
if [ -z "$bin" ]; then
  for d in $(ls -d /usr/lib/postgresql/*/bin /opt/homebrew/opt/postgresql*/bin /usr/local/opt/postgresql*/bin 2>/dev/null | sort -rV) \
           "$(dirname "$(command -v initdb 2>/dev/null || echo /fehlt/initdb)")"; do
    if [ -x "$d/initdb" ] && [ -x "$d/pg_ctl" ]; then bin="$d"; break; fi
  done
fi
if [ -z "$bin" ] || [ ! -x "$bin/initdb" ] || [ ! -x "$bin/pg_ctl" ] || [ ! -x "$bin/psql" ]; then
  echo "Postgres ist auf diesem Rechner nicht installiert. Die Datenbank-Tests wurden NICHT ausgeführt."
  echo "Installieren: sudo apt install postgresql (Ubuntu/Debian) oder brew install postgresql (Mac)."
  exit 2
fi

ordner="$(mktemp -d /tmp/staff-db-XXXXXX)"
als=()
if [ "$(id -u)" = 0 ]; then
  if ! id postgres >/dev/null 2>&1; then
    echo "Postgres darf nicht als root laufen, und den Benutzer „postgres“ gibt es hier nicht."; rmdir "$ordner"; exit 2
  fi
  chown postgres "$ordner"
  als=(runuser -u postgres --)
fi

aufraeumen() {
  # Nur die eigene Instanz beenden (sie wird über ihren Datenordner angesprochen) und nur den eigenen Ordner löschen
  if [ -f "$ordner/daten/postmaster.pid" ]; then
    (cd "$ordner" && ${als[@]+"${als[@]}"} "$bin/pg_ctl" -D "$ordner/daten" -m immediate -w stop >/dev/null 2>&1)
  fi
  rm -rf "$ordner"
}
trap aufraeumen EXIT
trap 'exit 130' INT TERM

abbruch() { echo "ABBRUCH: $1"; [ -s "$ordner/ausgabe" ] && grep -v NOTICE "$ordner/ausgabe" | tail -n 15; exit 1; }

echo "== Datenbank wird aufgebaut ($("$bin/postgres" --version))"
(cd "$ordner" && ${als[@]+"${als[@]}"} "$bin/initdb" -D "$ordner/daten" -U postgres -A trust -E UTF8 --locale=C) \
  >"$ordner/ausgabe" 2>&1 || abbruch "Postgres ließ sich nicht einrichten."
(cd "$ordner" && ${als[@]+"${als[@]}"} "$bin/pg_ctl" -D "$ordner/daten" -l "$ordner/daten/postgres.log" -w \
  -o "-k $ordner -c listen_addresses='' -c fsync=off -c timezone=UTC" start) >"$ordner/ausgabe" 2>&1 \
  || abbruch "Postgres ließ sich nicht starten."

export PGHOST="$ordner" PGUSER=postgres PGDATABASE=postgres PGOPTIONS="-c client_min_messages=warning"
export PSQL="$bin/psql"
sql() { "$PSQL" -X -q -v ON_ERROR_STOP=1 "$@"; }

sql <tests/datenbank/supabase_nachbau.sql >"$ordner/ausgabe" 2>&1 || abbruch "supabase_nachbau.sql"
for f in supabase/migrations/*.sql; do
  sed -E '/create extension if not exists (pg_net|pg_cron)/d' "$f" | sql --single-transaction >"$ordner/ausgabe" 2>&1 \
    || abbruch "Migration $(basename "$f")"
done
for f in supabase/seed_demo.sql supabase/tests/_hilfen.sql; do
  sql <"$f" >"$ordner/ausgabe" 2>&1 || abbruch "$f"
done

gescheitert=()
anzahl=0
ergebnis() {  # Name, Rückgabewert (psql bricht beim ersten Fehler ab und meldet ihn)
  anzahl=$((anzahl + 1))
  if [ "$2" = 0 ]; then
    echo "OK    $1"
  else
    echo "FEHL  $1"; grep -v "^$" "$ordner/ausgabe" | tail -n 8 | sed 's/^/      /'
    gescheitert+=("$1")
  fi
}
gewaehlt() {
  [ "$#" -gt 1 ] || return 0
  local name="$1" x; shift
  for x in "$@"; do [[ "$name" == "$x"* ]] && return 0; done
  return 1
}

for f in supabase/tests/[0-9]*.sql; do
  name="$(basename "$f")"
  gewaehlt "$name" "$@" || continue
  sql <"$f" >"$ordner/ausgabe" 2>&1
  ergebnis "$name" $?
done
# Zum Schluss, weil dieser Test Daten dauerhaft anlegt (die anderen machen alles rückgängig)
if gewaehlt gleichzeitig "$@"; then
  bash tests/datenbank/gleichzeitig.sh >"$ordner/ausgabe" 2>&1
  ergebnis "gleichzeitig.sh" $?
fi

echo
echo "== Zusammenfassung: $((anzahl - ${#gescheitert[@]})) von $anzahl Datenbank-Tests bestanden"
if [ "$anzahl" = 0 ]; then echo "Kein Test passt zu: $*"; exit 1; fi
if [ "${#gescheitert[@]}" -gt 0 ]; then
  echo "Gescheitert:"
  printf '  - %s\n' "${gescheitert[@]}"
  exit 1
fi
echo "Alle Datenbank-Tests bestanden (Nachbau, ersetzt nicht die Prüfung im echten Supabase)."
