-- Kleine Sicherungen (Migration 053): Protokoll für Rechte und Einstellungen, letzter Admin, Tag in Wien,
-- Rechte an Funktionen, Dienstvertrag nicht ersetzbar, Ablehnung nur einmal, Probearbeit nur mit Leitungsrolle.
-- Dazu Angriffe auf die Rechte: eigene Rolle, fremde Firma, nicht angemeldet, entzogener Zugang.
-- Gleichzeitige Zugriffe prüft tests/datenbank/gleichzeitig.sh.
begin;
do $$
declare
  org uuid := 'de000000-0000-0000-0000-000000000001';
  org2 uuid;
  leoben uuid := 'de000000-0000-0000-0000-0000000000e1';
  admin1 uuid := testhilfe.benutzer('admin');
  hr uuid := testhilfe.benutzer('hr');
  sl uuid := testhilfe.benutzer('standortleitung', array['de000000-0000-0000-0000-0000000000e1']::uuid[]);
  bl uuid := testhilfe.benutzer('bereichsleitung', array['de000000-0000-0000-0000-0000000000e1']::uuid[]);
  buch uuid := testhilfe.benutzer('buchhaltung');
  demo_admin uuid := gen_random_uuid();
  dv uuid; ma uuid; vertrag uuid; pflicht uuid; frei uuid; a uuid; b uuid; probe uuid;
  h text := repeat('ab', 32);
  n int; m int; r record; t text; ging boolean;
begin
  -- Nur die Testperson ist Admin der Vorlage-Firma
  update public.profil set rolle = 'hr' where organisation_id = org and rolle = 'admin' and user_id <> admin1;
  dv := testhilfe.mitarbeiter_anlegen(hr, leoben, 'de000000-0000-0000-0000-0000000000f1');
  select mitarbeiter_id into ma from public.dienstverhaeltnis where id = dv;

  -- ----- 1. Protokoll -------------------------------------------------
  select count(*) into n from public.audit_log;
  perform testhilfe.als(admin1);
  update public.profil set rolle = 'verwaltung' where user_id = buch;
  update public.rollen_recht set sieht_entgelt = not sieht_entgelt where organisation_id = org and rolle = 'verwaltung';
  delete from public.zustaendigkeit where user_id = bl;
  insert into public.zustaendigkeit (organisation_id, user_id, standort_id) values (org, bl, leoben);
  update public.organisation set max_stunden_tag = 9 where id = org;
  update public.lohnverrechner set email = 'neu@example.com' where organisation_id = org;
  update public.funktion set leiterzulage_moeglich = not leiterzulage_moeglich where id = 'de000000-0000-0000-0000-0000000000f1';
  update public.standort set vertragsbezeichnung = 'Test' where id = leoben;
  update public.gesellschaft set strasse = 'Testgasse 9' where id = 'de000000-0000-0000-0000-0000000000d2';
  update public.brutto_tabelle set brutto = brutto + 1 where organisation_id = org;
  for t in select unnest(array['profil', 'rollen_recht', 'zustaendigkeit', 'organisation', 'lohnverrechner', 'funktion',
      'standort', 'gesellschaft', 'brutto_tabelle']) loop
    perform testhilfe.pruefe(exists (select 1 from public.audit_log where tabelle = t and user_id = admin1 and organisation_id = org),
      'Protokoll für ' || t);
  end loop;
  perform testhilfe.pruefe((select datensatz_id = buch and alt ->> 'rolle' = 'buchhaltung' and neu ->> 'rolle' = 'verwaltung'
    from public.audit_log where tabelle = 'profil' and aktion = 'UPDATE' and user_id = admin1), 'Rollenwechsel mit Person, vorher und nachher');
  perform testhilfe.pruefe((select count(*) = 2 from public.audit_log where tabelle = 'zustaendigkeit' and user_id = admin1
    and datensatz_id = bl), 'Zuständigkeit: entfernt und angelegt');
  perform testhilfe.pruefe((select datensatz_id = org from public.audit_log where tabelle = 'organisation' and user_id = admin1),
    'Firma ist selbst der Datensatz');
  -- Speichern ohne Änderung schreibt nichts, „Analyse herunterladen“ nur seinen eigenen Eintrag
  select count(*) into n from public.audit_log;
  update public.organisation set max_stunden_tag = 9 where id = org;
  perform testhilfe.pruefe((select count(*) from public.audit_log) = n, 'ohne Änderung kein Eintrag');
  perform public.analyse_recht_setzen('buchhaltung', not (select darf_analyse_export from public.rollen_recht
    where organisation_id = org and rolle = 'buchhaltung'));
  perform testhilfe.pruefe((select count(*) from public.audit_log) = n + 1, 'Analyse-Recht: genau ein Eintrag');
  -- Protokoll lesen wie bisher nur die Zentrale, ändern niemand
  begin
    delete from public.audit_log;
    raise exception 'FEHLER: Protokoll war löschbar';
  exception when insufficient_privilege then null;
  end;
  perform testhilfe.zurueck();
  foreach a in array array[sl, bl, buch] loop
    perform testhilfe.als(a);
    perform testhilfe.pruefe(not exists (select 1 from public.audit_log), 'Leitung und Buchhaltung sehen kein Protokoll');
    perform testhilfe.zurueck();
  end loop;
  update public.profil set rolle = 'buchhaltung' where user_id = buch;

  -- Demo-Firma: Anlegen und Löschen hinterlassen nichts, was der Besucher selbst ändert, steht drin
  insert into auth.users (id, email, aud, role, raw_app_meta_data)
  values (demo_admin, 'demo-30@test.invalid', 'authenticated', 'authenticated', '{"demo": true}');
  perform testhilfe.als_dienst();
  select x.organisation_id into org2 from public.demo_firma_anlegen(demo_admin, 'Firma B') x;
  perform testhilfe.zurueck();
  perform testhilfe.pruefe(not exists (select 1 from public.audit_log where organisation_id = org2 and tabelle in ('profil',
    'rollen_recht', 'zustaendigkeit', 'organisation', 'lohnverrechner', 'funktion', 'standort', 'gesellschaft', 'brutto_tabelle')),
    'Demo anlegen: keine Einträge durch das Kopieren der Vorlage');
  perform testhilfe.als(demo_admin);
  update public.lohnverrechner set email = 'demo@example.com' where organisation_id = org2;
  perform testhilfe.pruefe(exists (select 1 from public.audit_log where tabelle = 'lohnverrechner'), 'Demo: eigene Änderung im Protokoll');
  perform testhilfe.pruefe(not exists (select 1 from public.audit_log where organisation_id <> org2), 'Demo sieht nur ihr eigenes Protokoll');

  -- ----- 2. Letzter Admin und Angriffe auf die Rolle ---------------------
  perform testhilfe.erwarte_fehler(format('update public.profil set rolle = ''hr'' where user_id = %L', demo_admin), 'mindestens einen Admin');
  perform testhilfe.erwarte_fehler(format('delete from public.profil where user_id = %L', demo_admin), 'mindestens einen Admin');
  perform testhilfe.erwarte_fehler(format('update public.profil set organisation_id = %L where user_id = %L', org, demo_admin), 'row-level security');
  perform testhilfe.erwarte_fehler(format('insert into public.profil (user_id, organisation_id, rolle) values (%L, %L, ''admin'')',
    gen_random_uuid(), org), 'row-level security');
  perform testhilfe.erwarte_fehler(format('update public.organisation set id = %L where id = %L', gen_random_uuid(), org2), 'row-level security');
  perform testhilfe.zurueck();
  -- Betreiber löscht die Demo samt letztem Admin: geht, ohne Protokollreste
  update public.organisation set demo_bis = now() - interval '1 minute' where id = org2;
  perform testhilfe.als_dienst();
  perform public.demo_loeschen(org2);
  perform testhilfe.zurueck();
  perform testhilfe.pruefe(not exists (select 1 from public.organisation where id = org2)
    and not exists (select 1 from public.profil where user_id = demo_admin)
    and not exists (select 1 from public.audit_log where organisation_id = org2), 'Demo samt Protokoll gelöscht');

  perform testhilfe.als(admin1);
  perform testhilfe.erwarte_fehler(format('update public.profil set rolle = ''mitarbeiter'' where user_id = %L', admin1), 'mindestens einen Admin');
  update public.profil set rolle = 'admin' where user_id = hr;
  perform testhilfe.erwarte_fehler('update public.profil set rolle = ''mitarbeiter'' where rolle = ''admin''', 'mindestens einen Admin');
  update public.profil set rolle = 'hr' where user_id = hr;  -- es bleibt noch einer
  perform testhilfe.zurueck();
  -- Der Betreiber darf auch den Zugang des letzten Admins löschen
  begin
    delete from public.profil where user_id = admin1;
    raise exception 'wieder zurück';
  exception when raise_exception then
    if sqlerrm <> 'wieder zurück' then raise; end if;
  end;

  -- Eigene Rolle oder Firma ändern: Niemand außer dem Admin
  foreach a in array array[hr, sl, bl, buch] loop
    perform testhilfe.als(a);
    t := app.rolle();
    update public.profil set rolle = 'admin';
    get diagnostics n = row_count;
    perform testhilfe.pruefe(n = 0 and app.rolle() = t, 'eigene Rolle nicht änderbar: ' || t);
    delete from public.profil;
    get diagnostics n = row_count;
    perform testhilfe.pruefe(n = 0, 'Profile nicht löschbar: ' || t);
    perform testhilfe.erwarte_fehler(format('insert into public.profil (user_id, organisation_id, rolle) values (%L, %L, ''admin'')
      on conflict (user_id) do update set rolle = ''admin''', a, org), 'row-level security');
    update public.rollen_recht set darf_verwalten = true where rolle = t;
    get diagnostics n = row_count;
    perform testhilfe.pruefe(n = 0, 'Rechte nicht änderbar: ' || t);
    perform testhilfe.zurueck();
  end loop;

  -- ----- 3. Heute ist der Tag in Wien ------------------------------------
  -- Eine Zeitzone, in der noch nicht derselbe Tag ist wie in Wien (steht für „nachts in Weltzeit“)
  perform set_config('timezone', case when (now() at time zone 'Etc/GMT+12')::date <> app.heute_wien()
    then 'Etc/GMT+12' else 'Etc/GMT-14' end, true);
  perform testhilfe.pruefe(current_date <> app.heute_wien(), 'Testzeitzone hat einen anderen Tag');
  perform testhilfe.als(hr);
  perform public.stammdaten_aendern(ma, '{"plz": "8020"}', app.heute_wien(), 'Umzug');
  perform testhilfe.erwarte_fehler(format('select public.stammdaten_aendern(%L, ''{"plz": "8030"}'', %L::date, ''x'')', ma, app.heute_wien() + 1),
    'nicht in der Zukunft');
  perform testhilfe.erwarte_fehler(format('select public.stammdaten_aendern(%L, ''{"plz": "8030"}'', %L::date, ''x'')', ma, app.heute_wien() - 91),
    'mehr als 3 Monate');
  perform testhilfe.erwarte_fehler(format('select public.stunden_anpassen(%L, %L::date, ''teilzeit'', 25, 5, 1000)', dv, app.heute_wien() + 366),
    'mehr als 1 Jahr');
  perform public.stunden_anpassen(dv, app.heute_wien() + 365, 'teilzeit', 25, 5, 1000);
  perform testhilfe.zurueck();
  perform set_config('timezone', 'UTC', true);
  select string_agg(p.oid::regprocedure::text, ', ') into t from pg_proc p
  where p.pronamespace::regnamespace::text in ('public', 'app') and p.prosrc ~* 'current_date';
  perform testhilfe.pruefe(t is null, 'keine Funktion rechnet mit current_date: ' || coalesce(t, ''));
  -- Die App braucht diesen Schlüssel für das Personalbüro (Migration 037)
  perform testhilfe.als(hr);
  perform testhilfe.pruefe((public.akte_kopf(dv) -> 'rechte' ->> 'zentrale')::boolean, 'akte_kopf nennt das Recht zentrale');
  perform testhilfe.zurueck();

  -- ----- 4. Nicht angemeldet ----------------------------------------------
  for r in select p.oid::regprocedure::text as f from pg_proc p where p.pronamespace = 'public'::regnamespace
           and has_function_privilege('anon', p.oid, 'execute') and p.proname <> 'demo_sperre' loop
    raise exception 'FEHLER: ohne Anmeldung aufrufbar: %', r.f;
  end loop;
  perform testhilfe.pruefe(has_function_privilege('authenticated', 'public.analyse_export_vermerken(int, int, uuid)', 'execute')
    and has_function_privilege('authenticated', 'public.analyse_recht_setzen(text, boolean)', 'execute')
    and has_function_privilege('authenticated', 'public.liste_export_vermerken(int, jsonb)', 'execute'), 'angemeldet weiter aufrufbar');
  perform set_config('request.jwt.claims', '{"role": "anon"}', true);
  foreach t in array array['select public.analyse_export_vermerken(2026, 1)', 'select public.liste_export_vermerken(1)',
      'select public.analyse_recht_setzen(''hr'', true)', 'select * from public.mitarbeiter_verzeichnis()',
      'select 1 from public.mitarbeiter', 'select 1 from public.profil', 'select 1 from public.audit_log',
      'select 1 from public.rollen_recht', 'select 1 from public.organisation'] loop
    ging := false;
    perform set_config('role', 'anon', true);
    begin
      execute t;
      get diagnostics n = row_count;
      ging := n > 0;
    exception when insufficient_privilege then null;
    end;
    perform set_config('role', 'postgres', true);
    if ging then raise exception 'FEHLER: ohne Anmeldung möglich: %', t; end if;
  end loop;
  perform testhilfe.zurueck();

  -- ----- 5. Unterschriebener Dienstvertrag wird nicht ersetzt ------------------
  insert into public.dokument (organisation_id, dienstverhaeltnis_id, typ, kategorie, bezeichnung, status, datei_pfad, inhalt, hochgeladen_am)
  values (org, dv, 'dienstvertrag', 'vereinbarung', 'Dienstvertrag', 'unterschrieben', org || '/' || dv || '/vereinbarung/v.pdf', '{}', now())
  returning id into vertrag;
  insert into storage.objects (bucket_id, name, metadata)
  values ('personalakte', org || '/' || dv || '/vereinbarung/neu.pdf', '{"mimetype": "application/pdf", "size": 10}');
  perform testhilfe.als(hr);
  perform testhilfe.erwarte_fehler(format('select public.dokument_ablegen(%L, %L, ''vereinbarung'', ''Vertrag'', %L, p_dokument_id => %L)',
    org || '/' || dv || '/vereinbarung/neu.pdf', h, dv, vertrag), 'Dienstvertrag wird nicht ersetzt');
  -- als eigene Unterlage geht es weiterhin
  perform testhilfe.pruefe(public.dokument_ablegen(org || '/' || dv || '/vereinbarung/neu.pdf', h, 'vereinbarung', 'Zusatz', dv) is not null,
    'andere Vereinbarung ablegen');

  -- ----- 6. Ablehnung nur einmal --------------------------------------------------
  select u.id into pflicht from public.onboarding_unterlage u where organisation_id = org and aktiv and u.pflicht limit 1;
  select u.id into frei from public.onboarding_unterlage u where organisation_id = org and aktiv and not u.pflicht limit 1;
  a := public.onboarding_vermerken(dv, pflicht, 'will nicht');
  perform testhilfe.pruefe(public.onboarding_vermerken(dv, pflicht, 'will nicht') = a, 'zweites Vermerken liefert denselben Eintrag');
  perform testhilfe.pruefe((select count(*) from public.dokument where dienstverhaeltnis_id = dv and onboarding_unterlage_id = pflicht) = 1
    and (select count(*) from public.onboarding_klaerung where dienstverhaeltnis_id = dv and onboarding_unterlage_id = pflicht) = 1,
    'eine Ablehnung, eine Klärung');
  -- Klärung abgeschlossen: eine neue Ablehnung ist ein neuer Fall
  perform public.klaerung_schliessen((select id from public.onboarding_klaerung where dienstverhaeltnis_id = dv
    and onboarding_unterlage_id = pflicht), 'besprochen');
  b := public.onboarding_vermerken(dv, pflicht, 'doch wieder nicht');
  perform testhilfe.pruefe(b <> a, 'nach abgeschlossener Klärung ein neuer Eintrag');
  -- Freiwillige Unterlage: keine Klärung, trotzdem nur ein Eintrag
  a := public.onboarding_vermerken(dv, frei, 'freiwillig');
  perform testhilfe.pruefe(public.onboarding_vermerken(dv, frei, 'freiwillig') = a, 'freiwillig: derselbe Eintrag');
  perform testhilfe.zurueck();

  -- ----- 7. Probearbeit nur mit Leitungsrolle ---------------------------------------
  perform testhilfe.als(sl);
  insert into public.probearbeit (organisation_id, standort_id, vorname, nachname, datum, von, bis)
  values (org, leoben, 'Paula', 'Bewerberin', app.heute_wien(), '10:00', '12:00') returning id into probe;
  perform testhilfe.pruefe(exists (select 1 from public.probearbeit where id = probe), 'Leitung sieht ihre Probearbeit');
  perform testhilfe.zurueck();
  update public.profil set rolle = 'mitarbeiter' where user_id = sl;  -- Zuständigkeit bleibt eingetragen
  perform testhilfe.als(sl);
  perform testhilfe.pruefe(not exists (select 1 from public.probearbeit), 'ohne Leitungsrolle keine Probearbeit');
  delete from public.probearbeit;
  get diagnostics n = row_count;
  perform testhilfe.pruefe(n = 0, 'ohne Leitungsrolle nichts löschbar');
  perform testhilfe.erwarte_fehler(format('insert into public.probearbeit (organisation_id, standort_id, vorname, nachname, datum, von, bis)
    values (%L, %L, ''X'', ''Y'', current_date, ''10:00'', ''12:00'')', org, leoben), 'row-level security');
  perform testhilfe.zurueck();
  perform testhilfe.als(hr);
  perform testhilfe.pruefe(exists (select 1 from public.probearbeit where id = probe), 'Personalbüro sieht die Probearbeit weiter');
  perform testhilfe.zurueck();

  -- ----- 8. Indizes -------------------------------------------------------------------
  select count(*) into n from pg_index i join pg_attribute x on x.attrelid = i.indrelid and x.attnum = i.indkey[0]
  where i.indrelid in ('public.vertragsabschnitt'::regclass, 'public.unterlagen_uebergabe'::regclass) and x.attname = 'organisation_id';
  perform testhilfe.pruefe(n = 2, 'Indizes auf organisation_id');

  -- ----- Entzogener Zugang: Anmeldung noch gültig, Profil gelöscht --------------------
  delete from public.profil where user_id = hr;
  perform testhilfe.als(hr);
  for r in select c.relname from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
           and has_table_privilege('authenticated', c.oid, 'select') loop
    execute format('select count(*) from public.%I', r.relname) into n;
    perform testhilfe.pruefe(n = 0, 'entzogener Zugang sieht nichts in ' || r.relname);
  end loop;
  select count(*) into n from public.mitarbeiter_verzeichnis();
  select count(*) into m from public.organigramm();
  perform testhilfe.pruefe(n = 0 and m = 0 and not exists (select 1 from storage.objects), 'entzogener Zugang: Verzeichnis, Organigramm, Dateien leer');
  perform testhilfe.erwarte_fehler(format('select public.akte_kopf(%L)', dv), 'Keine Berechtigung');
  perform testhilfe.erwarte_fehler(format('select public.stammdaten_aendern(%L, ''{"plz": "8030"}'', app.heute_wien(), ''x'')', ma), 'Personalbüro');
  perform testhilfe.zurueck();
end $$;
select 'alle Tests bestanden' as ergebnis;
rollback;
