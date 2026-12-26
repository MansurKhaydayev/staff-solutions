#!/usr/bin/env bash
# Test der Datensicherung von Anfang bis Ende, ganz ohne Live-Datenbank: baut zwei kleine Supabase-Projekte nach
# (Datenbank, Anmeldung und Dateispeicher als Original-Programme von Supabase, in Docker), füllt das erste mit
# erfundenen Daten, sichert es, spielt die Sicherung ins zweite ein und vergleicht.
# Braucht docker, age, curl, jq, openssl. Dauert etwa zwei Minuten. Aufruf: tests/sicherung/lauf.sh
set -euo pipefail
cd "$(dirname "$0")/../.."

NETZ="ss-sicherungstest"
T="$(mktemp -d)"
GOTRUE="supabase/gotrue:v2.180.0"
STORAGE="supabase/storage-api:v1.28.0"
. sicherung/gemeinsam.sh
ABBILD="$POSTGRES_ABBILD"
GEHEIM="nur-fuer-den-test-0123456789-abcdefghij"

ende() {
  local c="$1"
  if [ "$c" != 0 ]; then for x in auth-alt storage-alt storage-neu; do echo "--- $x"; docker logs --tail 5 "$NETZ-$x" 2>&1 | cut -c1-400 || true; done; fi
  docker ps -aq --filter "name=^$NETZ-" | xargs -r docker rm -f -v >/dev/null
  docker network rm "$NETZ" >/dev/null 2>&1 || true
  rm -rf "$T"
}
trap 'ende $?' EXIT
ok() { echo "ok    $1"; }
fehl() { echo "FEHL  $1"; exit 1; }
b64() { openssl base64 -A | tr '+/' '-_' | tr -d '='; }
jwt() { # Rolle → Schlüssel wie bei Supabase
  local k; k="$(printf '{"alg":"HS256","typ":"JWT"}' | b64).$(printf '{"role":"%s","iss":"supabase","exp":4102444800}' "$1" | b64)"
  printf '%s.%s' "$k" "$(printf '%s' "$k" | openssl dgst -sha256 -hmac "$GEHEIM" -binary | b64)"
}
ANON="$(jwt anon)"; DIENST="$(jwt service_role)"
warte() { local i; for i in {1..90}; do : "$i"; "$@" >/dev/null 2>&1 && return 0; sleep 1; done; fehl "wartet vergeblich: $*"; }
sql() { local p="$1"; shift; docker exec -i -e PGPASSWORD=postgres "$NETZ-db-$p" psql -X -q -At -v ON_ERROR_STOP=1 -h 127.0.0.1 -U "${ALS:-postgres}" -d postgres "$@"; }
ip() { docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' "$1"; }

projekt() { # baut ein leeres Supabase-Projekt nach
  local p="$1"
  docker run -d --name "$NETZ-db-$p" --network "$NETZ" -e POSTGRES_PASSWORD=postgres "$ABBILD" >/dev/null
  warte sql "$p" -c 'select 1'
  ALS=supabase_admin sql "$p" -c "alter role supabase_auth_admin password 'postgres'; alter role supabase_storage_admin password 'postgres'; alter role authenticator password 'postgres'" >/dev/null
  docker run -d --name "$NETZ-auth-$p" --network "$NETZ" -e GOTRUE_API_HOST=0.0.0.0 -e GOTRUE_API_PORT=9999 \
    -e API_EXTERNAL_URL=http://localhost -e GOTRUE_SITE_URL=http://localhost -e GOTRUE_DB_DRIVER=postgres \
    -e GOTRUE_DB_DATABASE_URL="postgres://supabase_auth_admin:postgres@$NETZ-db-$p:5432/postgres" \
    -e GOTRUE_JWT_SECRET="$GEHEIM" -e GOTRUE_JWT_AUD=authenticated -e GOTRUE_JWT_DEFAULT_GROUP_NAME=authenticated \
    -e GOTRUE_JWT_ADMIN_ROLES=service_role -e GOTRUE_EXTERNAL_EMAIL_ENABLED=true -e GOTRUE_MAILER_AUTOCONFIRM=true "$GOTRUE" >/dev/null
  docker run -d --name "$NETZ-storage-$p" --network "$NETZ" -e ANON_KEY="$ANON" -e SERVICE_KEY="$DIENST" -e PGRST_JWT_SECRET="$GEHEIM" \
    -e DATABASE_URL="postgres://supabase_storage_admin:postgres@$NETZ-db-$p:5432/postgres" -e FILE_SIZE_LIMIT=52428800 \
    -e STORAGE_BACKEND=file -e FILE_STORAGE_BACKEND_PATH=/var/lib/storage -e TENANT_ID=stub -e REGION=stub -e GLOBAL_S3_BUCKET=stub "$STORAGE" >/dev/null
  warte curl -fs "http://$(ip "$NETZ-auth-$p"):9999/health"
  warte curl -fs "http://$(ip "$NETZ-storage-$p"):5000/status"
  # Diese Rechte sind bei Supabase von Haus aus gesetzt; die Original-Programme allein legen sie nicht an.
  ALS=supabase_admin sql "$p" -c "grant all on all tables in schema storage, auth to postgres with grant option; grant all on all tables in schema storage to anon, authenticated, service_role" >/dev/null
}
# Supabase bietet alles unter einer Adresse an. Hier macht das ein kleiner Verteiler.
verteiler() {
  node -e '
    const http=require("http"),[a,s,port]=process.argv.slice(1);
    http.createServer((q,r)=>{const st=q.url.startsWith("/storage/v1");
      const z=http.request({host:st?s:a,port:st?5000:9999,method:q.method,headers:q.headers,path:q.url.replace(/^\/(storage|auth)\/v1/,"")},
        x=>{r.writeHead(x.statusCode,x.headers);x.pipe(r)});z.on("error",()=>{r.writeHead(502);r.end()});q.pipe(z)}).listen(+port,"127.0.0.1")
  ' "$(ip "$NETZ-auth-$1")" "$(ip "$NETZ-storage-$1")" "$2" & 
  VERTEILER+=("$!")
}
VERTEILER=()

docker ps -aq --filter "name=^$NETZ-" | xargs -r docker rm -f -v >/dev/null
docker network rm "$NETZ" >/dev/null 2>&1 || true
docker network create "$NETZ" >/dev/null
projekt alt & a=$!; projekt neu & b=$!; wait "$a"; wait "$b"
verteiler alt 8791; verteiler neu 8792
trap 'c=$?; kill "${VERTEILER[@]}" 2>/dev/null || true; ende "$c"' EXIT
ok "zwei leere Projekte laufen"

# --- Altes Projekt mit erfundenen Daten füllen ---
cat supabase/migrations/*.sql | sql alt > "$T/migrationen.log" 2>&1 || { tail -5 "$T/migrationen.log"; fehl "Migrationen"; }
sql alt < supabase/seed_demo.sql >/dev/null
API=http://127.0.0.1:8791
printf 'apikey: %s\nAuthorization: Bearer %s\n' "$DIENST" "$DIENST" > "$T/dienst"
benutzer() { curl --fail-with-body -sS -H @"$T/dienst" -H 'Content-Type: application/json' -d "{\"email\":\"$1\",\"password\":\"$2\",\"email_confirm\":true}" "$API/auth/v1/admin/users" | jq -r .id; }
hr="$(benutzer buero@test.invalid Test-Passwort-77)"
benutzer sicherung@staff-solutions.invalid Lese-Passwort-88 >/dev/null
org=de000000-0000-0000-0000-000000000001
sql alt -c "insert into public.profil (user_id, organisation_id, rolle) values ('$hr', '$org', 'hr')"
sql alt < supabase/tests/_hilfen.sql >/dev/null 2>&1
dv="$(sql alt -c "select testhilfe.mitarbeiter_anlegen('$hr', 'de000000-0000-0000-0000-0000000000e1', 'de000000-0000-0000-0000-0000000000f1')")"
[ -n "$dv" ] || fehl "Testperson"
head -c 40000 /dev/urandom > "$T/a.pdf"; printf 'zweite Datei' > "$T/b.pdf"
hoch() { curl --fail-with-body -sS -H @"$T/dienst" -H 'Content-Type: application/pdf' --data-binary @"$1" "$API/storage/v1/object/personalakte/$2" > "$T/antwort" || { cat "$T/antwort"; fehl "Hochladen"; }; }
hoch "$T/a.pdf" "$org/$dv/anmeldung/a.pdf"
hoch "$T/b.pdf" "$org/$dv/anmeldung/mit%20Leerzeichen%20(1).pdf"
ok "erfundene Firma mit Zugang, Personalakte und zwei Dateien angelegt"

# --- Lesezugang wie in der Anleitung ---
pw="$(sql alt < sicherung/lesezugang.sql | tail -1)"
[ "${#pw}" = 48 ] || fehl "Passwort für den Lesezugang"
als_leser() { docker exec -i -e PGPASSWORD="$pw" "$NETZ-db-alt" psql -X -At -h 127.0.0.1 -U sicherung -d postgres "$@"; }
[ "$(als_leser -c 'select count(*) from public.mitarbeiter_sensibel')" -ge 1 ] || fehl "Lesezugang liest nicht"
antwort="$(als_leser -c "set default_transaction_read_only = off" -c "update public.organisation set name = 'x'" 2>&1 || true)"
[[ "$antwort" == *"permission denied"* ]] || fehl "Lesezugang kann schreiben: $antwort"
curl --fail-with-body -sS -H "apikey: $ANON" -H 'Content-Type: application/json' -d '{"email":"sicherung@staff-solutions.invalid","password":"Lese-Passwort-88"}' \
  "$API/auth/v1/token?grant_type=password" | jq -r '"Authorization: Bearer " + .access_token' > "$T/leser"
if curl -fs -o /dev/null -H @"$T/leser" -H 'Content-Type: application/pdf' --data-binary x "$API/storage/v1/object/personalakte/$org/$dv/anmeldung/neu.pdf"; then fehl "Datei-Zugang kann hochladen"; fi
curl -s -o /dev/null -X DELETE -H @"$T/leser" "$API/storage/v1/object/personalakte/$org/$dv/anmeldung/a.pdf"
[ "$(sql alt -c 'select count(*) from storage.objects')" = 2 ] || fehl "Datei-Zugang kann löschen"
curl --fail-with-body -sS -H "apikey: $ANON" -H 'Content-Type: application/json' -d '{"email":"buero@test.invalid","password":"Test-Passwort-77"}' \
  "$API/auth/v1/token?grant_type=password" | jq -r '"Authorization: Bearer " + .access_token' > "$T/buero"
ok "Lesezugänge können lesen, aber nichts ändern, hochladen oder löschen"

# --- Zertifikat wie bei Supabase: Das Skript muss prüfen, dass wirklich der richtige Server antwortet ---
name="$NETZ-db-alt"
openssl req -x509 -newkey rsa:2048 -nodes -days 2 -subj "/CN=$name" -addext "subjectAltName=DNS:$name" -keyout "$T/tls.key" -out "$T/tls.crt" 2>/dev/null
openssl req -x509 -newkey rsa:2048 -nodes -days 2 -subj "/CN=$name" -keyout /dev/null -out "$T/fremd.crt" 2>/dev/null
for f in key crt; do docker exec -i -u postgres "$name" sh -c "umask 077; cat > /tmp/tls.$f" < "$T/tls.$f"; done
ALS=supabase_admin sql alt -c "alter system set ssl_cert_file = '/tmp/tls.crt'" -c "alter system set ssl_key_file = '/tmp/tls.key'" \
  -c "alter system set ssl = on" -c "select pg_reload_conf()" >/dev/null

# --- Sichern ---
age-keygen -o "$T/schluessel.txt" 2>/dev/null
age-keygen -o "$T/falsch.txt" 2>/dev/null
cat > "$T/sicherung.env" <<ENV
API_URL='$API'
API_SCHLUESSEL='$ANON'
DB_HOST='$NETZ-db-alt'
DB_BENUTZER='sicherung'
DB_PASSWORT='$pw'
DB_ZERTIFIKAT='$T/tls.crt'
DOCKER_NETZ='$NETZ'
DATEI_EMAIL='sicherung@staff-solutions.invalid'
DATEI_PASSWORT='Lese-Passwort-88'
EMPFAENGER='$(age-keygen -y "$T/schluessel.txt")'
ZIEL='$T/ziel'
ENV
mkdir "$T/ziel"
touch -d '31 days ago' "$T/ziel/staff-solutions-2000-01-01-000000.tar.age"
touch -d '29 days ago' "$T/ziel/staff-solutions-2000-01-02-000000.tar.age"
mkdir "$T/tmp"; export TMPDIR="$T/tmp"
# Reste eines hart abgebrochenen Laufs
mkdir "$T/ziel/.arbeit.alt"; touch "$T/ziel/.arbeit.alt/klartext" "$T/ziel/.staff-solutions-alt.teil"
docker run -d --name "$NETZ-rest" --label staff-solutions=sicherung --entrypoint sleep "$ABBILD" 600 >/dev/null
keine_reste() { [ -z "$(ls -A "$T/tmp")$(find "$T/ziel" -name '.arbeit*' -o -name '*.teil')$(docker ps -aq --filter label=staff-solutions)" ]; }
sicherung/sicherung.sh "$T/sicherung.env" > "$T/meldungen" 2>&1 || { cat "$T/meldungen"; fehl "Sicherung"; }
cat "$T/meldungen"
datei="$(find "$T/ziel" -name 'staff-solutions-20[2-9]*.age')"
[ -s "$datei" ] || fehl "keine Sicherung"
[ ! -e "$T/ziel/staff-solutions-2000-01-01-000000.tar.age" ] || fehl "31 Tage alte Sicherung ist noch da"
[ -e "$T/ziel/staff-solutions-2000-01-02-000000.tar.age" ] || fehl "29 Tage alte Sicherung ist weg"
keine_reste || fehl "unverschlüsselte Reste liegen noch da"
if grep -qE '@test|AT[0-9]{2}' "$T/meldungen"; then fehl "Personaldaten in den Meldungen"; fi
[ "$(head -c 21 "$datei")" = "age-encryption.org/v1" ] || fehl "nicht verschlüsselt"
ok "gesichert, verschlüsselt, alte Sicherung gelöscht, keine Reste"

# --- Fehler werden bemerkt ---
if sicherung/wiederherstellen.sh pruefen "$datei" "$T/falsch.txt" >/dev/null 2>&1; then fehl "falscher Schlüssel angenommen"; fi
sicherung/wiederherstellen.sh pruefen "$datei" "$T/schluessel.txt" >/dev/null 2>&1 || fehl "Prüfen mit richtigem Schlüssel"
ok "prüfen: richtiger Schlüssel geht, falscher nicht"
sed "s/^DB_PASSWORT=.*/DB_PASSWORT='falsch'/" "$T/sicherung.env" > "$T/kaputt.env"
if sicherung/sicherung.sh "$T/kaputt.env" >/dev/null 2>&1; then fehl "falsches Passwort nicht bemerkt"; fi
sed "s|^DB_ZERTIFIKAT=.*|DB_ZERTIFIKAT='$T/fremd.crt'|" "$T/sicherung.env" > "$T/fremd.env"
if sicherung/sicherung.sh "$T/fremd.env" > "$T/meldungen3" 2>&1; then fehl "falscher Server nicht bemerkt"; fi
grep -q 'certificate verify failed' "$T/meldungen3" || fehl "Meldung bei falschem Zertifikat"
# Ein Datensatz, der sich nicht zurückspielen lässt: muss auffallen, darf aber nicht in der Meldung stehen
sql alt -c "create function app.test_regel(t text) returns boolean language sql as 'select true'" \
  -c "create table app.test_tabelle (name text check (app.test_regel(name)))" -c "insert into app.test_tabelle values ('Geheimname')" \
  -c "create or replace function app.test_regel(t text) returns boolean language sql as 'select false'"
if sicherung/sicherung.sh "$T/sicherung.env" > "$T/meldungen4" 2>&1; then fehl "nicht zurückspielbare Sicherung angenommen"; fi
grep -q 'lässt sich nicht zurückspielen' "$T/meldungen4" || { cat "$T/meldungen4"; fehl "Meldung beim Zurückspielen"; }
if grep -q 'Geheimname' "$T/meldungen4"; then fehl "Personaldaten in der Fehlermeldung"; fi
sql alt -c "drop table app.test_tabelle" -c "drop function app.test_regel"
docker exec "$NETZ-storage-alt" sh -c 'find /var/lib/storage -type f -size +10k -delete'
if sicherung/sicherung.sh "$T/sicherung.env" > "$T/meldungen2" 2>&1; then fehl "fehlende Datei nicht bemerkt"; fi
grep -q 'lässt sich nicht herunterladen\|unvollständig' "$T/meldungen2" || { cat "$T/meldungen2"; fehl "Meldung bei fehlender Datei"; }
[ "$(find "$T/ziel" -name 'staff-solutions-20[2-9]*' | wc -l)" = 1 ] || fehl "halbe Sicherung abgelegt"
keine_reste || fehl "Reste nach einem Fehler"
ok "Fehler brechen ab (Passwort, Zertifikat, Rückspielen, fehlende Datei): keine halbe Sicherung, keine Personaldaten in der Meldung"

# --- Ins neue Projekt einspielen ---
cat > "$T/neu.env" <<ENV
NEU_API_URL='http://127.0.0.1:8792'
NEU_GEHEIMSCHLUESSEL='$DIENST'
DB_HOST='$NETZ-db-neu'
DB_BENUTZER='postgres'
DB_PASSWORT='postgres'
DB_SSL='disable'
DOCKER_NETZ='$NETZ'
ENV
# Ein neues Projekt kann bei Supabase schon weiter sein als das alte.
ALS=supabase_admin sql neu -c "alter table auth.users add column ganz_neu text default 'x'"
(echo "listen pgrst;"; sleep 25; echo "select 1;") | sql neu > "$T/benachrichtigung" 2>&1 &
horcher=$!
wieder="$PWD/sicherung/wiederherstellen.sh"
(cd "$T" && "$wieder" einspielen "$datei" "$T/schluessel.txt" "$T/neu.env") || fehl "Einspielen"
wait "$horcher"
grep -q 'reload config' "$T/benachrichtigung" || fehl "Schnittstelle erfährt nichts von der Demo-Sperre"
grep -q "demo-aufraeumen" "$T/zeitplaene.sql" || fehl "Zeitpläne fehlen"
[ "$(sql neu -c "select count(*) from cron.job")" = 0 ] || fehl "Zeitpläne dürfen nicht von selbst starten"
[[ "$(sql neu -c "select rolconfig from pg_roles where rolname = 'authenticator'")" == *demo_sperre* ]] || fehl "Einstellung der Demo-Sperre"
(cd "$T" && "$wieder" einspielen "$datei" "$T/schluessel.txt" "$T/neu.env") > "$T/zweimal" 2>&1 && fehl "nicht leeres Ziel überschrieben"
grep -q 'nicht leer' "$T/zweimal" || fehl "Meldung bei nicht leerem Ziel"
ok "eingespielt; ein nicht leeres Projekt wird nie überschrieben"

# --- Funktioniert das neue Projekt wirklich? Anmelden mit dem alten Passwort, Akte und Datei lesen ---
curl --fail-with-body -sS -H "apikey: $ANON" -H 'Content-Type: application/json' -d '{"email":"buero@test.invalid","password":"Test-Passwort-77"}' \
  "http://127.0.0.1:8792/auth/v1/token?grant_type=password" | jq -r '"Authorization: Bearer " + .access_token' > "$T/buero_neu"
curl --fail-with-body -sS -H @"$T/buero_neu" "http://127.0.0.1:8792/storage/v1/object/authenticated/personalakte/$org/$dv/anmeldung/a.pdf" | cmp - "$T/a.pdf" || fehl "Datei als Büro"
[ "$(sql neu -c "select testhilfe.als('$hr'); select count(*) from public.mitarbeiter" | tail -1)" -ge 1 ] || fehl "Büro sieht niemanden"
ohne="$(sql neu -c "set role anon; select count(*) from public.mitarbeiter" 2>/dev/null || echo gesperrt)"
[[ "$ohne" = 0 || "$ohne" = gesperrt ]] || fehl "ohne Anmeldung sichtbar"
ok "im neuen Projekt: Anmeldung mit altem Passwort, Akte und Datei lesbar"
echo "Alle Tests bestanden."
