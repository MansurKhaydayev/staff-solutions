-- Dienstvertrag in der Mappe: Schritt nach dem Dienstzettel, Einstellung, fehlende Vorlage, Fassung,
-- Vorlage geändert, Sichtregeln, Arbeitgeber-Unterschrift, Neu-Anfordern, Übergabe-Wahl, offene Punkte (Migration 045)
-- Löschversuche stehen nicht im Test (Supabase fragt sonst nach); geprüft wird, dass der Löschschutz-Trigger hängt.
begin;
do $$
declare
  org uuid := 'de000000-0000-0000-0000-000000000001';
  f1 uuid := 'de000000-0000-0000-0000-0000000000f1';
  f3 uuid := 'de000000-0000-0000-0000-0000000000f3';
  e1 uuid := 'de000000-0000-0000-0000-0000000000e1';
  hr uuid := testhilfe.benutzer('hr');
  gf uuid := testhilfe.benutzer('geschaeftsfuehrung');
  sl uuid := testhilfe.benutzer('standortleitung', array[e1]::uuid[]);
  dv uuid; dv2 uuid; dv_alt uuid; dz uuid; dz2 uuid; vt uuid; vt2 uuid; fertig uuid; v_vorlage uuid; v_neu uuid;
  m jsonb; s jsonb; f_dz text; f_vt text; f_vt_alt text; n int;
  h text := repeat('ab', 32);
  ablegen text := 'select public.mappe_ablegen(%L, %L, %L, %L, %L, %L, %L, %L, %L, %L, %L)';
  ag text := 'select public.arbeitgeber_ablegen(%L, %L, %L, %L, %L, %L, %L)';
begin
  update public.funktion set taetigkeit = 'Mitglieder betreuen' where id = f1;
  update public.organisation set vertrag_in_mappe = false, vertrag_ab = null where id = org;
  dv := testhilfe.mitarbeiter_anlegen(hr, e1, f1);
  dv2 := testhilfe.mitarbeiter_anlegen(hr, e1, f3);
  dv_alt := testhilfe.mitarbeiter_anlegen(hr, e1, f1);
  update public.dienstverhaeltnis set eintritt = eintritt - 400 where id = dv_alt;  -- war schon vorher da
  insert into storage.objects (bucket_id, name, metadata)
  select 'personalakte', org || '/' || x, '{"size":5000,"mimetype":"application/pdf"}'::jsonb
  from unnest(array[dv || '/vereinbarung/dz.pdf', dv || '/vereinbarung/vt.pdf', dv || '/vereinbarung/vt2.pdf', dv || '/vereinbarung/ag.pdf',
    dv || '/vereinbarung/dz2.pdf', dv || '/vereinbarung/vt3.pdf', dv || '/unterschrift/m.png', dv || '/unterschrift/ag.png']) x;

  -- Einstellung aus: Mappe wie bisher (kein Vertrag)
  perform testhilfe.als(sl);
  m := public.mappe_inhalt(dv);
  perform testhilfe.pruefe(not exists (select 1 from jsonb_array_elements(m -> 'schritte') x where x ->> 'art' = 'dienstvertrag'),
    'Einstellung aus: kein Vertrag');
  perform testhilfe.pruefe(m ? 'uebergabe' and m -> 'uebergabe' = 'null'::jsonb, 'noch keine Übergabe gewählt');
  perform testhilfe.zurueck();

  -- Einstellung an: „ab“-Datum wird gesetzt, Vertrag direkt nach dem Dienstzettel
  update public.organisation set vertrag_in_mappe = true where id = org;
  perform testhilfe.pruefe((select vertrag_ab from public.organisation where id = org) = app.heute_wien(), 'Vertrag ab heute');
  -- Eine eigene Vorlage für die Servicekraft, keine für Reinigung (Firmen-Vorlage ausschalten)
  perform testhilfe.als(hr);
  perform public.vertragsvorlage_aktiv_setzen(id, false) from public.vertragsvorlage
    where organisation_id = org and aktiv and ersetzt_durch is null;
  v_vorlage := public.vertragsvorlage_speichern(null, 'Servicekraft', f1, null,
    '[{"titel":"Beginn","text":"{{vorname}} ab {{eintritt}}"},{"titel":"Adresse","text":"{{adresse}}"}]');
  perform testhilfe.zurueck();

  perform testhilfe.als(sl);
  m := public.mappe_inhalt(dv);
  perform testhilfe.pruefe(m -> 'schritte' -> 0 ->> 'art' = 'dienstzettel' and m -> 'schritte' -> 1 ->> 'art' = 'dienstvertrag'
    and m -> 'schritte' -> 2 ->> 'art' = 'onboarding', 'Reihenfolge: Dienstzettel, Vertrag, Onboarding');
  s := m -> 'schritte' -> 1;
  perform testhilfe.pruefe(s ->> 'status' = 'offen' and length(s ->> 'fassung') = 64 and s -> 'inhalt' ->> 'titel' = 'DIENSTVERTRAG',
    'Vertrag offen mit Fassung und Inhalt');
  f_dz := m -> 'schritte' -> 0 ->> 'fassung';
  f_vt := s ->> 'fassung';
  perform testhilfe.pruefe(not exists (select 1 from jsonb_array_elements(public.mappe_inhalt(dv2) -> 'schritte') x
    where x ->> 'art' = 'dienstvertrag'), 'ohne passende Vorlage kein Vertrag in der Mappe');
  perform testhilfe.pruefe(not exists (select 1 from jsonb_array_elements(public.mappe_inhalt(dv_alt) -> 'schritte') x
    where x ->> 'art' = 'dienstvertrag'), 'wer schon vorher da war, bekommt keinen Vertrag vorgelegt');
  perform testhilfe.zurueck();

  -- Offene Punkte: Vorlage fehlt nur fürs Büro, Vertrag unterschreiben für alle mit Dokument-Recht
  perform testhilfe.als(hr);
  perform testhilfe.pruefe(exists (select 1 from public.offene_punkte() o where o.dienstverhaeltnis_id = dv2 and o.art = 'vertrag_vorlage'
    and o.beschreibung = 'Keine Vertragsvorlage für Funktion Reinigungskraft'), 'Büro: Vorlage fehlt');
  perform testhilfe.pruefe(exists (select 1 from public.offene_punkte() o where o.dienstverhaeltnis_id = dv and o.art = 'dienstvertrag'
    and o.beschreibung = 'Dienstvertrag unterschreiben lassen'), 'Büro: Vertrag unterschreiben lassen');
  perform testhilfe.pruefe(not exists (select 1 from public.offene_punkte() o where o.dienstverhaeltnis_id = dv_alt
    and o.art in ('dienstvertrag', 'vertrag_vorlage')), 'kein Punkt für den Altbestand');
  perform testhilfe.zurueck();
  perform testhilfe.als(sl);
  perform testhilfe.pruefe(not exists (select 1 from public.offene_punkte() o where o.art = 'vertrag_vorlage'), 'Leitung: kein Vorlagen-Punkt');
  perform testhilfe.pruefe(exists (select 1 from public.offene_punkte() o where o.dienstverhaeltnis_id = dv and o.art = 'dienstvertrag'),
    'Leitung: Vertrag unterschreiben lassen');
  perform testhilfe.zurueck();

  -- Vertrag vor dem Dienstzettel: abgelehnt; ablehnen geht nie; falsche Fassung abgelehnt
  perform testhilfe.als_dienst();
  perform testhilfe.erwarte_fehler(format(ablegen, sl, dv, 'dienstvertrag', null, f_vt, 'unterschrieben',
    org || '/' || dv || '/vereinbarung/vt.pdf', h, org || '/' || dv || '/unterschrift/m.png', h, null), 'zuerst den Dienstzettel');
  perform testhilfe.erwarte_fehler(format(ablegen, sl, dv, 'dienstvertrag', null, f_vt, 'abgelehnt',
    org || '/' || dv || '/vereinbarung/vt.pdf', h, null, null, null), 'Den Vertrag kann man nicht ablehnen.');
  dz := public.mappe_ablegen(sl, dv, 'dienstzettel', null, f_dz, 'unterschrieben',
    org || '/' || dv || '/vereinbarung/dz.pdf', h, org || '/' || dv || '/unterschrift/m.png', h, null);
  perform testhilfe.erwarte_fehler(format(ablegen, sl, dv, 'dienstvertrag', null, repeat('0', 64), 'unterschrieben',
    org || '/' || dv || '/vereinbarung/vt.pdf', h, org || '/' || dv || '/unterschrift/m.png', h, null), 'Die Daten wurden geändert');
  perform testhilfe.zurueck();

  -- Vorlage nach dem Öffnen geändert: andere Fassung, alte wird abgelehnt
  perform testhilfe.als(hr);
  v_neu := public.vertragsvorlage_speichern(v_vorlage, 'Servicekraft', f1, null,
    '[{"titel":"Beginn","text":"{{vorname}} beginnt am {{eintritt}}"},{"titel":"Adresse","text":"{{adresse}}"}]');
  perform testhilfe.zurueck();
  perform testhilfe.als(sl);
  f_vt_alt := f_vt;
  f_vt := public.mappe_inhalt(dv) -> 'schritte' -> 1 ->> 'fassung';
  perform testhilfe.zurueck();
  perform testhilfe.pruefe(f_vt <> f_vt_alt, 'geänderte Vorlage ergibt eine andere Fassung');
  perform testhilfe.als_dienst();
  perform testhilfe.erwarte_fehler(format(ablegen, sl, dv, 'dienstvertrag', null, f_vt_alt, 'unterschrieben',
    org || '/' || dv || '/vereinbarung/vt.pdf', h, org || '/' || dv || '/unterschrift/m.png', h, null),
    'Die Daten wurden geändert. Bitte die Mappe neu öffnen.');
  perform testhilfe.zurueck();

  -- Adresse fehlt: nicht unterschreibbar, Meldung nennt das Feld
  update public.mitarbeiter set strasse = null where id = (select mitarbeiter_id from public.dienstverhaeltnis where id = dv);
  perform testhilfe.als(sl);
  s := public.mappe_inhalt(dv) -> 'schritte' -> 1;
  perform testhilfe.zurueck();
  perform testhilfe.pruefe(s -> 'inhalt' -> 'fehlend' = '["adresse"]'::jsonb, 'Mappe meldet die fehlende Adresse');
  perform testhilfe.als_dienst();
  perform testhilfe.erwarte_fehler(format(ablegen, sl, dv, 'dienstvertrag', null, s ->> 'fassung', 'unterschrieben',
    org || '/' || dv || '/vereinbarung/vt.pdf', h, org || '/' || dv || '/unterschrift/m.png', h, null), 'Im Vertrag fehlt: Adresse.');
  perform testhilfe.zurueck();
  update public.mitarbeiter set strasse = 'Testgasse 1' where id = (select mitarbeiter_id from public.dienstverhaeltnis where id = dv);

  -- Unterschreiben: abgelegt als Vereinbarung mit Vorlage-Fassung; doppelt absenden liefert dasselbe
  perform testhilfe.als_dienst();
  vt := public.mappe_ablegen(sl, dv, 'dienstvertrag', null, f_vt, 'unterschrieben',
    org || '/' || dv || '/vereinbarung/vt.pdf', h, org || '/' || dv || '/unterschrift/m.png', h, null);
  vt2 := public.mappe_ablegen(sl, dv, 'dienstvertrag', null, f_vt, 'unterschrieben',
    org || '/' || dv || '/vereinbarung/vt2.pdf', h, org || '/' || dv || '/unterschrift/m.png', h, null);
  perform testhilfe.zurueck();
  perform testhilfe.pruefe(vt = vt2, 'zweites Absenden liefert dasselbe Dokument');
  perform testhilfe.pruefe((select typ = 'dienstvertrag' and kategorie = 'vereinbarung' and status = 'unterschrieben'
    and bezeichnung = 'Dienstvertrag' and vertragsvorlage_id = v_neu and inhalt_hash = f_vt from public.dokument where id = vt),
    'Vertrag abgelegt mit Fassung der Vorlage');
  perform testhilfe.pruefe(exists (select 1 from public.unterschrift where dokument_id = vt and rolle = 'mitarbeiter'), 'Unterschrift des Mitarbeiters');

  -- Danach: Mappe zeigt erledigt; Standortleitung sieht das Dokument nicht (Gehalt)
  perform testhilfe.als(sl);
  s := public.mappe_inhalt(dv) -> 'schritte' -> 1;
  perform testhilfe.pruefe(s ->> 'status' = 'unterschrieben' and not (s ? 'inhalt'), 'nach der Unterschrift kein Inhalt mehr');
  select count(*) into n from public.dokument where id = vt;
  perform testhilfe.pruefe(n = 0, 'Standortleitung sieht den unterschriebenen Vertrag nicht');
  perform testhilfe.pruefe(not exists (select 1 from public.offene_punkte() o where o.dienstverhaeltnis_id = dv and o.art = 'dienstvertrag'),
    'Punkt „Vertrag unterschreiben“ erledigt');
  perform testhilfe.zurueck();

  -- Arbeitgeber: Liste mit Typ, Vertrag direkt nach dem Dienstzettel
  perform testhilfe.als(gf);
  perform testhilfe.pruefe((select array_agg(o.typ order by ord) from (select l.typ, row_number() over () ord
    from public.arbeitgeber_offen_liste() l where l.dienstverhaeltnis_id = dv) o) = array['dienstzettel', 'dienstvertrag'],
    'Arbeitgeber-Liste: Dienstzettel, dann Vertrag');
  perform testhilfe.pruefe(public.arbeitgeber_inhalt(vt) ->> 'typ' = 'dienstvertrag'
    and not (public.arbeitgeber_inhalt(vt) ->> 'geaendert')::boolean, 'Arbeitgeber-Inhalt mit Typ, unverändert');
  perform testhilfe.pruefe(exists (select 1 from public.offene_punkte() o where o.dienstverhaeltnis_id = dv and o.art = 'arbeitgeber'
    and o.beschreibung = 'Arbeitgeber-Unterschrift fehlt (Vertrag)'), 'offener Punkt Arbeitgeber auch für den Vertrag');
  perform testhilfe.pruefe(not exists (select 1 from public.arbeitgeber_offen() o where o.dokument_id = vt),
    'alte Liste (ältere App) zeigt nur Dienstzettel');
  perform testhilfe.zurueck();
  perform testhilfe.als(hr);
  perform testhilfe.erwarte_fehler('select * from public.arbeitgeber_offen_liste()', 'Keine Berechtigung');
  perform testhilfe.zurueck();
  perform testhilfe.als_dienst();
  perform testhilfe.erwarte_fehler(format(ag, gf, vt, repeat('0', 64), org || '/' || dv || '/vereinbarung/ag.pdf', h,
    org || '/' || dv || '/unterschrift/ag.png', h), 'Die Daten wurden geändert');
  fertig := public.arbeitgeber_ablegen(gf, vt, f_vt, org || '/' || dv || '/vereinbarung/ag.pdf', h, org || '/' || dv || '/unterschrift/ag.png', h);
  perform testhilfe.zurueck();
  perform testhilfe.pruefe((select typ = 'dienstvertrag' and status = 'abgeschlossen' and vertragsvorlage_id = v_neu
    from public.dokument where id = fertig), 'Vertrag abgeschlossen');
  select count(*) into n from public.unterschrift where dokument_id = fertig;
  perform testhilfe.pruefe(n = 2, 'beide Unterschriften am fertigen Vertrag');
  perform testhilfe.als(gf);
  perform testhilfe.erwarte_fehler(format('select public.arbeitgeber_inhalt(%L)', fertig), 'Dieser Vertrag ist schon fertig unterschrieben.');
  perform testhilfe.pruefe((public.arbeitgeber_inhalt(vt) ->> 'erledigt')::boolean, 'erneutes Öffnen nennt das fertige Dokument');
  perform testhilfe.zurueck();

  -- Vermerke: ausgehändigt ja, an den Lohnverrechner nein
  perform testhilfe.als(hr);
  perform testhilfe.erwarte_fehler(format('select public.dienstzettel_vermerken(%L, %L)', fertig, 'uebermittelt'), 'nicht an den Lohnverrechner');
  perform public.dienstzettel_vermerken(fertig, 'ausgehaendigt', 'ausdruck');
  perform testhilfe.zurueck();
  perform testhilfe.pruefe((select ausgehaendigt_art = 'ausdruck' from public.dokument where id = fertig), 'Vertrag ausgehändigt vermerkt');

  -- Dienstzettel neu anfordern: Vertrag wird mit angefordert
  perform testhilfe.als(hr);
  perform public.dienstzettel_neu_anfordern(dz, 'Stunden falsch');
  perform testhilfe.zurueck();
  perform testhilfe.pruefe((select neu_angefordert_grund = 'Stunden falsch' from public.dokument where id = fertig), 'Vertrag mit angefordert');
  perform testhilfe.als(sl);
  m := public.mappe_inhalt(dv);
  perform testhilfe.pruefe(m -> 'schritte' -> 0 ->> 'status' = 'offen' and m -> 'schritte' -> 1 ->> 'status' = 'offen',
    'Mappe bietet beide Dokumente wieder an');
  perform testhilfe.pruefe(exists (select 1 from public.offene_punkte() o where o.dienstverhaeltnis_id = dv and o.art = 'dienstvertrag'
    and o.beschreibung = 'Dienstvertrag neu unterschreiben lassen'), 'Punkt: Vertrag neu unterschreiben');
  perform testhilfe.zurueck();
  perform testhilfe.als(gf);
  perform testhilfe.erwarte_fehler(format('select public.arbeitgeber_inhalt(%L)', fertig), 'wird neu erstellt');
  perform testhilfe.zurueck();

  -- Neue Unterschriften ersetzen die alten Fassungen; kein alter Vertrag bleibt gültig
  perform testhilfe.als(sl);
  m := public.mappe_inhalt(dv);
  perform testhilfe.zurueck();
  perform testhilfe.als_dienst();
  dz2 := public.mappe_ablegen(sl, dv, 'dienstzettel', null, m -> 'schritte' -> 0 ->> 'fassung', 'unterschrieben',
    org || '/' || dv || '/vereinbarung/dz2.pdf', h, org || '/' || dv || '/unterschrift/m.png', h, null);
  vt2 := public.mappe_ablegen(sl, dv, 'dienstvertrag', null, m -> 'schritte' -> 1 ->> 'fassung', 'unterschrieben',
    org || '/' || dv || '/vereinbarung/vt3.pdf', h, org || '/' || dv || '/unterschrift/m.png', h, null);
  perform testhilfe.zurueck();
  perform testhilfe.pruefe((select ersetzt_durch = vt2 from public.dokument where id = fertig), 'alter Vertrag ersetzt, bleibt erhalten');
  perform testhilfe.pruefe((app.aktueller_dienstvertrag(dv)).id = vt2, 'nur der neue Vertrag gilt');

  -- Nur den Vertrag neu anfordern: Dienstzettel bleibt
  perform testhilfe.als(hr);
  perform public.dienstzettel_neu_anfordern(vt2, 'Tippfehler');
  perform testhilfe.zurueck();
  perform testhilfe.pruefe((select neu_angefordert_am is null from public.dokument where id = dz2), 'Dienstzettel bleibt gültig');

  -- Übergabe-Wahl: jede Wahl neue Zeile, die letzte gilt; nur mit Mappen-Recht
  perform testhilfe.als(sl);
  perform public.uebergabe_festhalten(dv, 'ausdruck');
  perform public.uebergabe_festhalten(dv, 'email');
  perform testhilfe.pruefe(public.mappe_inhalt(dv) ->> 'uebergabe' = 'email', 'letzte Wahl gilt');
  perform testhilfe.erwarte_fehler(format('select public.uebergabe_festhalten(%L, %L)', dv, 'fax'), 'Ausdruck oder E-Mail');
  perform testhilfe.zurueck();
  select count(*) into n from public.unterlagen_uebergabe where dienstverhaeltnis_id = dv;
  perform testhilfe.pruefe(n = 2, 'beide Wahlen bleiben erhalten');
  perform testhilfe.als(testhilfe.benutzer('buchhaltung'));
  perform testhilfe.erwarte_fehler(format('select public.uebergabe_festhalten(%L, %L)', dv, 'email'), 'Keine Berechtigung');
  perform testhilfe.zurueck();
  perform testhilfe.als(hr);
  perform testhilfe.erwarte_fehler(format($q$insert into public.unterlagen_uebergabe (organisation_id, dienstverhaeltnis_id, art)
    values (%L, %L, 'email')$q$, org, dv), '');
  perform testhilfe.zurueck();
  perform testhilfe.pruefe((select count(*) from pg_trigger where tgname = 'loeschen_verboten'
    and tgrelid = 'public.unterlagen_uebergabe'::regclass) = 1, 'Löschschutz an der Übergabe');

  -- Einstellung wieder aus: offener Vertrag verschwindet aus Mappe und Punkten
  update public.organisation set vertrag_in_mappe = false where id = org;
  perform testhilfe.als(hr);
  perform testhilfe.pruefe(not exists (select 1 from public.offene_punkte() o where o.art in ('dienstvertrag', 'vertrag_vorlage')),
    'Einstellung aus: keine Vertrags-Punkte');
  perform testhilfe.zurueck();

  raise notice 'alle Tests bestanden';
end $$;
rollback;
