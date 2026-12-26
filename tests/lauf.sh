#!/usr/bin/env bash
# Führt alle Tests aus, die ohne Datenbank laufen (Einheitstests und Browser-Tests).
# Die Datenbank-Tests (supabase/tests/*.sql) laufen hier NICHT mit: auf dem eigenen Rechner mit tests/datenbank.sh
# (braucht Postgres, Supabase ist dort nur nachgebaut), im echten Supabase über das Werkzeug execute_sql.
# Alle Tests laufen bis zum Ende durch, auch wenn einer scheitert. Am Schluss steht eine
# Zusammenfassung; der Rückgabewert ist ungleich 0, sobald ein Test gescheitert ist.
# UI_PORT=8790 tests/lauf.sh  nutzt einen anderen Port (zwei Läufe gleichzeitig möglich).
set -uo pipefail
cd "$(dirname "$0")/.."
export NODE_PATH="${NODE_PATH:-$(npm root -g)}"

gescheitert=()
anzahl=0

lauf() {
  local name="$1"; shift
  anzahl=$((anzahl + 1))
  echo "== $name"
  if ! "$@"; then
    gescheitert+=("$name")
  fi
}

lauf "Einheitstests (tests/unit)" node --test tests/unit/*.test.mjs
for t in tests/ui/mock.js tests/ui/*.test.js; do
  [ -e "$t" ] || continue
  lauf "$t" node "$t" app "${1:-/tmp/ui}"
done

echo
echo "== Zusammenfassung: $((anzahl - ${#gescheitert[@]})) von $anzahl Testläufen bestanden"
if [ "${#gescheitert[@]}" -gt 0 ]; then
  echo "Gescheitert:"
  printf '  - %s\n' "${gescheitert[@]}"
  exit 1
fi
echo "Alle Tests bestanden."
