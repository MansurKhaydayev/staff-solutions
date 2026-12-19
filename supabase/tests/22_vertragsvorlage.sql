-- Vertragsvorlagen: Auswahl (Funktion+GmbH, Funktion, GmbH, Firma), neue Fassung statt Überschreiben,
-- Platzhalterprüfung, Rechte, kein direktes Schreiben, Tätigkeit je Funktion (Migration 043)
-- Löschversuche stehen nicht im Test (Supabase fragt sonst nach); geprüft wird, dass der Löschschutz-Trigger hängt.
begin;
do $$
declare
  org uuid := 'de000000-0000-0000-0000-000000000001';
  f1 uuid := 'de000000-0000-0000-0000-0000000000f1';  -- Servicekraft
  f3 uuid := 'de000000-0000-0000-0000-0000000000f3';  -- Reinigungskraft
  g2 uuid := 'de000000-0000-0000-0000-0000000000d2';  -- Steiermark (Leoben e1)
  e1 uuid := 'de000000-0000-0000-0000-0000000000e1';
  e3 uuid := 'de000000-0000-0000-0000-0000000000e3';  -- Wien (andere GmbH)
  adm uuid := testhilfe.benutzer('admin');
  hr uuid := testhilfe.benutzer('hr');
  sl uuid := testhilfe.benutzer('standortleitung', array[e1]::uuid[]);
  buch uuid := testhilfe.benutzer('buchhaltung');
  dv1 uuid; dv2 uuid; dv3 uuid; dv4 uuid;
  v_firma uuid; v_fg uuid; v_f uuid; v_g uuid; v_neu uuid;
  abschnitte jsonb := '[{"titel":"Beginn","text":"Das Dienstverhältnis beginnt am {{eintritt}}."},
                        {"titel":"Befristung","text":"Es endet am {{ befristet_bis }}.","bedingung":"befristet"},
                        {"titel":"Tätigkeit","text":"{{funktion}}: {{taetigkeit}}"}]';
  n int;
begin
  dv1 := testhilfe.mitarbeiter_anlegen(hr, e1, f1);  -- Servicekraft, Steiermark
  dv2 := testhilfe.mitarbeiter_anlegen(hr, e3, f1);  -- Servicekraft, Wien
  dv3 := testhilfe.mitarbeiter_anlegen(hr, e1, f3);  -- Reinigung, Steiermark
  dv4 := testhilfe.mitarbeiter_anlegen(hr, e3, f3);  -- Reinigung, Wien

  -- Ausgangslage: Firmen-Vorlage (aus den Demo-Daten oder neu)
  select id into v_firma from public.vertragsvorlage
    where organisation_id = org and funktion_id is null and gesellschaft_id is null and aktiv and ersetzt_durch is null;
  if v_firma is null then
    perform testhilfe.als(hr);
    v_firma := public.vertragsvorlage_speichern(null, 'Firma', null, null, abschnitte);
    perform testhilfe.zurueck();
  end if;
  perform testhilfe.pruefe(app.vertragsvorlage_fuer(dv1) = v_firma and app.vertragsvorlage_fuer(dv4) = v_firma,
    'ohne genauere Vorlage gilt die Firmen-Vorlage');

  -- Genauere Vorlagen
  perform testhilfe.als(hr);
  v_fg := public.vertragsvorlage_speichern(null, 'Servicekraft Steiermark', f1, g2, abschnitte);
  v_f := public.vertragsvorlage_speichern(null, 'Servicekraft', f1, null, abschnitte);
  perform testhilfe.zurueck();
  perform testhilfe.als(adm);
  v_g := public.vertragsvorlage_speichern(null, 'Steiermark', null, g2, abschnitte);
  perform testhilfe.zurueck();
  perform testhilfe.pruefe(app.vertragsvorlage_fuer(dv1) = v_fg, 'Funktion und GmbH gehen vor');
  perform testhilfe.pruefe(app.vertragsvorlage_fuer(dv2) = v_f, 'dann Funktion');
  perform testhilfe.pruefe(app.vertragsvorlage_fuer(dv3) = v_g, 'dann GmbH');
  perform testhilfe.pruefe(app.vertragsvorlage_fuer(dv4) = v_firma, 'sonst Firma');

  -- Abschnitte: Reihenfolge und Bedingung gespeichert
  perform testhilfe.pruefe((select array_agg(titel || ':' || bedingung order by reihenfolge) from public.vertragsabschnitt where vorlage_id = v_fg)
    = array['Beginn:immer', 'Befristung:befristet', 'Tätigkeit:immer'], 'Abschnitte mit Reihenfolge und Bedingung');

  -- Ausschalten: dann gilt die nächste Stufe; wieder einschalten geht
  perform testhilfe.als(hr);
  perform public.vertragsvorlage_aktiv_setzen(v_fg, false);
  perform testhilfe.zurueck();
  perform testhilfe.pruefe(app.vertragsvorlage_fuer(dv1) = v_f, 'ausgeschaltete Vorlage gilt nicht');
  perform testhilfe.als(hr);
  perform public.vertragsvorlage_aktiv_setzen(v_fg, true);
  perform testhilfe.zurueck();
  perform testhilfe.pruefe(app.vertragsvorlage_fuer(dv1) = v_fg, 'wieder eingeschaltet');

  -- Gleicher Bereich zweimal: abgelehnt
  perform testhilfe.als(hr);
  perform testhilfe.erwarte_fehler(format('select public.vertragsvorlage_speichern(null, %L, %L, %L, %L)', 'Doppelt', f1, null, abschnitte),
    'gibt es schon eine Vorlage');
  perform testhilfe.zurueck();

  -- Speichern legt eine neue Fassung an, die alte bleibt mit Verweis
  perform testhilfe.als(hr);
  v_neu := public.vertragsvorlage_speichern(v_fg, 'Servicekraft Steiermark 2027', f1, g2,
    '[{"titel":"Beginn","text":"Beginn {{eintritt}}"}]');
  perform testhilfe.zurueck();
  perform testhilfe.pruefe(v_neu <> v_fg, 'neue Id');
  perform testhilfe.pruefe((select ersetzt_durch from public.vertragsvorlage where id = v_fg) = v_neu, 'alte Fassung zeigt auf die neue');
  perform testhilfe.pruefe((select count(*) from public.vertragsabschnitt where vorlage_id = v_fg) = 3, 'alte Abschnitte bleiben erhalten');
  perform testhilfe.pruefe((select count(*) from public.vertragsabschnitt where vorlage_id = v_neu) = 1, 'neue Fassung hat ihre Abschnitte');
  perform testhilfe.pruefe(app.vertragsvorlage_fuer(dv1) = v_neu, 'neue Fassung gilt');
  perform testhilfe.pruefe((select aktiv from public.vertragsvorlage where id = v_neu), 'neue Fassung ist eingeschaltet wie die alte');
  perform testhilfe.als(hr);
  perform testhilfe.erwarte_fehler(format('select public.vertragsvorlage_speichern(%L, %L, null, null, %L)', v_fg, 'Alt', abschnitte),
    'inzwischen geändert');
  perform testhilfe.erwarte_fehler(format('select public.vertragsvorlage_aktiv_setzen(%L, false)', v_fg), 'inzwischen geändert');
  perform testhilfe.zurueck();

  -- Ausgeschaltete Vorlage bleibt beim neuen Speichern ausgeschaltet
  perform testhilfe.als(hr);
  perform public.vertragsvorlage_aktiv_setzen(v_g, false);
  v_neu := public.vertragsvorlage_speichern(v_g, 'Steiermark neu', null, g2, abschnitte);
  perform testhilfe.zurueck();
  perform testhilfe.pruefe(not (select aktiv from public.vertragsvorlage where id = v_neu), 'ausgeschaltet bleibt ausgeschaltet');

  -- Platzhalterprüfung
  perform testhilfe.als(hr);
  perform testhilfe.erwarte_fehler($q$select public.vertragsvorlage_speichern(null, 'X', null, 'de000000-0000-0000-0000-0000000000d3',
    '[{"titel":"Entgelt","text":"Gehalt: {{gehalt}}"}]')$q$, '{{gehalt}} gibt es nicht. Meintest du {{brutto}}?');
  perform testhilfe.erwarte_fehler($q$select public.vertragsvorlage_speichern(null, 'X', null, 'de000000-0000-0000-0000-0000000000d3',
    '[{"titel":"A","text":"ok"},{"titel":"B","text":"{{xyz}}"}]')$q$, 'Abschnitt 2 („B“): {{xyz}} gibt es nicht.');
  perform testhilfe.erwarte_fehler($q$select public.vertragsvorlage_speichern(null, 'X', null, 'de000000-0000-0000-0000-0000000000d3',
    '[{"titel":"A","text":"Name {{vorname}"}]')$q$, 'nicht richtig geschrieben');
  perform testhilfe.erwarte_fehler($q$select public.vertragsvorlage_speichern(null, 'X', null, 'de000000-0000-0000-0000-0000000000d3', '[]')$q$,
    'mindestens einen Abschnitt');
  perform testhilfe.erwarte_fehler($q$select public.vertragsvorlage_speichern(null, ' ', null, 'de000000-0000-0000-0000-0000000000d3',
    '[{"titel":"A","text":"ok"}]')$q$, 'Namen');
  perform testhilfe.erwarte_fehler($q$select public.vertragsvorlage_speichern(null, 'X', null, 'de000000-0000-0000-0000-0000000000d3',
    '[{"titel":"","text":"ok"}]')$q$, 'Abschnitt 1: Bitte einen Titel');
  perform testhilfe.erwarte_fehler($q$select public.vertragsvorlage_speichern(null, 'X', null, 'de000000-0000-0000-0000-0000000000d3',
    '[{"titel":"A","text":"ok","bedingung":"manchmal"}]')$q$, 'Bedingung gibt es nicht');
  perform testhilfe.erwarte_fehler($q$select public.vertragsvorlage_speichern(null, 'X', gen_random_uuid(), null,
    '[{"titel":"A","text":"ok"}]')$q$, 'Funktion gibt es nicht');
  perform testhilfe.zurueck();
  perform testhilfe.pruefe(not exists (select 1 from public.vertragsvorlage where organisation_id = org and name = 'X'),
    'abgelehnte Vorlage wird nicht angelegt');
  perform testhilfe.pruefe(array_length(app.vertrag_platzhalter(), 1) = 19, '19 Platzhalter');

  -- Rechte: Leitung und Buchhaltung pflegen keine Vorlagen und sehen sie nicht
  perform testhilfe.als(sl);
  perform testhilfe.erwarte_fehler(format('select public.vertragsvorlage_speichern(null, %L, null, %L, %L)', 'SL', 'de000000-0000-0000-0000-0000000000d3', abschnitte),
    'nur das Büro');
  perform testhilfe.erwarte_fehler(format('select public.vertragsvorlage_aktiv_setzen(%L, false)', v_f), 'nur das Büro');
  select count(*) into n from public.vertragsvorlage;
  perform testhilfe.pruefe(n = 0, 'Standortleitung sieht keine Vorlagen');
  perform testhilfe.zurueck();
  perform testhilfe.als(buch);
  perform testhilfe.erwarte_fehler(format('select public.vertragsvorlage_speichern(null, %L, null, %L, %L)', 'B', 'de000000-0000-0000-0000-0000000000d3', abschnitte),
    'nur das Büro');
  select count(*) into n from public.vertragsabschnitt;
  perform testhilfe.pruefe(n = 0, 'Buchhaltung sieht keine Abschnitte');
  perform testhilfe.zurueck();
  perform testhilfe.als(hr);
  select count(*) into n from public.vertragsvorlage where id in (v_f, v_fg);
  perform testhilfe.pruefe(n = 2, 'Büro sieht die Vorlagen');
  perform testhilfe.zurueck();

  -- Kein direktes Schreiben, auch nicht fürs Büro
  perform testhilfe.als(hr);
  perform testhilfe.erwarte_fehler(format($q$insert into public.vertragsvorlage (organisation_id, name) values (%L, 'Direkt')$q$, org), '');
  perform testhilfe.erwarte_fehler(format($q$insert into public.vertragsabschnitt (vorlage_id, organisation_id, reihenfolge, titel) values (%L, %L, 9, 'D')$q$, v_f, org), '');
  begin update public.vertragsvorlage set name = 'Geändert' where id = v_f; exception when others then null; end;
  begin update public.vertragsabschnitt set text = 'Geändert' where vorlage_id = v_f; exception when others then null; end;
  perform testhilfe.zurueck();
  perform testhilfe.pruefe((select name from public.vertragsvorlage where id = v_f) = 'Servicekraft'
    and not exists (select 1 from public.vertragsabschnitt where vorlage_id = v_f and text = 'Geändert'), 'direktes Ändern wirkt nicht');
  perform testhilfe.pruefe(not exists (select 1 from public.vertragsvorlage where name = 'Direkt'), 'direktes Anlegen wirkt nicht');

  -- Löschschutz und Protokoll hängen an beiden Tabellen
  perform testhilfe.pruefe((select count(*) from pg_trigger where tgname = 'loeschen_verboten'
    and tgrelid in ('public.vertragsvorlage'::regclass, 'public.vertragsabschnitt'::regclass)) = 2, 'Löschschutz an beiden Tabellen');
  perform testhilfe.pruefe(exists (select 1 from public.audit_log where tabelle = 'vertragsvorlage' and neu ->> 'id' = v_f::text),
    'Anlegen ist protokolliert');

  -- Tätigkeit je Funktion über die bestehende Funktions-Änderung (Büro)
  perform testhilfe.als(hr);
  update public.funktion set taetigkeit = 'Betreuung der Mitglieder auf der Trainingsfläche' where id = f1;
  perform testhilfe.zurueck();
  perform testhilfe.pruefe((select taetigkeit from public.funktion where id = f1) = 'Betreuung der Mitglieder auf der Trainingsfläche',
    'Tätigkeit gespeichert');

  -- Schalter „Dienstvertrag in der Mappe“: Spalte vorhanden
  perform testhilfe.pruefe((select vertrag_in_mappe from public.organisation where id = org) is not null, 'Schalter vorhanden');

  raise notice 'alle Tests bestanden';
end $$;
rollback;
