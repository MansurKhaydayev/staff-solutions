-- Dienstvertrag, Teil 2: Inhalt aus der gültigen Vorlage (Bedingungen, Platzhalter, fortlaufende Nummern)
-- und die Tätigkeitsbeschreibung im Dienstzettel.

-- Lesbare Namen der Platzhalter (für Meldungen wie „Im Vertrag fehlt: Adresse.“)
create or replace function app.vertrag_platzhalter_bezeichnung(p_name text) returns text
language sql immutable set search_path = '' as $$
  select case p_name
    when 'anrede' then 'Anrede' when 'vorname' then 'Vorname' when 'nachname' then 'Nachname'
    when 'geburtsdatum' then 'Geburtsdatum' when 'adresse' then 'Adresse' when 'arbeitgeber' then 'Arbeitgeber'
    when 'arbeitgeber_adresse' then 'Adresse des Arbeitgebers' when 'arbeitsort' then 'Arbeitsort'
    when 'funktion' then 'Funktion' when 'taetigkeit' then 'Tätigkeit der Funktion' when 'eintritt' then 'Dienstantritt'
    when 'probezeit' then 'Probezeit' when 'befristet_bis' then 'Befristungsende' when 'wochenstunden' then 'Wochenstunden'
    when 'arbeitstage' then 'Tage pro Woche' when 'beschaeftigungsart' then 'Beschäftigungsart' when 'brutto' then 'Entgelt'
    when 'zulagen' then 'Zulagen' when 'sonderzahlungen' then 'Sonderzahlungen'
    else p_name end
$$;

-- Alle Platzhalter-Werte als Text (leer = fehlt), formatiert wie im Dienstzettel
create or replace function app.vertrag_werte(p_dv uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_dv  public.dienstverhaeltnis%rowtype;
  v_ma  public.mitarbeiter%rowtype;
  v_st  public.standort%rowtype;
  v_g   public.gesellschaft%rowtype;
  v_f   public.funktion%rowtype;
  v_org public.organisation%rowtype;
  v_s   public.vertragsstand%rowtype;
  v_e   public.entgelt%rowtype;
  v_zulagen text;
  v_adresse text := '';
begin
  select * into v_dv from public.dienstverhaeltnis where id = p_dv;
  if not found then
    return null;
  end if;
  select * into v_ma from public.mitarbeiter where id = v_dv.mitarbeiter_id;
  select * into v_st from public.standort where id = v_dv.heimstandort_id;
  select * into v_g from public.gesellschaft where id = v_dv.gesellschaft_id;
  select * into v_f from public.funktion where id = v_dv.funktion_id;
  select * into v_org from public.organisation where id = v_dv.organisation_id;
  v_s := app.stand_am(v_dv.id, v_dv.eintritt);
  select * into v_e from public.entgelt where dienstverhaeltnis_id = v_dv.id and storniert_am is null and gueltig_ab <= v_dv.eintritt
    order by gueltig_ab desc limit 1;
  select string_agg(z.art || ' € ' || app.betrag(coalesce(z.brutto, z.netto)) || case when z.brutto is not null then ' brutto' else ' netto' end
           || ' monatlich', ', ' order by z.gueltig_ab, z.art)
    into v_zulagen
    from public.zulage z
    where z.dienstverhaeltnis_id = v_dv.id and z.gueltig_ab <= v_dv.eintritt
      and (z.gueltig_bis is null or z.gueltig_bis >= v_dv.eintritt);
  if nullif(btrim(coalesce(v_ma.strasse, '')), '') is not null and nullif(btrim(coalesce(v_ma.plz, '')), '') is not null
     and nullif(btrim(coalesce(v_ma.ort, '')), '') is not null then
    v_adresse := btrim(v_ma.strasse) || ', ' || btrim(v_ma.plz) || ' ' || btrim(v_ma.ort);
  end if;

  return jsonb_build_object(
    'anrede', coalesce(btrim(v_ma.anrede), ''),
    'vorname', coalesce(btrim(v_ma.vorname), ''),
    'nachname', coalesce(btrim(v_ma.nachname), ''),
    'geburtsdatum', coalesce(to_char(v_ma.geburtsdatum, 'DD.MM.YYYY'), ''),
    'adresse', v_adresse,
    'arbeitgeber', coalesce(v_g.name, ''),
    'arbeitgeber_adresse', coalesce(nullif(concat_ws(', ', nullif(btrim(v_g.strasse), ''),
      nullif(btrim(concat_ws(' ', v_g.plz, v_g.ort)), '')), ''), ''),
    'arbeitsort', coalesce(v_st.vertragsbezeichnung, v_st.name, ''),
    'funktion', coalesce(v_f.name, ''),
    'taetigkeit', coalesce(btrim(v_f.taetigkeit), ''),
    'eintritt', coalesce(to_char(v_dv.eintritt, 'DD.MM.YYYY'), ''),
    'probezeit', coalesce(v_org.probezeit_monate || case when v_org.probezeit_monate = 1 then ' Monat' else ' Monate' end, ''),
    'befristet_bis', coalesce(to_char(v_dv.befristet_bis, 'DD.MM.YYYY'), ''),
    'wochenstunden', coalesce(app.zahl(v_s.wochenstunden), ''),
    'arbeitstage', coalesce(v_s.arbeitstage_woche::text, ''),
    'beschaeftigungsart', coalesce(case v_s.beschaeftigungsart when 'vollzeit' then 'Vollzeit' when 'teilzeit' then 'Teilzeit'
      when 'geringfuegig' then 'geringfügiger Beschäftigung' end, ''),
    'brutto', coalesce(case when v_e.brutto is not null then '€ ' || app.betrag(v_e.brutto) || ' brutto monatlich'
      when v_e.netto is not null then '€ ' || app.betrag(v_e.netto) || ' netto monatlich (Brutto wird vom Lohnverrechner ermittelt)' end, ''),
    'zulagen', coalesce(v_zulagen, 'keine'),
    'sonderzahlungen', case when v_dv.sonderzahlung then '13. und 14. Gehalt laut gesonderter Vereinbarung'
      else 'keine gesonderte Vereinbarung' end,
    -- Für die Bedingungen (keine Platzhalter)
    '_befristet', v_dv.befristet_bis is not null,
    '_teilzeit', coalesce(v_s.wochenstunden < v_org.vollzeit_stunden, false),
    '_geringfuegig', coalesce(v_s.beschaeftigungsart = 'geringfuegig'
      or coalesce(v_e.brutto, v_e.netto) <= v_org.geringfuegig_grenze, false),
    '_zulage', v_zulagen is not null);
end $$;

-- Ersetzt {{name}} (auch mit Leerzeichen innen) durch den Wert
create or replace function app.vertrag_ersetzen(p_text text, p_werte jsonb) returns text
language plpgsql immutable set search_path = '' as $$
declare
  v_text text := coalesce(p_text, '');
  v_name text;
begin
  foreach v_name in array app.vertrag_platzhalter() loop
    v_text := regexp_replace(v_text, '\{\{\s*' || v_name || '\s*\}\}',
      replace(coalesce(p_werte ->> v_name, ''), '\', '\\'), 'g');
  end loop;
  return v_text;
end $$;

-- Platzhalter, die in einem Text vorkommen (Reihenfolge des Auftretens)
create or replace function app.vertrag_platzhalter_in(p_text text) returns text[]
language sql immutable set search_path = '' as $$
  select coalesce(array_agg(n order by o), '{}') from (
    select btrim(m[1]) n, min(o) o
    from regexp_matches(coalesce(p_text, ''), '\{\{([^{}]*)\}\}', 'g') with ordinality as t(m, o)
    group by btrim(m[1])) x
$$;

-- Inhalt des Dienstvertrags im Format von pdf.js (felder, abschnitte, unterschrift_zeilen)
create or replace function app.dienstvertrag_inhalt(p_dv uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_vorlage uuid := app.vertragsvorlage_fuer(p_dv);
  v_werte jsonb;
  v_dz jsonb;
  v_abschnitte jsonb := '[]';
  v_fehlend text[] := '{}';
  v_name text;
  v_nr int := 0;
  r record;
begin
  if v_vorlage is null then
    return null;
  end if;
  v_werte := app.vertrag_werte(p_dv);
  v_dz := app.dienstzettel_inhalt(p_dv);
  for r in
    select a.titel, a.text from public.vertragsabschnitt a
    where a.vorlage_id = v_vorlage
      and (a.bedingung = 'immer'
        or (a.bedingung = 'befristet' and (v_werte ->> '_befristet')::boolean)
        or (a.bedingung = 'unbefristet' and not (v_werte ->> '_befristet')::boolean)
        or (a.bedingung = 'teilzeit' and (v_werte ->> '_teilzeit')::boolean)
        or (a.bedingung = 'geringfuegig' and (v_werte ->> '_geringfuegig')::boolean)
        or (a.bedingung = 'zulage' and (v_werte ->> '_zulage')::boolean))
    order by a.reihenfolge
  loop
    v_nr := v_nr + 1;
    foreach v_name in array app.vertrag_platzhalter_in(r.titel || ' ' || r.text) loop
      if coalesce(v_werte ->> v_name, '') = '' and not (v_name = any (v_fehlend)) then
        v_fehlend := v_fehlend || v_name;
      end if;
    end loop;
    v_abschnitte := v_abschnitte || jsonb_build_array(jsonb_build_object(
      'titel', '§ ' || v_nr || ' ' || app.vertrag_ersetzen(r.titel, v_werte),
      'text', app.vertrag_ersetzen(r.text, v_werte)));
  end loop;

  return jsonb_build_object(
    'art', 'dienstvertrag',
    'vorlage_id', v_vorlage,
    'kopf', v_dz -> 'kopf',
    'titel', 'DIENSTVERTRAG',
    'untertitel', (select name from public.vertragsvorlage where id = v_vorlage),
    'felder', jsonb_build_array(v_dz -> 'felder' -> 0, v_dz -> 'felder' -> 1),
    'abschnitte', v_abschnitte,
    'unterschrift_zeilen', v_dz -> 'unterschrift_zeilen',
    'fehlend', to_jsonb(v_fehlend));
end $$;

-- Dienstzettel: Feld „Tätigkeit“ = Funktion – Tätigkeitsbeschreibung (wenn gepflegt)
create or replace function app.dienstzettel_inhalt(p_dv uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_dv  public.dienstverhaeltnis%rowtype;
  v_ma  public.mitarbeiter%rowtype;
  v_st  public.standort%rowtype;
  v_g   public.gesellschaft%rowtype;
  v_org public.organisation%rowtype;
  v_s   public.vertragsstand%rowtype;
  v_e   public.entgelt%rowtype;
  v_f   public.funktion%rowtype;
  v_z   numeric;
  v_adresse text;
begin
  select * into v_dv from public.dienstverhaeltnis where id = p_dv;
  select * into v_ma from public.mitarbeiter where id = v_dv.mitarbeiter_id;
  select * into v_st from public.standort where id = v_dv.heimstandort_id;
  select * into v_g from public.gesellschaft where id = v_dv.gesellschaft_id;
  select * into v_org from public.organisation where id = v_dv.organisation_id;
  select * into v_f from public.funktion where id = v_dv.funktion_id;
  v_s := app.stand_am(v_dv.id, v_dv.eintritt);
  select * into v_e from public.entgelt where dienstverhaeltnis_id = v_dv.id and storniert_am is null and gueltig_ab <= v_dv.eintritt
    order by gueltig_ab desc limit 1;
  select netto into v_z from public.zulage where dienstverhaeltnis_id = v_dv.id and art = 'Leiterzulage' order by gueltig_ab limit 1;
  v_adresse := concat_ws(', ', v_g.strasse, concat_ws(' ', v_g.plz, v_g.ort));

  return jsonb_build_object(
    'art', 'dienstzettel',
    'kopf', jsonb_build_object('firma', v_g.name, 'adresse', v_adresse),
    'titel', 'DIENSTZETTEL',
    'untertitel', 'gemäß § 2 Arbeitsvertragsrechts-Anpassungsgesetz (AVRAG)',
    'felder', jsonb_build_array(
      jsonb_build_array('Arbeitgeber', concat_ws(', ', v_g.name, v_adresse)),
      jsonb_build_array('Arbeitnehmer/in', concat_ws(' ', v_ma.anrede, v_ma.vorname, v_ma.nachname)
        || ', geboren am ' || to_char(v_ma.geburtsdatum, 'DD.MM.YYYY') || E'\n'
        || concat_ws(', ', v_ma.strasse, concat_ws(' ', v_ma.plz, v_ma.ort))),
      jsonb_build_array('Beginn', to_char(v_dv.eintritt, 'DD.MM.YYYY')),
      jsonb_build_array('Probezeit', v_org.probezeit_monate || case when v_org.probezeit_monate = 1 then ' Monat' else ' Monate' end),
      jsonb_build_array('Befristung', case when v_dv.befristet_bis is null then 'unbefristet'
        else 'befristet bis ' || to_char(v_dv.befristet_bis, 'DD.MM.YYYY') end),
      jsonb_build_array('Arbeitsort', coalesce(v_st.vertragsbezeichnung, v_st.name)),
      jsonb_build_array('Tätigkeit', v_f.name || coalesce(' – ' || nullif(btrim(v_f.taetigkeit), ''), '')),
      jsonb_build_array('Arbeitszeit', case v_s.beschaeftigungsart when 'vollzeit' then 'Vollzeit'
        when 'teilzeit' then 'Teilzeit' else 'Geringfügig' end || ', ' || app.zahl(v_s.wochenstunden)
        || ' Stunden pro Woche' || coalesce(', verteilt auf ' || v_s.arbeitstage_woche || ' Tage', '')),
      jsonb_build_array('Entgelt', case when v_e.brutto is not null then '€ ' || app.betrag(v_e.brutto) || ' brutto monatlich'
        else '€ ' || app.betrag(v_e.netto) || ' netto monatlich (Brutto wird vom Lohnverrechner ermittelt)' end),
      jsonb_build_array('Sonderzahlungen', case when v_dv.sonderzahlung
        then '13. und 14. Gehalt laut gesonderter Vereinbarung' else 'keine gesonderte Vereinbarung' end))
      || case when v_z is null then '[]'::jsonb
         else jsonb_build_array(jsonb_build_array('Leiterzulage', '€ ' || app.betrag(v_z) || ' netto monatlich laut gesonderter Vereinbarung')) end,
    'abschnitte', coalesce((
      select jsonb_agg(jsonb_build_object('titel', t.titel, 'text', t.text) order by t.reihenfolge, t.schluessel)
      from (select distinct on (b.schluessel) b.* from public.textbaustein b
            where b.organisation_id = v_dv.organisation_id and b.aktiv
              and (b.gesellschaft_id is null or b.gesellschaft_id = v_dv.gesellschaft_id)
            order by b.schluessel, b.gesellschaft_id nulls last) t), '[]'),
    'unterschrift_zeilen', jsonb_build_array(
      jsonb_build_object('rolle', 'mitarbeiter', 'beschriftung', 'Arbeitnehmer/in: ' || v_ma.vorname || ' ' || v_ma.nachname),
      jsonb_build_object('rolle', 'arbeitgeber', 'beschriftung', 'Arbeitgeber: ' || v_g.name)));
end $$;

revoke execute on function app.vertrag_platzhalter_bezeichnung(text), app.vertrag_werte(uuid), app.vertrag_ersetzen(text, jsonb),
  app.vertrag_platzhalter_in(text), app.dienstvertrag_inhalt(uuid) from public, anon;
grant execute on function app.vertrag_platzhalter_bezeichnung(text), app.vertrag_ersetzen(text, jsonb),
  app.vertrag_platzhalter_in(text) to authenticated;
