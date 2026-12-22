-- Demo-Grenzen: Speicher je Demo-Firma (Migration 050) und Anzahl Demos pro Tag (Migration 048)
begin;
do $$
declare
  besucher uuid := gen_random_uuid();
  besucher2 uuid := gen_random_uuid();
  hr uuid := testhilfe.benutzer('hr');
  vorlage uuid := 'de000000-0000-0000-0000-000000000001';
  org uuid; org2 uuid; dv uuid; dv2 uuid; n int;
  pfad text;
begin
  insert into auth.users (id, email, aud, role, raw_app_meta_data) values
    (besucher, 'demo-' || left(besucher::text, 8) || '@test.invalid', 'authenticated', 'authenticated', '{"demo": true}'),
    (besucher2, 'demo-' || left(besucher2::text, 8) || '@test.invalid', 'authenticated', 'authenticated', '{"demo": true}');
  perform testhilfe.als_dienst();
  select a.organisation_id into org from public.demo_firma_anlegen(besucher, 'Speicher Test') a;
  select a.organisation_id into org2 from public.demo_firma_anlegen(besucher2, 'Speicher Test 2') a;
  perform testhilfe.zurueck();
  select id into dv from public.dienstverhaeltnis where organisation_id = org order by eintritt limit 1;
  select id into dv2 from public.dienstverhaeltnis where organisation_id = org2 order by eintritt limit 1;

  -- Leere Demo: Hochladen erlaubt
  perform testhilfe.als(besucher);
  perform testhilfe.pruefe(not public.demo_speicher_voll(), 'leere Demo: Speicher frei');
  insert into storage.objects (bucket_id, name, metadata)
  values ('personalakte', org || '/' || dv || '/onboarding/erste.pdf', '{"size":1000,"mimetype":"application/pdf"}');
  perform testhilfe.zurueck();
  perform testhilfe.pruefe(exists (select 1 from storage.objects where name = org || '/' || dv || '/onboarding/erste.pdf'), 'erste Datei hochgeladen');

  -- 49 weitere (zusammen 50): danach ist Schluss
  insert into storage.objects (bucket_id, name, metadata)
  select 'personalakte', org || '/' || dv || '/onboarding/f' || i || '.pdf', '{"size":1000,"mimetype":"application/pdf"}'::jsonb
  from generate_series(1, 48) i;
  perform testhilfe.als(besucher);
  perform testhilfe.pruefe(not public.demo_speicher_voll(), '49 Dateien: noch frei');
  insert into storage.objects (bucket_id, name, metadata)
  values ('personalakte', org || '/' || dv || '/onboarding/fuenfzigste.pdf', '{"size":1000,"mimetype":"application/pdf"}');
  perform testhilfe.pruefe(public.demo_speicher_voll(), '50 Dateien: Speicher voll');
  pfad := org || '/' || dv || '/onboarding/zu-viel.pdf';
  perform testhilfe.erwarte_fehler(format(
    'insert into storage.objects (bucket_id, name, metadata) values (''personalakte'', %L, ''{"size":1000}'')', pfad),
    'row-level security');
  perform testhilfe.zurueck();
  select count(*) into n from storage.objects where bucket_id = 'personalakte' and name like org || '/%';
  perform testhilfe.pruefe(n = 50, format('höchstens 50 Dateien je Demo (%s)', n));

  -- Größengrenze: wenige Dateien, aber zusammen 100 MB
  insert into storage.objects (bucket_id, name, metadata)
  select 'personalakte', org2 || '/' || dv2 || '/onboarding/gross' || i || '.pdf', '{"size":10485760,"mimetype":"application/pdf"}'::jsonb
  from generate_series(1, 10) i;
  perform testhilfe.als(besucher2);
  perform testhilfe.pruefe(public.demo_speicher_voll(), '100 MB erreicht: Speicher voll');
  perform testhilfe.erwarte_fehler(format(
    'insert into storage.objects (bucket_id, name, metadata) values (''personalakte'', %L, ''{"size":1000}'')',
    org2 || '/' || dv2 || '/onboarding/klein.pdf'), 'row-level security');
  -- Die andere Demo-Firma bleibt für ihn tabu (eigener Firmenordner wie bisher)
  perform testhilfe.erwarte_fehler(format(
    'insert into storage.objects (bucket_id, name, metadata) values (''personalakte'', %L, ''{"size":1000}'')',
    vorlage || '/' || dv2 || '/onboarding/fremd.pdf'), 'row-level security');
  perform testhilfe.zurueck();

  -- Echte Firma: keine Grenze
  insert into storage.objects (bucket_id, name, metadata)
  select 'personalakte', vorlage || '/' || gen_random_uuid() || '/onboarding/viel' || i || '.pdf', '{"size":10485760}'::jsonb
  from generate_series(1, 60) i;
  perform testhilfe.pruefe(app.demo_speicher_frei(vorlage), 'echte Firma: Speicher nie voll');
  perform testhilfe.als(hr);
  perform testhilfe.pruefe(not public.demo_speicher_voll(), 'echte Firma: App meldet nie „voll“');
  perform testhilfe.zurueck();

  -- Rechte
  perform testhilfe.pruefe(not has_function_privilege('anon', 'public.demo_speicher_voll()', 'execute'), 'nicht angemeldet: keine Abfrage');
  perform testhilfe.pruefe(has_function_privilege('authenticated', 'app.demo_speicher_frei(uuid)', 'execute'), 'Regel darf die Prüfung aufrufen');
  perform testhilfe.pruefe(has_function_privilege('service_role', 'public.demo_speicher_frei_dienst(uuid)', 'execute'), 'Dienst darf den Speicher prüfen');
  perform testhilfe.pruefe(not has_function_privilege('authenticated', 'public.demo_speicher_frei_dienst(uuid)', 'execute')
    and not has_function_privilege('anon', 'public.demo_speicher_frei_dienst(uuid)', 'execute'), 'App kann die Dienst-Prüfung nicht aufrufen');
  perform testhilfe.als_dienst();
  perform testhilfe.pruefe(not public.demo_speicher_frei_dienst(org) and public.demo_speicher_frei_dienst(vorlage),
    'Dienst-Prüfung: volle Demo gesperrt, echte Firma frei');
  perform testhilfe.zurueck();

  -- Anzahl Demos: 3 pro Anschluss und Tag, insgesamt 50 pro Tag.
  -- Echte Anfragen des Tages vorher entfernen, damit sie den Test nicht stören (am Ende rollback).
  delete from app.demo_anfrage where angelegt_am > now() - interval '2 days';
  perform testhilfe.als_dienst();
  perform public.demo_platz_reservieren('grenze-ip');
  perform public.demo_platz_reservieren('grenze-ip');
  perform public.demo_platz_reservieren('grenze-ip');
  perform testhilfe.erwarte_fehler('select public.demo_platz_reservieren(''grenze-ip'')', 'mehrere Demos');
  perform public.demo_platz_reservieren('andere-ip');  -- anderer Anschluss geht noch
  perform testhilfe.zurueck();
  -- Gestrige Einträge zählen nicht mehr
  update app.demo_anfrage set angelegt_am = now() - interval '25 hours' where ip_hash = 'grenze-ip';
  perform testhilfe.als_dienst();
  perform public.demo_platz_reservieren('grenze-ip');
  perform testhilfe.zurueck();
  -- Tagesgrenze: bis 50 auffüllen, dann lehnt die Datenbank jeden ab, auch ohne bekannten Anschluss
  select count(*) into n from app.demo_anfrage where angelegt_am > now() - interval '1 day';
  insert into app.demo_anfrage (ip_hash) select 'fuell-' || i from generate_series(1, greatest(0, 50 - n)) i;
  perform testhilfe.als_dienst();
  perform testhilfe.erwarte_fehler('select public.demo_platz_reservieren(''neue-ip'')', 'sehr viele Demos');
  perform testhilfe.erwarte_fehler('select public.demo_platz_reservieren(null)', 'sehr viele Demos');
  perform testhilfe.zurueck();

  raise notice 'Demo-Grenzen: alle Prüfungen bestanden';
end $$;
select 'alle Tests bestanden' as ergebnis;
rollback;
