-- Demo mit E-Mail-Bestätigung (Migration 052): hat der Zugang schon eine Firma (nur für den Dienst), nur nie bestätigte Demo-Zugänge ohne Firma werden gelöscht
begin;
do $$
declare
  offen uuid := gen_random_uuid();
  bestaetigt uuid := gen_random_uuid();
  echt uuid := gen_random_uuid();
  selbst uuid := gen_random_uuid();
  mit_firma uuid := gen_random_uuid();
  hr uuid := testhilfe.benutzer('hr');
  k text := left(gen_random_uuid()::text, 8);
begin
  insert into auth.users (id, email, aud, role, email_confirmed_at, raw_app_meta_data, raw_user_meta_data) values
    (offen, 'offen-' || k || '@test.invalid', 'authenticated', 'authenticated', null, '{"demo": true}', '{}'),
    (bestaetigt, 'bestaetigt-' || k || '@test.invalid', 'authenticated', 'authenticated', now(), '{"demo": true}', '{}'),
    (echt, 'echt-' || k || '@test.invalid', 'authenticated', 'authenticated', null, '{}', '{}'),
    -- user_metadata kann der Benutzer selbst setzen: zählt nicht
    (selbst, 'selbst-' || k || '@test.invalid', 'authenticated', 'authenticated', null, '{}', '{"demo": true}'),
    (mit_firma, 'firma-' || k || '@test.invalid', 'authenticated', 'authenticated', null, '{"demo": true}', '{}');
  insert into public.profil (user_id, organisation_id, rolle)
  values (mit_firma, 'de000000-0000-0000-0000-000000000001', 'admin');

  -- Rechte: weder angemeldet noch als Besucher
  perform testhilfe.als(hr);
  perform testhilfe.erwarte_fehler(format('select public.demo_unbestaetigt_loeschen(%L)', 'offen-' || k || '@test.invalid'), 'permission denied');
  perform testhilfe.erwarte_fehler(format('select public.demo_hat_firma(%L)', hr), 'permission denied');
  perform testhilfe.zurueck();
  perform testhilfe.pruefe(not has_function_privilege('anon', 'public.demo_hat_firma(uuid)', 'execute'), 'Besucher dürfen nicht nach der Firma fragen');
  perform testhilfe.pruefe(not has_function_privilege('authenticated', 'public.demo_hat_firma(uuid)', 'execute'), 'Angemeldete dürfen nicht nach der Firma fragen');
  perform testhilfe.pruefe(not has_function_privilege('anon', 'public.demo_unbestaetigt_loeschen(text)', 'execute'), 'Besucher dürfen nicht löschen');
  perform testhilfe.pruefe(not has_function_privilege('authenticated', 'app.demo_unbestaetigt_loeschen(text)', 'execute'), 'Angemeldete dürfen nicht löschen');

  perform testhilfe.als_dienst();
  perform testhilfe.pruefe(public.demo_hat_firma(mit_firma), 'Zugang mit Firma: ja');
  perform testhilfe.pruefe(public.demo_hat_firma(bestaetigt) is false, 'Zugang ohne Firma: nein');
  perform testhilfe.pruefe(public.demo_hat_firma(null) is false, 'ohne Angabe: nein');
  perform testhilfe.pruefe(not public.demo_unbestaetigt_loeschen('bestaetigt-' || k || '@test.invalid'), 'bestätigt: bleibt');
  perform testhilfe.pruefe(not public.demo_unbestaetigt_loeschen('echt-' || k || '@test.invalid'), 'echter Zugang: bleibt');
  perform testhilfe.pruefe(not public.demo_unbestaetigt_loeschen('selbst-' || k || '@test.invalid'), 'Merkmal selbst gesetzt: bleibt');
  perform testhilfe.pruefe(not public.demo_unbestaetigt_loeschen('firma-' || k || '@test.invalid'), 'mit Firma: bleibt');
  perform testhilfe.pruefe(not public.demo_unbestaetigt_loeschen('niemand-' || k || '@test.invalid'), 'unbekannt: nichts gelöscht');
  perform testhilfe.pruefe(not public.demo_unbestaetigt_loeschen(null), 'leer: nichts gelöscht');
  perform testhilfe.pruefe(public.demo_unbestaetigt_loeschen(' Offen-' || k || '@Test.invalid '), 'unbestätigt: gelöscht (Groß/klein egal)');
  perform testhilfe.pruefe(not public.demo_unbestaetigt_loeschen('offen-' || k || '@test.invalid'), 'zweites Mal: nichts mehr da');
  perform testhilfe.zurueck();

  perform testhilfe.pruefe(not exists (select 1 from auth.users where id = offen), 'unbestätigter Zugang ist weg');
  perform testhilfe.pruefe((select count(*) from auth.users where id in (bestaetigt, echt, selbst, mit_firma)) = 4, 'alle anderen sind noch da');

  raise notice 'Demo-Bestätigung: alle Prüfungen bestanden';
end $$;
select 'alle Tests bestanden' as ergebnis;
rollback;
