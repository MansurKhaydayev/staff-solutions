-- Demo: fertige Personalakten (Migration 050). Wer schon arbeitet, hat Dienstzettel und Onboarding erledigt;
-- wer erst beginnt, hat eine offene Mappe ohne Frist-Grund.
begin;
do $$
declare
  besucher uuid := gen_random_uuid();
  fremd uuid := testhilfe.benutzer('hr');
  org uuid; liste uuid[]; plan jsonb; dateien jsonb; luecke uuid; n int; d record; m jsonb; s jsonb; t text;
begin
  insert into auth.users (id, email, aud, role, raw_app_meta_data)
  values (besucher, 'demo-' || left(besucher::text, 8) || '@test.invalid', 'authenticated', 'authenticated', '{"demo": true}');
  perform testhilfe.als_dienst();
  select a.organisation_id, a.angemeldet into org, liste from public.demo_firma_anlegen(besucher, 'Akten-Test') a;
  perform public.demo_anmeldungen_eintragen(org, liste, 'demo.pdf', repeat('a', 64), 1234);
  perform testhilfe.zurueck();

  -- Bildaufnahme ist schon in der Vorlage freiwillig (Migration 050); Vertrag in der Mappe für alle
  perform testhilfe.pruefe((select count(*) from public.onboarding_unterlage where organisation_id = org and not pflicht) = 1
    and exists (select 1 from public.onboarding_unterlage where organisation_id = org and bezeichnung = 'Bildaufnahme' and not pflicht),
    'freiwillig ist genau die Bildaufnahme');
  update public.organisation set vertrag_in_mappe = true, vertrag_ab = current_date - 2000 where id = org;

  -- Nur der Dienst-Schlüssel, nur Demo-Firmen
  perform testhilfe.als(fremd);
  perform testhilfe.erwarte_fehler(format('select * from public.demo_akten_plan(%L)', org), 'permission denied');
  perform testhilfe.erwarte_fehler(format('select public.demo_akten_eintragen(%L, ''[]'')', org), 'permission denied');
  perform testhilfe.zurueck();
  perform testhilfe.pruefe(not has_function_privilege('anon', 'public.demo_akten_plan(uuid)', 'execute')
    and not has_function_privilege('authenticated', 'public.demo_akten_eintragen(uuid, jsonb)', 'execute'), 'nur für den Dienst');
  perform testhilfe.als_dienst();
  perform testhilfe.erwarte_fehler('select * from public.demo_akten_plan(''de000000-0000-0000-0000-000000000001'')', 'keine Demo-Firma');
  perform testhilfe.erwarte_fehler('select public.demo_akten_eintragen(''de000000-0000-0000-0000-000000000001'', ''[]'')', 'keine Demo-Firma');

  -- Plan: alle, die schon begonnen haben (27 von 30), keiner der drei künftigen
  select jsonb_agg(to_jsonb(p)) into plan from public.demo_akten_plan(org) p;
  perform testhilfe.zurueck();
  select count(distinct x ->> 'dienstverhaeltnis_id') into n from jsonb_array_elements(plan) x;
  perform testhilfe.pruefe(n = 27, format('Plan: 27 Dienstverhältnisse (%s)', n));
  perform testhilfe.pruefe(not exists (select 1 from jsonb_array_elements(plan) x
    join public.dienstverhaeltnis dv on dv.id = (x ->> 'dienstverhaeltnis_id')::uuid where dv.eintritt > current_date), 'künftige bleiben offen');
  perform testhilfe.pruefe(not exists (select 1 from jsonb_array_elements(plan) x
    where x ->> 'pfad' not like org || '/' || (x ->> 'dienstverhaeltnis_id') || '/' || case
      when x ->> 'art' in ('dienstzettel', 'dienstvertrag') then 'vereinbarung/%.pdf'
      when x ->> 'art' = 'onboarding' then 'onboarding/%.pdf' else 'unterschrift/%.png' end), 'Ablageorte wie in der App');
  perform testhilfe.pruefe((select count(*) from jsonb_array_elements(plan) x where x ->> 'art' = 'dienstzettel') = 27, 'je ein Dienstzettel');
  perform testhilfe.pruefe((select count(*) from jsonb_array_elements(plan) x where x ->> 'art' = 'onboarding' and x ->> 'ergebnis' = 'abgelehnt') between 1 and 20, 'freiwillige teils abgelehnt');
  perform testhilfe.pruefe(not exists (select 1 from jsonb_array_elements(plan) x join public.onboarding_unterlage u on u.id = (x ->> 'unterlage_id')::uuid
    where u.pflicht and x ->> 'ergebnis' = 'abgelehnt'), 'Pflichtunterlagen nie abgelehnt');

  -- Eintragen: einer Person fehlt eine Datei → sie bleibt offen; fremde Orte werden nicht übernommen
  select (x ->> 'dienstverhaeltnis_id')::uuid into luecke from jsonb_array_elements(plan) x order by x ->> 'datum' desc limit 1;
  select jsonb_agg(jsonb_build_object('pfad', x ->> 'pfad', 'hash', repeat('b', 64), 'groesse', 900)) into dateien
  from jsonb_array_elements(plan) x where not (x ->> 'dienstverhaeltnis_id' = luecke::text and x ->> 'art' = 'unterschrift_arbeitgeber');
  dateien := dateien || jsonb_build_array(jsonb_build_object('pfad', 'fremd/x/vereinbarung/a.pdf', 'hash', repeat('c', 64), 'groesse', 1));
  perform testhilfe.als_dienst();
  n := public.demo_akten_eintragen(org, dateien);
  perform testhilfe.zurueck();
  perform testhilfe.pruefe(n = 26, format('26 Akten fertig (%s)', n));
  perform testhilfe.pruefe(not exists (select 1 from public.dokument where datei_pfad like 'fremd/%'), 'fremde Orte ignoriert');
  perform testhilfe.pruefe(not exists (select 1 from public.dokument where dienstverhaeltnis_id = luecke and kategorie <> 'anmeldung'), 'unvollständige Person bleibt offen');

  -- Dokumente: fertig gegengezeichnet, vor dem Eintritt datiert, Unterschriften von beiden Seiten
  perform testhilfe.pruefe(not exists (select 1 from public.dokument x join public.dienstverhaeltnis dv on dv.id = x.dienstverhaeltnis_id
    where x.organisation_id = org and x.typ in ('dienstzettel', 'dienstvertrag', 'onboarding')
      and (x.hochgeladen_am >= dv.eintritt or x.created_at >= dv.eintritt)), 'Unterlagen vor dem Eintritt datiert');
  perform testhilfe.pruefe(not exists (select 1 from public.dokument x where x.organisation_id = org and x.typ = 'dienstzettel'
    and (x.status <> 'abgeschlossen' or x.uebermittelt_am is null or x.inhalt_hash is distinct from app.fassung(x.inhalt)
         or x.bezeichnung not like '%(Demo)'
         or (select count(*) from public.unterschrift u where u.dokument_id = x.id and u.rolle in ('mitarbeiter', 'arbeitgeber')) <> 2)),
    'Dienstzettel fertig, übermittelt, beide Unterschriften');
  perform testhilfe.pruefe((select count(*) from public.dokument where organisation_id = org and typ = 'dienstvertrag' and status = 'abgeschlossen') = 26,
    'Dienstvertrag fertig, wenn die Firma ihn in der Mappe hat');
  perform testhilfe.pruefe(not exists (select 1 from public.unterschrift u join public.dokument x on x.id = u.dokument_id
    where x.organisation_id = org and (u.datei_pfad is null or u.datei_pfad not like org || '/' || x.dienstverhaeltnis_id || '/unterschrift/%')),
    'Unterschriftsbilder am richtigen Ort');
  perform testhilfe.pruefe(not exists (select 1 from public.onboarding_klaerung where organisation_id = org), 'keine Klärungen');
  -- Abgelehnte Bildaufnahme bei etwa jeder dritten Person: erscheint als „abgelehnt“, nicht als Klärung
  perform testhilfe.pruefe((select count(*) from public.dokument x join public.onboarding_unterlage u on u.id = x.onboarding_unterlage_id
    where x.organisation_id = org and u.bezeichnung = 'Bildaufnahme' and x.onboarding_ergebnis = 'abgelehnt') between 7 and 10,
    'Bildaufnahme bei etwa jeder dritten Person abgelehnt');

  -- Als Besucher (Admin): Mappe, Arbeitgeber-Liste und offene Punkte
  perform testhilfe.als(besucher);
  for d in select dv.id, dv.eintritt from public.dienstverhaeltnis dv where dv.organisation_id = org and app.dv_aktiv(dv.id) loop
    m := public.mappe_inhalt(d.id);
    -- Die unvollständige Person verhält sich wie früher (Frist-Grund nötig), alle anderen nicht
    perform testhilfe.pruefe((m -> 'frist' ->> 'verletzt')::boolean = (d.id = luecke), format('Frist-Grund nur ohne Akte (Eintritt %s)', d.eintritt));
    if d.eintritt <= current_date and d.id <> luecke then
      for s in select * from jsonb_array_elements(m -> 'schritte') loop
        perform testhilfe.pruefe(s ->> 'status' in ('abgeschlossen', 'abgelehnt'), format('Eintritt %s: %s erledigt (%s)', d.eintritt, s ->> 'art', s ->> 'status'));
      end loop;
      perform testhilfe.pruefe(not exists (select 1 from public.onboarding_stand(d.id) o where o.status not in ('erledigt', 'abgelehnt')
        or (o.status = 'abgelehnt' and o.pflicht)), 'Onboarding erledigt');
      t := coalesce(t, '') || coalesce((select string_agg(o.status, ',') from public.onboarding_stand(d.id) o where o.bezeichnung = 'Bildaufnahme'), '');
    elsif d.eintritt > current_date then
      perform testhilfe.pruefe((m -> 'schritte' -> 0 ->> 'status') = 'offen', 'künftige Person: Mappe offen');
    end if;
  end loop;
  perform testhilfe.pruefe(t like '%abgelehnt%' and t like '%erledigt%' and t not like '%klaerung%',
    format('Bildaufnahme im Onboarding: erledigt oder abgelehnt, nie Klärung (%s)', t));
  perform testhilfe.pruefe(not exists (select 1 from public.arbeitgeber_offen_liste()), 'nichts zu unterschreiben für den Arbeitgeber');
  perform testhilfe.pruefe(not exists (select 1 from public.offene_punkte() o join public.dienstverhaeltnis dv on dv.id = o.dienstverhaeltnis_id
    where dv.eintritt <= current_date and dv.id <> luecke
      and o.art in ('dienstzettel', 'dienstvertrag', 'onboarding', 'klaerung', 'arbeitgeber', 'uebermittlung', 'dringend', 'vertrag_vorlage')),
    'keine offenen Punkte zu Dienstzettel, Vertrag oder Onboarding');
  perform testhilfe.pruefe(exists (select 1 from public.offene_punkte() o join public.dienstverhaeltnis dv on dv.id = o.dienstverhaeltnis_id
    where dv.eintritt > current_date and o.art = 'dienstzettel'), 'künftige Personen: Dienstzettel offen');
  perform testhilfe.zurueck();

  -- Zweiter Aufruf: nichts doppelt; die fehlende Datei nachgereicht → auch diese Person fertig
  perform testhilfe.als_dienst();
  perform testhilfe.pruefe((select count(distinct p.dienstverhaeltnis_id) from public.demo_akten_plan(org) p) = 1, 'Plan nur noch für die offene Person');
  n := public.demo_akten_eintragen(org, dateien);
  perform testhilfe.pruefe(n = 0, 'ohne die fehlende Datei bleibt es offen');
  select jsonb_agg(jsonb_build_object('pfad', p.pfad, 'hash', repeat('d', 64), 'groesse', 800)) into dateien from public.demo_akten_plan(org) p;
  n := public.demo_akten_eintragen(org, dateien);
  perform testhilfe.pruefe(n = 1, 'nachgereicht: fertig');
  perform testhilfe.pruefe(public.demo_akten_eintragen(org, dateien) = 0, 'dritter Aufruf: nichts mehr');
  perform testhilfe.zurueck();
  perform testhilfe.pruefe((select count(*) from public.dokument where organisation_id = org and typ = 'dienstzettel') = 27, 'kein Dienstzettel doppelt');

  -- Löschen der Demo klappt auch mit Unterschriften
  update public.organisation set demo_bis = now() - interval '1 minute' where id = org;
  perform testhilfe.als_dienst();
  perform public.demo_loeschen(org);
  perform testhilfe.zurueck();
  perform testhilfe.pruefe(not exists (select 1 from public.unterschrift where organisation_id = org)
    and not exists (select 1 from public.organisation where id = org), 'Demo samt Unterschriften gelöscht');

  raise notice 'Demo fertige Akten: alle Prüfungen bestanden';
end $$;
rollback;
