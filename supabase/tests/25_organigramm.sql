-- Organigramm (Migration 047): jede Rolle bekommt nur die Leitungen, die sie sehen darf
begin;
do $$
declare
  org uuid := 'de000000-0000-0000-0000-000000000001';
  leoben uuid := 'de000000-0000-0000-0000-0000000000e1';
  bruck uuid := 'de000000-0000-0000-0000-0000000000e2';
  wien uuid := 'de000000-0000-0000-0000-0000000000e3';
  buero uuid := 'de000000-0000-0000-0000-0000000000e4';
  f_service uuid := 'de000000-0000-0000-0000-0000000000f1';
  f_sl uuid := 'de000000-0000-0000-0000-0000000000f2';
  f_verw uuid := 'de000000-0000-0000-0000-0000000000f4';
  f_rl uuid := 'de000000-0000-0000-0000-0000000000f5';
  f_gf uuid := gen_random_uuid();
  hr uuid := testhilfe.benutzer('hr');
  sl uuid := testhilfe.benutzer('standortleitung', array[leoben]);
  verw uuid := testhilfe.benutzer('verwaltung');
  ma uuid := testhilfe.benutzer('mitarbeiter');
  ma_wien uuid := testhilfe.benutzer('mitarbeiter');
  rl_zugang uuid := testhilfe.benutzer('bereichsleitung', array[wien]);
  dv_sl_leoben uuid; dv_sl_bruck uuid; dv_sl_wien uuid; dv_rl uuid; dv_rl_wien uuid; dv_gf uuid; dv_ma uuid; dv_ma_wien uuid;
  dv_alt uuid; dv_service uuid;
  n int;
  v_tel text;
begin
  -- Vorbelegung der Ebenen aus dem Namen
  perform testhilfe.pruefe((select organigramm from public.funktion where id = f_sl) = 'standort', 'Studioleitung: Ebene standort');
  perform testhilfe.pruefe((select organigramm from public.funktion where id = f_rl) = 'region', 'Regionalleitung: Ebene region');
  perform testhilfe.pruefe((select organigramm from public.funktion where id = f_service) is null, 'Servicekraft: nicht im Organigramm');
  perform testhilfe.pruefe((select organigramm from public.funktion where id = f_verw) is null, 'Verwaltung: nicht im Organigramm');
  perform testhilfe.erwarte_fehler($q$update public.funktion set organigramm = 'chef' where id = 'de000000-0000-0000-0000-0000000000f1'$q$, 'check');
  insert into public.funktion (id, organisation_id, name, bereich, anlegen_durch, organigramm)
  values (f_gf, org, 'Geschäftsführer', 'zentrale', '{}', 'geschaeftsfuehrung');

  -- Belegschaft
  dv_sl_leoben := testhilfe.mitarbeiter_anlegen(hr, leoben, f_sl);
  dv_sl_bruck := testhilfe.mitarbeiter_anlegen(hr, bruck, f_sl);
  dv_sl_wien := testhilfe.mitarbeiter_anlegen(hr, wien, f_sl);
  dv_rl := testhilfe.mitarbeiter_anlegen(hr, leoben, f_rl);        -- ohne Zugang: betreut die GmbH Steiermark
  dv_rl_wien := testhilfe.mitarbeiter_anlegen(hr, bruck, f_rl);    -- Arbeitsort Bruck, betreut laut Zugang aber Wien
  dv_gf := testhilfe.mitarbeiter_anlegen(hr, buero, f_gf);
  dv_ma := testhilfe.mitarbeiter_anlegen(hr, leoben, f_service);
  dv_ma_wien := testhilfe.mitarbeiter_anlegen(hr, wien, f_service);
  dv_alt := testhilfe.mitarbeiter_anlegen(hr, leoben, f_sl);
  update public.dienstverhaeltnis set eintritt = current_date - 400, austritt = current_date - 1 where id = dv_alt;
  update public.profil set mitarbeiter_id = (select mitarbeiter_id from public.dienstverhaeltnis where id = dv_ma) where user_id = ma;
  update public.profil set mitarbeiter_id = (select mitarbeiter_id from public.dienstverhaeltnis where id = dv_ma_wien) where user_id = ma_wien;
  update public.profil set mitarbeiter_id = (select mitarbeiter_id from public.dienstverhaeltnis where id = dv_rl_wien) where user_id = rl_zugang;

  perform testhilfe.pruefe(app.betreute_standorte(dv_rl) @> array[leoben, bruck] and not app.betreute_standorte(dv_rl) @> array[wien],
    'Regionalleitung ohne Zugang: Standorte der eigenen GmbH');
  perform testhilfe.pruefe(app.betreute_standorte(dv_rl_wien) = array[wien], 'Regionalleitung mit Zugang: ihre Zuständigkeiten');

  -- Büro: alle Leitungen, keine Servicekräfte, keine Ausgetretenen
  perform testhilfe.als(hr);
  select count(*) into n from public.organigramm();
  perform testhilfe.pruefe(n = 6, format('Büro sieht 6 Leitungen (%s)', n));
  perform testhilfe.pruefe(not exists (select 1 from public.organigramm() where dienstverhaeltnis_id in (dv_ma, dv_alt)),
    'keine Servicekraft, kein Ausgetretener');
  perform testhilfe.pruefe((select telefon from public.organigramm() where dienstverhaeltnis_id = dv_gf) is not null, 'Büro sieht Telefon');
  perform testhilfe.pruefe((select bool_and(akte) from public.organigramm()), 'Büro darf alle Akten öffnen');
  perform testhilfe.zurueck();

  -- Verwaltung (Reichweite alle, Kontakt ja)
  perform testhilfe.als(verw);
  perform testhilfe.pruefe((select count(*) from public.organigramm()) = 6, 'Verwaltung sieht alle Leitungen');
  perform testhilfe.zurueck();

  -- Studioleitung Leoben: eigene Studioleitung, Regionalleitung Steiermark, Geschäftsführung; nicht Bruck und Wien
  perform testhilfe.als(sl);
  perform testhilfe.pruefe((select array_agg(dienstverhaeltnis_id order by dienstverhaeltnis_id) from public.organigramm())
    = (select array_agg(x order by x) from unnest(array[dv_sl_leoben, dv_rl, dv_gf]) x), 'Studioleitung: eigene Leitung, Region, GF');
  perform testhilfe.pruefe((select akte from public.organigramm() where dienstverhaeltnis_id = dv_gf) = false, 'Akte der GF nicht offen');
  perform testhilfe.zurueck();

  -- Mitarbeiter Leoben: nur Studioleitung Leoben und Regionalleitung Steiermark, ohne Kontakt
  perform testhilfe.als(ma);
  perform testhilfe.pruefe((select array_agg(dienstverhaeltnis_id order by dienstverhaeltnis_id) from public.organigramm())
    = (select array_agg(x order by x) from unnest(array[dv_sl_leoben, dv_rl]) x), 'Mitarbeiter: eigene Studio- und Regionalleitung');
  select telefon into v_tel from public.organigramm() limit 1;
  perform testhilfe.pruefe(v_tel is null, 'Mitarbeiter ohne Datenstufe Kontakt: kein Telefon');
  perform testhilfe.pruefe(not (select bool_or(akte) from public.organigramm()), 'Mitarbeiter öffnet keine fremde Akte');
  perform testhilfe.zurueck();

  -- Mitarbeiter Wien: Regionalleitung über den Zugang (Arbeitsort Bruck, zuständig für Wien)
  perform testhilfe.als(ma_wien);
  perform testhilfe.pruefe((select array_agg(dienstverhaeltnis_id order by dienstverhaeltnis_id) from public.organigramm())
    = (select array_agg(x order by x) from unnest(array[dv_sl_wien, dv_rl_wien]) x), 'Mitarbeiter Wien: Studioleitung Wien und zuständige Regionalleitung');
  perform testhilfe.zurueck();

  -- Mitarbeiter, der ausgetreten ist: sieht niemanden mehr
  update public.dienstverhaeltnis set eintritt = current_date - 30, austritt = current_date - 1 where id = dv_ma;
  perform testhilfe.als(ma);
  perform testhilfe.pruefe((select count(*) from public.organigramm()) = 0, 'nach dem Austritt: leer');
  perform testhilfe.zurueck();

  -- Ohne Profil: leer, kein Fehler
  perform testhilfe.als(gen_random_uuid());
  perform testhilfe.pruefe((select count(*) from public.organigramm()) = 0, 'ohne Profil: leer');
  perform testhilfe.zurueck();

  -- Ebene ändern: Servicekraft ins Organigramm nehmen zeigt sie
  update public.funktion set organigramm = 'standort' where id = f_service;
  perform testhilfe.als(hr);
  perform testhilfe.pruefe(exists (select 1 from public.organigramm() where dienstverhaeltnis_id = dv_ma_wien), 'Ebene steuert die Anzeige');
  perform testhilfe.zurueck();

  -- anon darf nicht aufrufen
  perform testhilfe.pruefe(not has_function_privilege('anon', 'public.organigramm()', 'execute'), 'anon: kein Aufruf');
  perform testhilfe.pruefe(not has_function_privilege('authenticated', 'app.betreute_standorte(uuid)', 'execute'), 'Hilfsfunktion nicht direkt');
  raise notice 'Organigramm: alle Prüfungen bestanden';
end $$;
rollback;
