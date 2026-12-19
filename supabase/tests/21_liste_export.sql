-- Mitarbeiterliste exportieren: Recht „Liste exportieren“ (Vorgabe Büro), jeder Export protokolliert
begin;
do $$
declare
  org uuid := 'de000000-0000-0000-0000-000000000001';
  org2 uuid := gen_random_uuid();
  adm uuid := testhilfe.benutzer('admin');
  gf uuid := testhilfe.benutzer('geschaeftsfuehrung');
  hr uuid := testhilfe.benutzer('hr');
  buch uuid := testhilfe.benutzer('buchhaltung');
  sl uuid := testhilfe.benutzer('standortleitung', array['de000000-0000-0000-0000-0000000000e1']::uuid[]);
  v_id bigint;
begin
  -- Voreinstellung: nur die Gruppe zentrale
  perform testhilfe.pruefe((select array_agg(rolle order by rolle) from public.rollen_recht
    where organisation_id = org and darf_liste_export) = array['admin', 'geschaeftsfuehrung', 'hr'], 'Voreinstellung: Admin, GF, Personalbüro');

  -- Export mit Recht: Protokolleintrag mit Anzahl und Filter
  perform testhilfe.als(hr);
  v_id := public.liste_export_vermerken(12, '{"status": "aktiv", "standort": null}'::jsonb);
  perform testhilfe.zurueck();
  perform testhilfe.pruefe(exists (select 1 from public.audit_log where id = v_id and tabelle = 'mitarbeiterliste' and aktion = 'export'
    and user_id = hr and neu ->> 'anzahl' = '12' and neu -> 'filter' ->> 'status' = 'aktiv'), 'Export ist protokolliert');
  perform testhilfe.als(adm);
  perform testhilfe.pruefe(public.liste_export_vermerken(0, '{}') is not null, 'Admin darf exportieren (auch 0 Zeilen)');
  perform testhilfe.zurueck();
  perform testhilfe.als(gf);
  perform testhilfe.pruefe(public.liste_export_vermerken(3, null) is not null, 'GF darf exportieren');
  perform testhilfe.zurueck();

  -- Ohne Recht: abgelehnt, kein Eintrag
  perform testhilfe.als(sl);
  perform testhilfe.erwarte_fehler($q$select public.liste_export_vermerken(1, '{}')$q$, 'nicht exportieren');
  perform testhilfe.zurueck();
  perform testhilfe.als(buch);
  perform testhilfe.erwarte_fehler($q$select public.liste_export_vermerken(1, '{}')$q$, 'nicht exportieren');
  perform testhilfe.zurueck();
  perform testhilfe.pruefe(not exists (select 1 from public.audit_log where tabelle = 'mitarbeiterliste' and user_id in (sl, buch)),
    'kein Eintrag ohne Recht');

  -- Ungültige Anzahl
  perform testhilfe.als(hr);
  perform testhilfe.erwarte_fehler($q$select public.liste_export_vermerken(-1, '{}')$q$, 'Ungültige Anzahl');
  perform testhilfe.erwarte_fehler($q$select public.liste_export_vermerken(null, '{}')$q$, 'Ungültige Anzahl');
  perform testhilfe.zurueck();

  -- Vermerk übernimmt nur bekannte Filter-Angaben, gekürzt auf 100 Zeichen (Migration 042)
  perform testhilfe.als(hr);
  v_id := public.liste_export_vermerken(1, jsonb_build_object('status', 'alle', 'fremd', 'x', 'suche', repeat('a', 500), 'standort', 5));
  perform testhilfe.zurueck();
  perform testhilfe.pruefe((select neu -> 'filter' from public.audit_log where id = v_id) ?& array['status', 'suche']
    and not (select neu -> 'filter' from public.audit_log where id = v_id) ?| array['fremd', 'standort']
    and length((select neu -> 'filter' ->> 'suche' from public.audit_log where id = v_id)) = 100, 'Filter bereinigt und gekürzt');

  -- Selbst vergeben geht nicht: Personalbüro, GF und Standortleitung ändern die Rechtetabelle nicht
  perform testhilfe.als(sl);
  begin update public.rollen_recht set darf_liste_export = true where rolle = 'standortleitung'; exception when others then null; end;
  perform testhilfe.zurueck();
  perform testhilfe.als(gf);
  begin update public.rollen_recht set darf_liste_export = true where rolle = 'buchhaltung'; exception when others then null; end;
  perform testhilfe.zurueck();
  perform testhilfe.pruefe(not (select darf_liste_export from public.rollen_recht where organisation_id = org and rolle = 'standortleitung')
    and not (select darf_liste_export from public.rollen_recht where organisation_id = org and rolle = 'buchhaltung'),
    'nur wer die Einstellungen verwaltet, ändert das Recht');

  -- Recht lässt sich wie die anderen Rechte in der Rechtetabelle ändern (Admin verwaltet)
  perform testhilfe.als(adm);
  update public.rollen_recht set darf_liste_export = false where rolle = 'hr';
  perform testhilfe.zurueck();
  perform testhilfe.als(hr);
  perform testhilfe.erwarte_fehler($q$select public.liste_export_vermerken(1, '{}')$q$, 'nicht exportieren');
  perform testhilfe.zurueck();

  -- Protokoll lässt sich nicht löschen
  perform testhilfe.als(adm);
  begin
    delete from public.audit_log where tabelle = 'mitarbeiterliste';
  exception when others then null;   -- abgelehnt ist auch in Ordnung
  end;
  perform testhilfe.zurueck();
  perform testhilfe.pruefe((select count(*) from public.audit_log where tabelle = 'mitarbeiterliste') = 4, 'Protokoll bleibt erhalten');

  -- Neue Firma: Voreinstellung über app.standard_rechte
  insert into public.organisation (id, name) values (org2, 'Neue Test GmbH');
  perform testhilfe.pruefe((select array_agg(rolle order by rolle) from public.rollen_recht
    where organisation_id = org2 and darf_liste_export) = array['admin', 'geschaeftsfuehrung', 'hr'], 'neue Firma: nur Büro darf exportieren');

  raise notice 'alle Tests bestanden';
end $$;
rollback;
