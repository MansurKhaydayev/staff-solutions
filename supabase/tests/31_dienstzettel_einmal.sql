-- Dienstzettel nur einmal (Migration 054): Vorgangsnummer, Hinweis auf mögliche doppelte Personen mit den Grenzen
-- jeder Rolle, Längen und druckbare Zeichen. Gleichzeitiges Senden prüft tests/datenbank/gleichzeitig.sh.
begin;
do $$
declare
  org uuid := 'de000000-0000-0000-0000-000000000001';
  leoben uuid := 'de000000-0000-0000-0000-0000000000e1';
  anderer uuid;
  service uuid := 'de000000-0000-0000-0000-0000000000f1';
  hr uuid := testhilfe.benutzer('hr');
  hr2 uuid := testhilfe.benutzer('hr');
  sl uuid := testhilfe.benutzer('standortleitung', array['de000000-0000-0000-0000-0000000000e1']::uuid[]);
  sl2 uuid;
  bl uuid;
  verw uuid := testhilfe.benutzer('verwaltung');
  demo_admin uuid := gen_random_uuid(); demo uuid;
  a jsonb; b jsonb; r jsonb; v uuid; v2 uuid; dv uuid; dv2 uuid; ma uuid; n int; m int; t text;
begin
  select id into anderer from public.standort where organisation_id = org and art = 'standort' and id <> leoben limit 1;
  sl2 := testhilfe.benutzer('standortleitung', array[anderer]);
  bl := testhilfe.benutzer('bereichsleitung', array[leoben]);
  a := jsonb_build_object('p_standort_id', leoben, 'p_funktion_id', service, 'p_vorname', 'Öznur', 'p_nachname', 'Prüf Fall',
    'p_eintritt', app.heute_wien() + 10, 'p_beschaeftigungsart', 'teilzeit', 'p_wochenstunden', 20, 'p_arbeitstage_woche', 5,
    'p_netto', 1000, 'p_anrede', 'Frau', 'p_geburtsdatum', '1991-02-03', 'p_strasse', 'Testgasse 1', 'p_plz', '8010',
    'p_ort', 'Graz', 'p_telefon', '+43 660 1234567', 'p_email', 'Test@Example.com', 'p_staatsangehoerigkeit', 'Österreich',
    'p_iban', 'AT611904300234573201', 'p_sv_nummer', '1238010190', 'p_sonderzahlung', true, 'p_bic', 'GIBAATWWXXX');

  -- ----- 1. Vorgangsnummer ----------------------------------------------
  v := gen_random_uuid();
  perform testhilfe.als(hr);
  r := public.dienstzettel_speichern(v, a);
  dv := (r ->> 'dienstverhaeltnis_id')::uuid;
  perform testhilfe.pruefe(dv is not null and not r ? 'wiederholt' and not r ? 'doppelt', 'erstes Speichern legt an');
  r := public.dienstzettel_speichern(v, a);
  perform testhilfe.pruefe(r = jsonb_build_object('dienstverhaeltnis_id', dv, 'wiederholt', true), 'zweites Senden: dieselbe Akte');
  perform testhilfe.zurueck();
  select count(*) into n from public.mitarbeiter where nachname = 'Prüf Fall';
  perform testhilfe.pruefe(n = 1, 'nur eine Person');
  perform testhilfe.pruefe((select d.sonderzahlung and m1.email = 'test@example.com' and x.bic = 'GIBAATWWXXX' and x.sv_nummer = '1238010190'
    from public.dienstverhaeltnis d join public.mitarbeiter m1 on m1.id = d.mitarbeiter_id
    join public.mitarbeiter_sensibel x on x.mitarbeiter_id = m1.id where d.id = dv), 'alle Angaben kommen an');
  perform testhilfe.als(hr2);
  perform testhilfe.erwarte_fehler(format('select public.dienstzettel_speichern(%L, %L)', v, a), 'konnte nicht gespeichert werden');
  perform testhilfe.erwarte_fehler(format('select public.dienstzettel_speichern(null, %L)', a), 'fehlen');
  perform testhilfe.erwarte_fehler('select * from app.erfassung_vorgang', 'permission denied');
  perform testhilfe.erwarte_fehler(format('select app.dienstzettel_doppelte(%L)', dv), 'permission denied');
  perform testhilfe.zurueck();
  perform testhilfe.pruefe(not has_function_privilege('anon', 'public.dienstzettel_speichern(uuid, jsonb, boolean)', 'execute'), 'nicht angemeldet: kein Aufruf');
  perform testhilfe.pruefe((select relrowsecurity from pg_class where oid = 'app.erfassung_vorgang'::regclass), 'RLS an');

  -- ----- 2. Doppelte Person ----------------------------------------------
  select count(*) into m from public.audit_log;
  v2 := gen_random_uuid();
  perform testhilfe.als(hr);
  r := public.dienstzettel_speichern(v2, a);
  perform testhilfe.pruefe(jsonb_array_length(r -> 'doppelt') = 1 and r #>> '{doppelt,0,dienstverhaeltnis_id}' = dv::text
    and r #>> '{doppelt,0,nachname}' = 'Prüf Fall' and r #> '{doppelt,0}' ? 'arbeitsort' and not r ? 'dienstverhaeltnis_id', 'Büro: Hinweis');
  perform testhilfe.zurueck();
  perform testhilfe.pruefe((select count(*) from public.mitarbeiter where nachname = 'Prüf Fall') = 1
    and (select count(*) from public.audit_log) = m
    and not exists (select 1 from app.erfassung_vorgang where vorgang = v2), 'mit Hinweis wird nichts gespeichert');

  perform testhilfe.als(hr);
  -- Name ohne Groß/Klein und Leerzeichen, anderes Geburtsdatum ist eine andere Person, gleiche Nummer genügt
  b := a - 'p_sv_nummer' || '{"p_sv_nummer_nachreichen": true}';
  r := public.dienstzettel_speichern(gen_random_uuid(), b || '{"p_vorname": " öZNUR ", "p_nachname": "PRÜF  fall"}');
  perform testhilfe.pruefe(r ? 'doppelt', 'Name in anderer Schreibweise');
  r := public.dienstzettel_speichern(gen_random_uuid(), a || '{"p_vorname": "Ganz", "p_nachname": "Anders", "p_geburtsdatum": "1980-01-01"}');
  perform testhilfe.pruefe(r #>> '{doppelt,0,dienstverhaeltnis_id}' = dv::text, 'gleiche Versicherungsnummer');
  r := public.dienstzettel_speichern(gen_random_uuid(), b || '{"p_geburtsdatum": "1980-01-01"}');
  perform testhilfe.pruefe(r ? 'dienstverhaeltnis_id', 'gleicher Name, anderes Geburtsdatum: kein Hinweis');
  -- Trotzdem anlegen (Wiedereinstellung), und auch das nur einmal
  r := public.dienstzettel_speichern(v2, a, true);
  dv2 := (r ->> 'dienstverhaeltnis_id')::uuid;
  perform testhilfe.pruefe(dv2 is not null and dv2 <> dv, 'trotzdem neu anlegen');
  r := public.dienstzettel_speichern(v2, a, true);
  perform testhilfe.pruefe((r ->> 'dienstverhaeltnis_id')::uuid = dv2 and (r ->> 'wiederholt')::boolean, 'trotzdem, zweites Senden');
  -- Höchstens 5
  for n in 1 .. 5 loop perform public.dienstzettel_speichern(gen_random_uuid(), a, true); end loop;
  r := public.dienstzettel_speichern(gen_random_uuid(), a);
  perform testhilfe.pruefe(jsonb_array_length(r -> 'doppelt') = 5, 'höchstens 5 Treffer');
  perform testhilfe.zurueck();

  -- ----- 3. Rollen: Auskunft nur, soweit man die Akte sehen darf -----------
  -- Studioleitung sieht weder Geburtsdatum noch Versicherungsnummer: nur der Name zählt
  perform testhilfe.als(sl);
  r := public.dienstzettel_speichern(gen_random_uuid(), a || '{"p_geburtsdatum": "1980-01-01"}');
  perform testhilfe.pruefe(r ? 'doppelt' and not (r #> '{doppelt,0}') ? 'geburtsdatum', 'Studioleitung: gleicher Name genügt');
  r := public.dienstzettel_speichern(gen_random_uuid(), a || '{"p_vorname": "Ganz", "p_nachname": "Neu"}');
  perform testhilfe.pruefe(r ? 'dienstverhaeltnis_id', 'Studioleitung: gleiche Versicherungsnummer wird nicht verraten');
  perform testhilfe.zurueck();
  -- Regionalleitung sieht Personendaten: Name und Geburtsdatum, aber keine Versicherungsnummer
  perform testhilfe.als(bl);
  perform testhilfe.pruefe(public.dienstzettel_speichern(gen_random_uuid(), a) ? 'doppelt', 'Regionalleitung: Name und Geburtsdatum');
  perform testhilfe.pruefe(public.dienstzettel_speichern(gen_random_uuid(), a || '{"p_geburtsdatum": "1979-01-01"}') ? 'dienstverhaeltnis_id',
    'Regionalleitung: anderes Geburtsdatum');
  perform testhilfe.zurueck();
  -- Leitung eines anderen Standorts: keine Auskunft, es wird einfach angelegt
  perform testhilfe.als(sl2);
  r := public.dienstzettel_speichern(gen_random_uuid(), a || jsonb_build_object('p_standort_id', anderer));
  perform testhilfe.pruefe(r ? 'dienstverhaeltnis_id', 'fremder Standort: keine Auskunft');
  -- Ohne Erlaubnis zum Anlegen: Fehler statt Auskunft
  perform testhilfe.erwarte_fehler(format('select public.dienstzettel_speichern(%L, %L)', gen_random_uuid(), a), 'nicht zuständig');
  perform testhilfe.zurueck();
  perform testhilfe.als(verw);
  perform testhilfe.erwarte_fehler(format('select public.dienstzettel_speichern(%L, %L)', gen_random_uuid(), a), 'keine Mitarbeiter anlegen');
  perform testhilfe.zurueck();

  -- ----- 4. Längen und Schrift ---------------------------------------------
  perform testhilfe.als(hr);
  b := a - 'p_sv_nummer' || '{"p_sv_nummer_nachreichen": true}';
  foreach t in array array['p_vorname:100:Vorname', 'p_nachname:100:Nachname', 'p_strasse:120:Straße', 'p_ort:80:Ort',
      'p_staatsangehoerigkeit:60:Staatsangehörigkeit', 'p_bic:11:BIC'] loop
    perform testhilfe.erwarte_fehler(format('select public.dienstzettel_speichern(%L, %L, true)', gen_random_uuid(),
      b || jsonb_build_object(split_part(t, ':', 1), repeat('x', split_part(t, ':', 2)::int + 1))),
      split_part(t, ':', 3) || ': höchstens ' || split_part(t, ':', 2) || ' Zeichen.');
    r := public.dienstzettel_speichern(gen_random_uuid(), b || jsonb_build_object(split_part(t, ':', 1), repeat('x', split_part(t, ':', 2)::int)), true);
    perform testhilfe.pruefe(r ? 'dienstverhaeltnis_id', 'genau an der Grenze: ' || t);
  end loop;
  perform testhilfe.erwarte_fehler(format('select public.dienstzettel_speichern(%L, %L, true)', gen_random_uuid(),
    b || jsonb_build_object('p_telefon', repeat('1', 31))), 'Telefonnummer: höchstens 30');
  perform testhilfe.erwarte_fehler(format('select public.dienstzettel_speichern(%L, %L, true)', gen_random_uuid(),
    b || jsonb_build_object('p_email', repeat('x', 250) || '@a.at')), 'E-Mail-Adresse: höchstens 254');
  foreach t in array array['محمد', '张伟', 'Mia 😀', E'\u200B', 'דוד', E'Mi\u00ADa'] loop
    perform testhilfe.erwarte_fehler(format('select public.dienstzettel_speichern(%L, %L, true)', gen_random_uuid(),
      b || jsonb_build_object('p_vorname', t)), 'Vorname: Bitte in lateinischen Buchstaben');
  end loop;
  perform testhilfe.erwarte_fehler(format('select public.dienstzettel_speichern(%L, %L, true)', gen_random_uuid(),
    b || '{"p_email": "👻@example.com"}'), 'E-Mail-Adresse ist ungültig');
  perform testhilfe.zurueck();
  -- Dieselben Beispiele prüft tests/unit/saeubern.test.mjs mit der App
  foreach t in array array['Nguyễn Thị Hồng', 'Łukasz Żółć', 'Yılmaz Şahin İğde', 'Þórður Æðey', 'Ștefan Țurcanu', 'O’Brien', 'D''Angelo',
      'Müller-Lüdenscheidt', 'Đorđević', 'Шевченко', 'Παπαδόπουλος', 'Straße 1/2–3', '„Haus“ …', 'Dvořák ẞ', 'Məmmədov Əli', 'Oʻtkir Gʼulom'] loop
    perform testhilfe.pruefe(app.druckbar(t), 'druckbar: ' || t);
  end loop;
  foreach t in array array['محمد', '张伟', 'דוד', 'नेहा', '한국', '😀', E'a\u200Bb', E'a\u00ADb', E'\uFEFF', E'a\tb', 'ﬁ'] loop
    perform testhilfe.pruefe(not app.druckbar(t), 'nicht druckbar: ' || t);
  end loop;

  -- Alte, zu lange Einträge bleiben bearbeitbar, solange das Feld selbst gleich bleibt
  select mitarbeiter_id into ma from public.dienstverhaeltnis where id = dv;
  alter table public.mitarbeiter disable trigger laenge_und_schrift;
  perform set_config('app.stammdaten_freigabe', 'an', true);
  update public.mitarbeiter set strasse = repeat('y', 300), vorname = 'محمد' where id = ma;
  perform set_config('app.stammdaten_freigabe', 'aus', true);
  alter table public.mitarbeiter enable trigger laenge_und_schrift;
  perform testhilfe.als(hr);
  perform public.stammdaten_aendern(ma, '{"ort": "Leoben"}', app.heute_wien(), 'Umzug');
  perform testhilfe.erwarte_fehler(format('select public.stammdaten_aendern(%L, %L, app.heute_wien(), ''Umzug'')', ma,
    jsonb_build_object('strasse', repeat('y', 299))), 'Straße: höchstens 120');
  perform testhilfe.erwarte_fehler(format('select public.stammdaten_aendern(%L, %L, app.heute_wien(), ''Name'')', ma, '{"nachname": "张"}'), 'Reisepass');
  perform public.stammdaten_aendern(ma, '{"vorname": "Mohamed"}', app.heute_wien(), 'Reisepass');
  perform testhilfe.zurueck();
  perform testhilfe.pruefe((select ort = 'Leoben' and vorname = 'Mohamed' and length(strasse) = 300 from public.mitarbeiter where id = ma), 'alter Eintrag geändert');

  -- ----- 5. Löschen -------------------------------------------------------
  -- Vorgänge werden nach 7 Tagen beim nächsten Speichern gelöscht, die Akte bleibt
  update app.erfassung_vorgang set created_at = now() - interval '8 days' where vorgang = v2;
  perform testhilfe.als(hr);
  perform public.dienstzettel_speichern(gen_random_uuid(), a, true);
  perform testhilfe.zurueck();
  perform testhilfe.pruefe(not exists (select 1 from app.erfassung_vorgang where vorgang = v2)
    and exists (select 1 from app.erfassung_vorgang where vorgang = v)
    and exists (select 1 from public.dienstverhaeltnis where id = dv2), 'alte Vorgänge weg, Akte bleibt');
  -- Mit dem Zugang oder dem Dienstverhältnis verschwindet auch der Vorgang; eine Demo-Firma mit Vorgang ist ganz löschbar
  update app.erfassung_vorgang set user_id = verw where vorgang = v;
  delete from auth.users where id = verw;
  perform testhilfe.pruefe(not exists (select 1 from app.erfassung_vorgang where vorgang = v), 'Zugang gelöscht, Vorgang weg');

  insert into auth.users (id, email, aud, role, raw_app_meta_data)
  values (demo_admin, 'demo-einmal@test.invalid', 'authenticated', 'authenticated', '{"demo": true}');
  select organisation_id into demo from app.demo_firma_anlegen(demo_admin, 'Einmal GmbH');
  perform testhilfe.als(demo_admin);
  r := public.dienstzettel_speichern(gen_random_uuid(), a || jsonb_build_object(
    'p_standort_id', (select s.id from public.standort s where s.art = 'standort' limit 1),
    'p_funktion_id', (select f.id from public.funktion f where f.name = 'Servicekraft')));
  perform testhilfe.pruefe(r ? 'dienstverhaeltnis_id', 'Demo: andere Firmen zählen nicht als doppelt');
  perform testhilfe.zurueck();
  perform app.demo_loeschen(demo);
  perform testhilfe.pruefe(not exists (select 1 from public.organisation where id = demo)
    and not exists (select 1 from app.erfassung_vorgang where user_id = demo_admin)
    and not exists (select 1 from auth.users where id = demo_admin), 'Demo-Firma mit Vorgang ganz gelöscht');

  raise notice 'alle Tests bestanden';
end $$;
rollback;
