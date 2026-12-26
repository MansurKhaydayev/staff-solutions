#!/usr/bin/env bash
# Zwei Personen tun im selben Moment dasselbe (Migration 053). Das geht nicht in einer einzelnen SQL-Datei, weil es
# zwei Verbindungen braucht. Wird nur von tests/datenbank.sh aufgerufen (PGHOST zeigt auf die vorübergehende Datenbank).
set -uo pipefail
case "${PGHOST:-}" in /tmp/staff-db-*) ;; *) echo "Nur über tests/datenbank.sh aufrufen."; exit 1 ;; esac
frage() { "$PSQL" -X -q -A -t -v ON_ERROR_STOP=1 -c "$1"; }

# Erste Verbindung ($1 = Person, $2 = Befehl) lässt sich mit dem Speichern Zeit, die zweite ($3, $4) kommt dazwischen
gleichzeitig() {
  printf "begin; select testhilfe.als('%s'); %s; select pg_advisory_lock(53); select pg_sleep(1); commit;" "$1" "$2" \
    | "$PSQL" -X -q -A -t -v ON_ERROR_STOP=1 >/dev/null 2>&1 &
  local erste=$! i
  for i in $(seq 100); do  # warten, bis die erste geändert, aber noch nicht gespeichert hat
    [ "$(frage "select count(*) from pg_locks where locktype = 'advisory' and objid = 53")" = 1 ] && break
    sleep 0.05
  done
  printf "begin; select testhilfe.als('%s'); %s; commit;" "$3" "$4" | "$PSQL" -X -q -A -t -v ON_ERROR_STOP=1 2>&1
  wait "$erste" || { echo "Die erste Verbindung ist gescheitert."; exit 1; }
}
fehler() { echo "FEHLER: $1"; exit 1; }

org=de000000-0000-0000-0000-000000000001
a=$(frage "select testhilfe.benutzer('admin')") && b=$(frage "select testhilfe.benutzer('admin')") || fehler "Testpersonen"
frage "update public.profil set rolle = 'hr' where organisation_id = '$org' and rolle = 'admin' and user_id not in ('$a', '$b')"

# 1. Zwei Admins stufen sich gleichzeitig herab: Der zweite wird abgewiesen, einer bleibt
aus=$(gleichzeitig "$a" "update public.profil set rolle = 'hr' where user_id = '$a'" \
                   "$b" "update public.profil set rolle = 'hr' where user_id = '$b'")
[[ "$aus" == *"mindestens einen Admin"* ]] || fehler "zweiter Admin wurde nicht abgewiesen: $aus"
[ "$(frage "select count(*) from public.profil where organisation_id = '$org' and rolle = 'admin'")" = 1 ] || fehler "es muss genau ein Admin bleiben"

# 2. Zweimal gleichzeitig „Ablehnung vermerken“: ein Eintrag
dv=$(frage "select testhilfe.mitarbeiter_anlegen('$a', 'de000000-0000-0000-0000-0000000000e1', 'de000000-0000-0000-0000-0000000000f1')")
u=$(frage "select id from public.onboarding_unterlage where organisation_id = '$org' and not pflicht and aktiv limit 1")
befehl="select public.onboarding_vermerken('$dv', '$u', 'will nicht')"
aus=$(gleichzeitig "$a" "$befehl" "$b" "$befehl")
[[ "$aus" != *ERROR* ]] || fehler "$aus"
[ "$(frage "select count(*) from public.dokument where dienstverhaeltnis_id = '$dv' and onboarding_unterlage_id = '$u'")" = 1 ] || fehler "doppelte Ablehnung"

echo "alle Tests bestanden"
