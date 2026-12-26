-- =====================================================================
-- 053 Kleine Sicherungen
--   1. Änderungen an Zugängen, Rechten und Einstellungen stehen jetzt im Änderungsprotokoll.
--   2. Der letzte Admin einer Firma kann sich nicht mehr selbst aussperren.
--   3. „Heute“ ist überall der Tag in Wien (current_date rechnet in Weltzeit, also nachts um 1–2 Stunden falsch).
--   4. Drei Funktionen sind für nicht angemeldete Besucher gar nicht mehr aufrufbar.
--   5. Ein unterschriebener Dienstvertrag lässt sich nicht durch eine beliebige Datei ersetzen.
--   6. „Ablehnung vermerken“ doppelt abgeschickt ergibt nur einen Eintrag.
--   7. Probearbeit sehen und ändern: nur noch mit Leitungsrolle (und wie bisher das Personalbüro).
--   8. Zwei fehlende Indizes.
-- Verträgt sich mit der bisherigen App: keine Funktion ändert Namen, Eingaben oder Ausgaben.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Protokoll für Zugänge, Rechte und Einstellungen
--    Eigene Funktion statt app.audit, weil nicht jede Tabelle eine Spalte id hat:
--      organisation: die Firma ist der Datensatz; profil, zustaendigkeit: user_id;
--      rollen_recht: kein einzelner Schlüssel, die Rolle steht in alt/neu.
--    Lesen darf das Protokoll unverändert nur die Zentrale der Firma (Regel buero_liest_protokoll).
-- ---------------------------------------------------------------------
create or replace function app.audit_einstellung() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_alt  jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end;
  v_neu  jsonb := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end;
  v_satz jsonb := coalesce(v_neu, v_alt);
  v_org  uuid  := case when tg_table_name = 'organisation' then v_satz ->> 'id' else v_satz ->> 'organisation_id' end;
  v_demo timestamptz;
begin
  if v_alt = v_neu then return null; end if;  -- gespeichert, ohne etwas zu ändern
  -- analyse_recht_setzen schreibt seinen eigenen Eintrag
  if tg_table_name = 'rollen_recht' and current_setting('app.analyse_recht_setzen', true) = 'ja' then return null; end if;
  -- Die Firma selbst wird gerade gelöscht: kein Eintrag mehr möglich
  select o.demo_bis into v_demo from public.organisation o where o.id = v_org;
  if not found then return null; end if;
  -- Demo-Firma, die das System anlegt oder löscht: das Kopieren der Vorlage ist keine Änderung eines Benutzers
  if v_demo is not null and (select auth.uid()) is null then return null; end if;

  insert into public.audit_log (organisation_id, user_id, tabelle, datensatz_id, aktion, alt, neu)
  values (v_org, (select auth.uid()), tg_table_name, coalesce(v_satz ->> 'id', v_satz ->> 'user_id')::uuid, tg_op, v_alt, v_neu);
  return null;
end $$;
revoke execute on function app.audit_einstellung() from public, anon, authenticated;

do $$
declare t text;
begin
  foreach t in array array['profil', 'rollen_recht', 'zustaendigkeit', 'lohnverrechner', 'brutto_tabelle', 'funktion',
                           'standort', 'gesellschaft'] loop
    execute format('create trigger audit_%1$s after insert or update or delete on public.%1$I
      for each row execute function app.audit_einstellung()', t);
  end loop;
end $$;
-- Mit der Firma verschwindet auch ihr Protokoll, darum hier kein Eintrag beim Löschen
create trigger audit_organisation after insert or update on public.organisation
  for each row execute function app.audit_einstellung();

-- ---------------------------------------------------------------------
-- 2. Mindestens ein Admin je Firma
--    Geprüft wird nach der Änderung. Die Firma wird dafür gesperrt: Stufen sich zwei Admins gleichzeitig
--    herab, wartet der zweite und sieht dann, dass er der letzte ist.
--    Ohne angemeldete Person (Betreiber, Löschen einer Demo oder ganzen Firma) greift die Regel nicht.
-- ---------------------------------------------------------------------
create or replace function app.letzter_admin() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null or old.rolle <> 'admin' then return null; end if;
  perform 1 from public.organisation where id = old.organisation_id for no key update;
  if not exists (select 1 from public.profil p where p.organisation_id = old.organisation_id and p.rolle = 'admin') then
    raise exception 'Die Firma braucht mindestens einen Admin. Bitte zuerst einer anderen Person die Rolle Admin geben.';
  end if;
  return null;
end $$;
revoke execute on function app.letzter_admin() from public, anon, authenticated;
create trigger letzter_admin after update or delete on public.profil
  for each row execute function app.letzter_admin();

-- ---------------------------------------------------------------------
-- 3. „Heute“ ist der Tag in Wien. Sonst unverändert gegenüber der jeweils letzten Fassung.
-- ---------------------------------------------------------------------
create or replace function public.akte_kopf(p_dienstverhaeltnis_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_dv   public.dienstverhaeltnis%rowtype;
  v_ma   public.mitarbeiter%rowtype;
  v_st   public.standort%rowtype;
  v_tag  date;
  v_k    boolean; v_p boolean; v_e boolean; v_l boolean; v_d boolean;
  v_kopf jsonb;
  v_stand public.vertragsstand%rowtype;
begin
  if not app.in_reichweite(p_dienstverhaeltnis_id) then raise exception 'Keine Berechtigung für diese Akte.'; end if;
  select * into v_dv from public.dienstverhaeltnis where id = p_dienstverhaeltnis_id;
  select * into v_ma from public.mitarbeiter where id = v_dv.mitarbeiter_id;
  select * into v_st from public.standort where id = v_dv.heimstandort_id;
  v_tag := greatest(app.heute_wien(), v_dv.eintritt);
  v_k := app.sieht('kontakt', v_st.id);
  v_p := app.sieht('personendaten', v_st.id);
  v_e := app.sieht('entgelt', v_st.id);
  v_l := app.sieht('lohnverrechnung', v_st.id);
  v_d := app.sieht('dokumente', v_st.id);

  v_kopf := jsonb_build_object(
    'dienstverhaeltnis_id', v_dv.id, 'mitarbeiter_id', v_ma.id, 'vorname', v_ma.vorname, 'nachname', v_ma.nachname,
    'funktion', (select f.name from public.funktion f where f.id = v_dv.funktion_id),
    'arbeitsort', coalesce(v_st.vertragsbezeichnung, v_st.name), 'standort_id', v_st.id, 'standort_art', v_st.art,
    'gesellschaft', (select g.name from public.gesellschaft g where g.id = v_dv.gesellschaft_id),
    'eintritt', v_dv.eintritt, 'austritt', v_dv.austritt,
    'angemeldet', app.angemeldet(v_dv.id), 'dringend_grund', v_dv.dringend_grund,
    'status', app.dv_status(v_dv.id), 'meldung_id', (app.aktuelle_meldung(v_dv.id)).id,
    'abmeldung_bis', case when app.dv_status(v_dv.id) = 'austritt_bestaetigt'
      then v_dv.austritt + (select o.abmeldefrist_tage from public.organisation o where o.id = v_dv.organisation_id) end,
    'rechte', jsonb_build_object('kontakt', v_k, 'personendaten', v_p, 'entgelt', v_e, 'lohnverrechnung', v_l,
      'dokumente', v_d, 'zentrale', app.ist_zentrale(), 'hochladen_onboarding', app.darf_hochladen('onboarding', v_dv.id),
      'austritt_melden', app.ist_buero() or app.darf_anlegen()));

  if v_k then
    v_kopf := v_kopf || jsonb_build_object('telefon', v_ma.telefon, 'email', v_ma.email);
  end if;
  if v_p then
    v_stand := app.stand_am(v_dv.id, v_tag);
    v_kopf := v_kopf || jsonb_build_object(
      'befristet_bis', v_dv.befristet_bis,
      'anrede', v_ma.anrede, 'geburtsdatum', v_ma.geburtsdatum, 'strasse', v_ma.strasse, 'plz', v_ma.plz, 'ort', v_ma.ort,
      'stand', jsonb_build_object('id', v_stand.id, 'gueltig_ab', v_stand.gueltig_ab, 'beschaeftigungsart', v_stand.beschaeftigungsart,
        'wochenstunden', v_stand.wochenstunden, 'arbeitstage_woche', v_stand.arbeitstage_woche),
      'kuenftig', coalesce((select jsonb_agg(jsonb_build_object('gueltig_ab', v.gueltig_ab, 'beschaeftigungsart', v.beschaeftigungsart,
          'wochenstunden', v.wochenstunden, 'arbeitstage_woche', v.arbeitstage_woche) order by v.gueltig_ab)
        from public.vertragsstand v where v.dienstverhaeltnis_id = v_dv.id and v.storniert_am is null and v.gueltig_ab > v_tag), '[]'),
      'nachweis_fehlt', coalesce((select jsonb_agg(t) from app.staende_ohne_nachweis(v_dv.id) t), '[]'));
  end if;
  if v_e then
    v_kopf := v_kopf || jsonb_build_object(
      'entgelt', (select jsonb_build_object('netto', e.netto, 'brutto', e.brutto, 'quelle', e.quelle, 'gueltig_ab', e.gueltig_ab)
        from public.entgelt e where e.dienstverhaeltnis_id = v_dv.id and e.storniert_am is null and e.gueltig_ab <= v_tag
        order by e.gueltig_ab desc limit 1),
      'zulagen', coalesce((select jsonb_agg(jsonb_build_object('art', z.art, 'netto', z.netto, 'gueltig_ab', z.gueltig_ab))
        from public.zulage z where z.dienstverhaeltnis_id = v_dv.id and (z.gueltig_bis is null or z.gueltig_bis >= app.heute_wien())), '[]'),
      'sonderzahlung', v_dv.sonderzahlung);
  end if;
  if v_l then
    v_kopf := v_kopf || jsonb_build_object('sv_nachreichen',
      coalesce((select s.sv_nummer_nachreichen from public.mitarbeiter_sensibel s where s.mitarbeiter_id = v_ma.id), false));
  end if;
  if v_d then
    v_kopf := v_kopf || jsonb_build_object('onboarding', (
      select jsonb_build_object(
        'gesamt', count(*),
        'erledigt', count(*) filter (where o.status not in ('fehlt', 'klaerung')),
        'fehlt', coalesce(jsonb_agg(o.bezeichnung order by o.reihenfolge) filter (where o.status = 'fehlt'), '[]'),
        'klaerung', coalesce(jsonb_agg(o.bezeichnung order by o.reihenfolge) filter (where o.status = 'klaerung'), '[]'))
      from public.onboarding_stand(v_dv.id) o));
  end if;
  return v_kopf;
end $$;

create or replace function public.sv_nummer_nachtragen(p_mitarbeiter_id uuid, p_sv_nummer text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_sens public.mitarbeiter_sensibel%rowtype;
  v_nr   text := replace(coalesce(p_sv_nummer, ''), ' ', '');
begin
  if not app.ist_buero() then raise exception 'Änderungen an Stammdaten trägt das Personalbüro ein.'; end if;
  select * into v_sens from public.mitarbeiter_sensibel
  where mitarbeiter_id = p_mitarbeiter_id and organisation_id = app.organisation_id();
  if v_sens.mitarbeiter_id is null then raise exception 'Diese Person wurde nicht gefunden.'; end if;
  if v_sens.sv_nummer is not null then
    raise exception 'Die Versicherungsnummer ist schon eingetragen. Bitte über „Änderung eintragen“ ändern.';
  end if;
  if v_nr !~ '^[0-9]{10}$' or not app.sv_nummer_gueltig(v_nr) then
    raise exception 'Die Versicherungsnummer ist ungültig (Prüfziffer stimmt nicht).';
  end if;

  insert into public.stammdaten_aenderung (organisation_id, mitarbeiter_id, feld, stufe, alt, neu, gueltig_ab, grund, ist_ergaenzung)
  values (v_sens.organisation_id, v_sens.mitarbeiter_id, 'sv_nummer', 'lohnverrechnung', null, v_nr, app.heute_wien(), 'Nachgereicht', true);
  perform set_config('app.stammdaten_freigabe', 'an', true);
  update public.mitarbeiter_sensibel set sv_nummer = v_nr, sv_nummer_nachreichen = false
  where mitarbeiter_id = v_sens.mitarbeiter_id;
  perform set_config('app.stammdaten_freigabe', 'aus', true);
end $$;

create or replace function public.mitarbeiter_verzeichnis()
returns table (
  dienstverhaeltnis_id uuid,
  mitarbeiter_id       uuid,
  vorname              text,
  nachname             text,
  funktion_id          uuid,
  standort_id          uuid,
  eintritt             date,
  austritt             date,
  erfasst_am           timestamptz,
  telefon              text,
  email                text,
  beschaeftigungsart   text,
  wochenstunden        numeric,
  befristet_bis        date,
  angemeldet           boolean
)
language sql stable security definer set search_path = '' as $$
  with ich as (
    select p.user_id, p.organisation_id, p.mitarbeiter_id,
           r.sieht_kontakt, r.sieht_personendaten, r.reichweite
    from public.profil p
    join public.rollen_recht r on r.organisation_id = p.organisation_id and r.rolle = p.rolle
    where p.user_id = (select auth.uid())
  )
  select d.id, m.id, m.vorname, m.nachname, d.funktion_id, d.heimstandort_id,
         d.eintritt, d.austritt, d.created_at,
         case when ich.sieht_kontakt then m.telefon end,
         case when ich.sieht_kontakt then m.email end,
         case when ich.sieht_personendaten then coalesce(s.beschaeftigungsart, d.beschaeftigungsart) end,
         case when ich.sieht_personendaten then coalesce(s.wochenstunden, d.wochenstunden) end,
         case when ich.sieht_personendaten then d.befristet_bis end,
         app.angemeldet(d.id)
  from ich
  join public.dienstverhaeltnis d on d.organisation_id = ich.organisation_id
  join public.mitarbeiter m on m.id = d.mitarbeiter_id
  left join lateral app.stand_am(d.id, greatest((select app.heute_wien()), d.eintritt)) s on true
  where case ich.reichweite
          when 'alle' then true
          when 'zugeordnet' then exists (select 1 from public.zustaendigkeit z
                                         where z.user_id = ich.user_id and z.standort_id = d.heimstandort_id)
          else m.id = ich.mitarbeiter_id
        end
$$;

create or replace function public.organigramm()
returns table (
  dienstverhaeltnis_id uuid,
  vorname              text,
  nachname             text,
  funktion_id          uuid,
  ebene                text,
  standort_id          uuid,
  betreut              uuid[],
  eintritt             date,
  austritt             date,
  telefon              text,
  email                text,
  akte                 boolean
)
language sql stable security definer set search_path = '' as $$
  with ich as (
    select p.user_id, p.organisation_id, p.mitarbeiter_id, r.reichweite, r.sieht_kontakt
    from public.profil p
    join public.rollen_recht r on r.organisation_id = p.organisation_id and r.rolle = p.rolle
    where p.user_id = (select auth.uid())
  ),
  -- Wo arbeite ich bzw. wofür bin ich zuständig?
  meine as (
    select z.standort_id from public.zustaendigkeit z, ich where z.user_id = ich.user_id and ich.reichweite = 'zugeordnet'
    union
    select d.heimstandort_id from public.dienstverhaeltnis d, ich
    where d.mitarbeiter_id = ich.mitarbeiter_id and d.organisation_id = ich.organisation_id
      and (d.austritt is null or d.austritt >= (select app.heute_wien()))
  ),
  ich_im_buero as (
    select exists (select 1 from meine m join public.standort s on s.id = m.standort_id where s.art = 'zentrale') as ja
  ),
  leitung as (
    select d.id, m.vorname, m.nachname, d.funktion_id, f.organigramm as ebene, d.heimstandort_id,
           case when f.organigramm = 'region' then app.betreute_standorte(d.id) end as betreut,
           d.eintritt, d.austritt, m.telefon, m.email
    from ich
    join public.dienstverhaeltnis d on d.organisation_id = ich.organisation_id
    join public.funktion f on f.id = d.funktion_id
    join public.mitarbeiter m on m.id = d.mitarbeiter_id
    where f.organigramm is not null
      and (d.austritt is null or d.austritt >= (select app.heute_wien()))
      and d.eintritt <= (select app.heute_wien()) + 60
      and app.dv_status(d.id) not in ('nicht_angetreten', 'nicht_angetreten_gemeldet', 'storno_ausstaendig', 'abgemeldet')
  )
  select l.id, l.vorname, l.nachname, l.funktion_id, l.ebene, l.heimstandort_id, l.betreut, l.eintritt, l.austritt,
         case when ich.sieht_kontakt then l.telefon end,
         case when ich.sieht_kontakt then l.email end,
         app.in_reichweite(l.id)
  from leitung l, ich, ich_im_buero
  where case ich.reichweite
    when 'alle' then true
    when 'zugeordnet' then l.ebene in ('geschaeftsfuehrung', 'abteilung')
      or (l.ebene = 'standort' and l.heimstandort_id in (select standort_id from meine))
      or (l.ebene = 'region' and l.betreut && (select array_agg(standort_id) from meine))
    else (l.ebene = 'standort' and l.heimstandort_id in (select standort_id from meine))
      or (l.ebene = 'region' and l.betreut && (select array_agg(standort_id) from meine))
      or (ich_im_buero.ja and l.ebene in ('geschaeftsfuehrung', 'abteilung'))
  end
$$;

create or replace function public.stammdaten_aendern(
  p_mitarbeiter_id uuid,
  p_werte          jsonb,
  p_gueltig_ab     date,
  p_grund          text
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_org     uuid := app.organisation_id();
  v_ma      public.mitarbeiter%rowtype;
  v_sens    public.mitarbeiter_sensibel%rowtype;
  v_dv      public.dienstverhaeltnis%rowtype;
  v_feld    text;
  v_roh     text;
  v_neu     text;
  v_alt     text;
  v_stufe   text;
  v_stufen  text[] := '{}';
  v_erstes  text;
  v_alter   int;
  v_namen   jsonb := '{"anrede":"Anrede","vorname":"Vorname","nachname":"Nachname","geburtsdatum":"Geburtsdatum",
    "strasse":"Straße","plz":"PLZ","ort":"Ort","telefon":"Telefonnummer","email":"E-Mail-Adresse",
    "sv_nummer":"Versicherungsnummer","iban":"IBAN","bic":"BIC","staatsangehoerigkeit":"Staatsangehörigkeit"}';
  v_aend    jsonb := '[]';
  v_dok     uuid;
  e         jsonb;
begin
  if not app.ist_buero() then raise exception 'Änderungen an Stammdaten trägt das Personalbüro ein.'; end if;
  select * into v_ma from public.mitarbeiter where id = p_mitarbeiter_id and organisation_id = v_org;
  if v_ma.id is null then raise exception 'Diese Person wurde nicht gefunden.'; end if;
  select * into v_sens from public.mitarbeiter_sensibel where mitarbeiter_id = v_ma.id;
  select * into v_dv from public.dienstverhaeltnis where mitarbeiter_id = v_ma.id order by eintritt desc limit 1;

  if coalesce(trim(p_grund), '') = '' then raise exception 'Bitte einen Grund angeben.'; end if;
  if p_gueltig_ab is null then raise exception 'Bitte angeben, ab wann die Änderung gilt.'; end if;
  if p_gueltig_ab < app.heute_wien() - 90 then raise exception 'Die Änderung liegt mehr als 3 Monate zurück.'; end if;
  if p_gueltig_ab > app.heute_wien() then
    raise exception 'Eine Änderung kann nicht in der Zukunft liegen. Bitte eintragen, sobald sie gilt.';
  end if;
  if p_werte is null or jsonb_typeof(p_werte) <> 'object' or p_werte = '{}' then
    raise exception 'Bitte mindestens ein Feld ändern.';
  end if;

  for v_feld, v_roh in select key, value from jsonb_each_text(p_werte) loop
    if not v_namen ? v_feld then raise exception 'Unbekanntes Feld: %', v_feld; end if;
    v_stufe := case when v_feld in ('sv_nummer', 'iban', 'bic', 'staatsangehoerigkeit') then 'lohnverrechnung' else 'personendaten' end;
    if not v_stufe = any (v_stufen) then v_stufen := v_stufen || v_stufe; end if;
    v_erstes := coalesce(v_erstes, v_feld);

    -- Schreibweise vereinheitlichen
    v_neu := case v_feld
      when 'email' then lower(trim(v_roh))
      when 'iban' then upper(replace(v_roh, ' ', ''))
      when 'bic' then nullif(upper(trim(v_roh)), '')
      when 'sv_nummer' then replace(v_roh, ' ', '')
      else trim(v_roh) end;

    -- Prüfen wie beim Dienstzettel
    if v_feld <> 'bic' and coalesce(v_neu, '') = '' then raise exception '% darf nicht leer sein.', v_namen ->> v_feld; end if;
    if v_feld = 'plz' and v_neu !~ '^[0-9]{4,5}$' then raise exception 'PLZ hat 4 oder 5 Ziffern.'; end if;
    if v_feld = 'telefon' and v_neu !~ '^\+?[0-9 /()-]{6,}$' then raise exception 'Telefonnummer ist ungültig.'; end if;
    if v_feld = 'email' and v_neu !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'E-Mail-Adresse ist ungültig.'; end if;
    if v_feld = 'iban' and not app.iban_gueltig(v_neu) then raise exception 'Die IBAN ist ungültig.'; end if;
    if v_feld = 'sv_nummer' then
      if v_sens.sv_nummer is null then
        raise exception 'Es ist noch keine Versicherungsnummer eingetragen. Bitte „Nummer eintragen“ verwenden.';
      end if;
      if v_neu !~ '^[0-9]{10}$' or not app.sv_nummer_gueltig(v_neu) then
        raise exception 'Die Versicherungsnummer ist ungültig (Prüfziffer stimmt nicht).';
      end if;
    end if;
    if v_feld = 'geburtsdatum' then
      begin
        v_alter := extract(year from age(v_dv.eintritt, v_neu::date));
      exception when others then
        raise exception 'Geburtsdatum ist ungültig.';
      end;
      if v_alter < 15 then raise exception 'Zum Dienstantritt wäre die Person erst % Jahre alt.', v_alter; end if;
      if v_alter > 80 then raise exception 'Geburtsdatum bitte prüfen (Alter %).', v_alter; end if;
    end if;

    v_alt := case v_feld
      when 'anrede' then v_ma.anrede when 'vorname' then v_ma.vorname when 'nachname' then v_ma.nachname
      when 'geburtsdatum' then v_ma.geburtsdatum::text when 'strasse' then v_ma.strasse when 'plz' then v_ma.plz
      when 'ort' then v_ma.ort when 'telefon' then v_ma.telefon when 'email' then v_ma.email
      when 'sv_nummer' then v_sens.sv_nummer when 'iban' then v_sens.iban when 'bic' then v_sens.bic
      when 'staatsangehoerigkeit' then v_sens.staatsangehoerigkeit end;
    if v_feld = 'geburtsdatum' then v_neu := v_neu::date::text; end if;

    if v_neu is distinct from v_alt then
      v_aend := v_aend || jsonb_build_object('feld', v_feld, 'stufe', v_stufe, 'alt', v_alt, 'neu', v_neu);
    end if;
  end loop;

  if array_length(v_stufen, 1) > 1 then
    raise exception 'Bitte Personendaten und Lohnverrechnungsdaten getrennt eintragen.';
  end if;
  if jsonb_array_length(v_aend) = 0 then raise exception '% ist unverändert.', v_namen ->> v_erstes; end if;

  insert into public.dokument (organisation_id, dienstverhaeltnis_id, typ, kategorie, bezeichnung)
  values (v_org, v_dv.id, 'sonstiges', 'nachweis_' || v_stufen[1], 'Nachweis Stammdatenänderung')
  returning id into v_dok;

  perform set_config('app.stammdaten_freigabe', 'an', true);
  for e in select * from jsonb_array_elements(v_aend) loop
    insert into public.stammdaten_aenderung (organisation_id, mitarbeiter_id, feld, stufe, alt, neu, gueltig_ab, grund, dokument_id)
    values (v_org, v_ma.id, e ->> 'feld', e ->> 'stufe', e ->> 'alt', e ->> 'neu', p_gueltig_ab, trim(p_grund), v_dok);
    case e ->> 'feld'
      when 'anrede' then update public.mitarbeiter set anrede = e ->> 'neu' where id = v_ma.id;
      when 'vorname' then update public.mitarbeiter set vorname = e ->> 'neu' where id = v_ma.id;
      when 'nachname' then update public.mitarbeiter set nachname = e ->> 'neu' where id = v_ma.id;
      when 'geburtsdatum' then update public.mitarbeiter set geburtsdatum = (e ->> 'neu')::date where id = v_ma.id;
      when 'strasse' then update public.mitarbeiter set strasse = e ->> 'neu' where id = v_ma.id;
      when 'plz' then update public.mitarbeiter set plz = e ->> 'neu' where id = v_ma.id;
      when 'ort' then update public.mitarbeiter set ort = e ->> 'neu' where id = v_ma.id;
      when 'telefon' then update public.mitarbeiter set telefon = e ->> 'neu' where id = v_ma.id;
      when 'email' then update public.mitarbeiter set email = e ->> 'neu' where id = v_ma.id;
      when 'sv_nummer' then update public.mitarbeiter_sensibel set sv_nummer = e ->> 'neu' where mitarbeiter_id = v_ma.id;
      when 'iban' then update public.mitarbeiter_sensibel set iban = e ->> 'neu' where mitarbeiter_id = v_ma.id;
      when 'bic' then update public.mitarbeiter_sensibel set bic = e ->> 'neu' where mitarbeiter_id = v_ma.id;
      when 'staatsangehoerigkeit' then update public.mitarbeiter_sensibel set staatsangehoerigkeit = e ->> 'neu' where mitarbeiter_id = v_ma.id;
    end case;
  end loop;
  perform set_config('app.stammdaten_freigabe', 'aus', true);
  return v_dok;
end $$;

create or replace function public.stunden_anpassen(
  p_dienstverhaeltnis_id uuid,
  p_gueltig_ab           date,
  p_beschaeftigungsart   text,
  p_wochenstunden        numeric,
  p_arbeitstage_woche    int,
  p_netto                numeric
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_org    public.organisation%rowtype;
  v_dv     public.dienstverhaeltnis%rowtype;
  v_letzt  date;
  v_brutto numeric;
  v_stand  uuid;
begin
  if not app.ist_buero() then raise exception 'Stundenanpassungen trägt das Personalbüro ein.'; end if;
  select * into v_org from public.organisation where id = app.organisation_id();
  select * into v_dv from public.dienstverhaeltnis where id = p_dienstverhaeltnis_id and organisation_id = v_org.id;
  if v_dv.id is null then raise exception 'Diese Person wurde nicht gefunden.'; end if;

  if p_gueltig_ab is null then raise exception 'Bitte angeben, ab wann die Anpassung gilt.'; end if;
  if p_gueltig_ab < v_dv.eintritt then
    raise exception 'Die Anpassung kann nicht vor dem Dienstantritt (%) gelten.', to_char(v_dv.eintritt, 'DD.MM.YYYY');
  end if;
  if p_gueltig_ab > app.heute_wien() + 365 then raise exception 'Die Anpassung liegt mehr als 1 Jahr in der Zukunft.'; end if;
  if v_dv.austritt is not null and p_gueltig_ab > v_dv.austritt then
    raise exception 'Die Anpassung liegt nach dem Austritt (%).', to_char(v_dv.austritt, 'DD.MM.YYYY');
  end if;
  if exists (select 1 from public.vertragsstand where dienstverhaeltnis_id = v_dv.id
             and gueltig_ab = p_gueltig_ab and storniert_am is null) then
    raise exception 'Für den % gibt es schon einen Stand.', to_char(p_gueltig_ab, 'DD.MM.YYYY');
  end if;
  select max(gueltig_ab) into v_letzt from public.vertragsstand
  where dienstverhaeltnis_id = v_dv.id and storniert_am is null;
  if v_letzt > p_gueltig_ab then
    raise exception 'Es gibt schon einen späteren Stand (ab %). Bitte zuerst diesen stornieren.', to_char(v_letzt, 'DD.MM.YYYY');
  end if;

  perform app.arbeitszeit_pruefen(v_org, p_beschaeftigungsart, p_wochenstunden, p_arbeitstage_woche, p_netto);

  v_brutto := app.brutto_fuer(v_org.id,
    (select s.tarifzone_id from public.standort s where s.id = v_dv.heimstandort_id), p_netto, p_gueltig_ab);

  insert into public.vertragsstand (organisation_id, dienstverhaeltnis_id, gueltig_ab,
                                    beschaeftigungsart, wochenstunden, arbeitstage_woche)
  values (v_org.id, v_dv.id, p_gueltig_ab, p_beschaeftigungsart, p_wochenstunden, p_arbeitstage_woche)
  returning id into v_stand;

  insert into public.entgelt (organisation_id, dienstverhaeltnis_id, vertragsstand_id, netto, brutto, quelle, gueltig_ab)
  values (v_org.id, v_dv.id, v_stand, p_netto, v_brutto,
          case when v_brutto is null then 'offen' else 'tabelle' end, p_gueltig_ab);

  insert into public.dokument (organisation_id, dienstverhaeltnis_id, typ, kategorie, bezeichnung, vertragsstand_id)
  values (v_org.id, v_dv.id, 'einzelvereinbarung', 'vereinbarung', 'Vereinbarung Stundenanpassung', v_stand);

  return v_stand;
end $$;

create or replace function app.demo_firma_anlegen(p_user uuid, p_firma text, p_tage int default 7)
returns table (organisation_id uuid, angemeldet uuid[])
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  vorlage constant uuid := 'de000000-0000-0000-0000-000000000001';
  org uuid := gen_random_uuid();
  vornamen text[] := array['Anna','Lukas','Sophie','David','Lena','Jonas','Marie','Elias','Laura','Felix','Sarah','Paul',
    'Julia','Simon','Hannah','Tobias','Lea','Fabian','Nina','Florian','Katharina','Matteo','Emilia','Noah','Valentina',
    'Leon','Clara','Jakob','Ivana','Mehmet'];
  nachnamen text[] := array['Berger','Gruber','Huber','Mayer','Wagner','Bauer','Pichler','Moser','Hofer','Leitner',
    'Steiner','Fuchs','Eder','Schmid','Winkler','Weber','Brunner','Lang','Novak','Horvat','Yılmaz','Kovačević',
    'Haas','Wolf','Koller','Auer','Lechner','Reiter','Egger','Strasser'];
  -- Eintritt in Tagen vor heute (negativ = kommt noch), Austritt in Tagen nach dem Eintritt (null = im Dienst)
  eintritte int[] := array[720, 650, 610, 540, 500, 460, 430, 400, 380, 350, 320, 300, 270, 250, 230, 200, 180, 160,
    140, 120, 100, 80, 60, 45, 30, 20, 10, -4, -9, -16];
  austritte int[] := array[null, 220, null, null, 90, null, null, 300, null, null, 45, null, null, 160, null, null, 30, null,
    null, null, 25, null, null, null, null, null, null, null, null, null];
  standorte uuid[]; buero uuid; f_service uuid; f_reinigung uuid; f_sl uuid; f_verw uuid;
  st uuid; fu uuid; v_art text; v_std numeric; v_tage int; netto numeric; ma uuid; dv uuid; ein date; aus date;
  liste uuid[] := '{}';
  i int;
begin
  if not exists (select 1 from public.organisation where id = vorlage) then
    raise exception 'Die Vorlage für Demo-Firmen fehlt (supabase/seed_demo.sql einspielen).';
  end if;
  if exists (select 1 from public.profil where user_id = p_user) then
    raise exception 'Dieser Zugang gehört schon zu einer Firma.';
  end if;

  drop table if exists pg_temp.demo_id;
  create temp table demo_id (tabelle text, alt uuid, neu uuid, primary key (tabelle, alt)) on commit drop;

  -- Firma mit den Einstellungen der Vorlage (Rechte, Begriffe, Austrittsarten legen Trigger an)
  insert into public.organisation
  select (jsonb_populate_record(null::public.organisation, to_jsonb(o) || jsonb_build_object(
    'id', org,
    'name', coalesce(nullif(left(trim(p_firma), 80), ''), 'Muster Gruppe'),
    'demo_bis', now() + make_interval(days => p_tage),
    'created_at', now()))).*
  from public.organisation o where o.id = vorlage;
  update public.rollen_recht r set bezeichnung = t.bezeichnung
    from public.rollen_recht t where t.organisation_id = vorlage and t.rolle = r.rolle and r.organisation_id = org;
  update public.begriff b set einzahl = t.einzahl, mehrzahl = t.mehrzahl
    from public.begriff t where t.organisation_id = vorlage and t.schluessel = b.schluessel and b.organisation_id = org;

  perform app.demo_kopieren('tarifzone', vorlage, org);
  perform app.demo_kopieren('marke', vorlage, org);
  perform app.demo_kopieren('lohnverrechner', vorlage, org);
  perform app.demo_kopieren('gesellschaft', vorlage, org,
    '{lohnverrechner_id=lohnverrechner,marke_id=marke,holding_id=gesellschaft}', 't.holding_id nulls first');
  perform app.demo_kopieren('standort', vorlage, org, '{gesellschaft_id=gesellschaft,tarifzone_id=tarifzone}');
  perform app.demo_kopieren('funktion', vorlage, org);
  perform app.demo_kopieren('brutto_tabelle', vorlage, org, '{tarifzone_id=tarifzone}');
  perform app.demo_kopieren('vorlage', vorlage, org, '{funktion_id=funktion}');
  perform app.demo_kopieren('onboarding_unterlage', vorlage, org);
  perform app.demo_kopieren('textbaustein', vorlage, org, '{gesellschaft_id=gesellschaft}');
  perform app.demo_kopieren('vertragsvorlage', vorlage, org,
    '{funktion_id=funktion,gesellschaft_id=gesellschaft,ersetzt_durch=vertragsvorlage}', 't.ersetzt_durch nulls first');
  perform app.demo_kopieren('vertragsabschnitt', vorlage, org, '{vorlage_id=vertragsvorlage}');

  -- Der Besucher ist Admin seiner Demo-Firma
  insert into public.profil (user_id, organisation_id, rolle) values (p_user, org, 'admin');

  -- Erfundene Belegschaft
  select array_agg(s.id order by s.name) into standorte from public.standort s where s.organisation_id = org and s.art = 'standort';
  select s.id into buero from public.standort s where s.organisation_id = org and s.art <> 'standort' limit 1;
  -- Funktionen über die festen IDs der Vorlage finden (nicht über den Namen: der darf sich ändern)
  select d.neu into f_service from pg_temp.demo_id d where d.tabelle = 'funktion' and d.alt = 'de000000-0000-0000-0000-0000000000f1';
  select d.neu into f_sl from pg_temp.demo_id d where d.tabelle = 'funktion' and d.alt = 'de000000-0000-0000-0000-0000000000f2';
  select d.neu into f_reinigung from pg_temp.demo_id d where d.tabelle = 'funktion' and d.alt = 'de000000-0000-0000-0000-0000000000f3';
  select d.neu into f_verw from pg_temp.demo_id d where d.tabelle = 'funktion' and d.alt = 'de000000-0000-0000-0000-0000000000f4';
  if coalesce(array_length(standorte, 1), 0) = 0 or f_service is null then
    raise exception 'Die Vorlage für Demo-Firmen ist unvollständig (Standorte oder Funktionen fehlen, supabase/seed_demo.sql einspielen).';
  end if;

  for i in 1 .. array_length(eintritte, 1) loop
    -- Je Filiale eine Leitung (die ersten), zwei Bürokräfte, sonst Service und Reinigung
    if i <= array_length(standorte, 1) and f_sl is not null then
      st := standorte[i]; fu := f_sl; v_art := 'vollzeit'; v_std := 40; v_tage := 5;
    elsif i in (5, 12) and buero is not null and f_verw is not null then
      st := buero; fu := f_verw; v_art := 'vollzeit'; v_std := 38.5; v_tage := 5;
    else
      st := standorte[1 + (i % array_length(standorte, 1))];
      fu := case when i % 4 = 0 and f_reinigung is not null then f_reinigung else f_service end;
      v_art := (array['teilzeit', 'geringfuegig', 'teilzeit', 'vollzeit'])[1 + (i % 4)];
      v_std := case v_art when 'vollzeit' then 40 when 'teilzeit' then (array[20, 25, 30])[1 + (i % 3)] else (array[6, 8, 10])[1 + (i % 3)] end;
      v_tage := case when v_std >= 25 then 5 when v_std >= 10 then 3 else 2 end;
    end if;
    ein := app.heute_wien() - eintritte[i];
    aus := case when austritte[i] is null then null else least(ein + austritte[i], app.heute_wien() - 1) end;
    netto := round(v_std * 4.33 * 11.5 / 50) * 50;

    insert into public.mitarbeiter (organisation_id, anrede, vorname, nachname, geburtsdatum, strasse, plz, ort, email, telefon)
    values (org, case when i % 2 = 1 then 'Frau' else 'Herr' end, vornamen[i], nachnamen[i],
      date '1975-01-01' + (i * 397 % 9000), 'Musterweg ' || i, '8010', 'Graz',
      lower(translate(vornamen[i] || '.' || nachnamen[i], 'ıčćäöüß', 'iccaous')) || '@demo.invalid',
      '+43 660 000 ' || lpad(i::text, 4, '0'))
    returning id into ma;
    insert into public.mitarbeiter_sensibel (mitarbeiter_id, organisation_id, sv_nummer, iban, staatsangehoerigkeit, sv_nummer_nachreichen)
    values (ma, org, case when i in (3, 26) then null else lpad(i::text, 4, '0') || to_char(date '1975-01-01' + (i * 397 % 9000), 'DDMMYY') end,
      'AT611904300234573201', 'Österreich', i in (3, 26));
    insert into public.dienstverhaeltnis (organisation_id, mitarbeiter_id, gesellschaft_id, heimstandort_id, funktion_id,
      beschaeftigungsart, wochenstunden, arbeitstage_woche, eintritt, austritt, sonderzahlung)
    select org, ma, s.gesellschaft_id, st, fu, v_art, v_std, v_tage, ein, aus, true from public.standort s where s.id = st
    returning id into dv;
    insert into public.entgelt (organisation_id, dienstverhaeltnis_id, netto, brutto, quelle, gueltig_ab)
    values (org, dv, netto, round(netto * 1.3, 2), 'tabelle', ein);
    -- Alle bis auf die neuesten vier sind schon bei der Sozialversicherung angemeldet
    if eintritte[i] > 15 then liste := liste || dv; end if;
  end loop;

  return query select org, liste;
end $$;

-- ---------------------------------------------------------------------
-- 4. Nur für angemeldete Personen (die Funktionen prüften das Recht schon selbst, jetzt zusätzlich hier)
-- ---------------------------------------------------------------------
revoke execute on function public.analyse_export_vermerken(int, int, uuid), public.analyse_recht_setzen(text, boolean),
  public.liste_export_vermerken(int, jsonb) from public, anon;
grant execute on function public.analyse_export_vermerken(int, int, uuid), public.analyse_recht_setzen(text, boolean),
  public.liste_export_vermerken(int, jsonb) to authenticated;

-- ---------------------------------------------------------------------
-- 5. Dienstvertrag wird nicht ersetzt (wie der Dienstzettel): Er entsteht nur in der Mappe und trägt Unterschriften.
-- ---------------------------------------------------------------------
create or replace function public.dokument_ablegen(
  p_pfad                    text,
  p_hash                    text,
  p_kategorie               text,
  p_bezeichnung             text,
  p_dienstverhaeltnis_id    uuid,
  p_dokument_id             uuid default null,
  p_onboarding_unterlage_id uuid default null,
  p_onboarding_ergebnis     text default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_org    uuid := app.organisation_id();
  v_teile  text[] := storage.foldername(p_pfad);
  v_obj    record;
  v_alt    public.dokument%rowtype;
  v_neu    uuid;
  v_typ    text;
  v_groesse bigint;
  v_ergebnis text := p_onboarding_ergebnis;
begin
  if v_org is null then raise exception 'Dein Zugang ist keiner Firma zugeordnet.'; end if;
  if not exists (select 1 from public.dienstverhaeltnis where id = p_dienstverhaeltnis_id and organisation_id = v_org) then
    raise exception 'Diese Person wurde nicht gefunden.';
  end if;
  if p_kategorie is null or p_kategorie not in ('anmeldung', 'onboarding', 'vereinbarung', 'abmeldung', 'storno',
       'nachweis_personendaten', 'nachweis_lohnverrechnung', 'sonstiges') then
    raise exception 'Bitte eine Kategorie wählen.';
  end if;
  if coalesce(array_length(v_teile, 1), 0) <> 3 or v_teile[1] <> v_org::text
     or v_teile[2] <> p_dienstverhaeltnis_id::text or v_teile[3] <> p_kategorie then
    raise exception 'Der Ablageort der Datei passt nicht zu dieser Person oder Kategorie.';
  end if;
  if not app.darf_hochladen(p_kategorie, p_dienstverhaeltnis_id) then
    raise exception 'Diese Unterlage darfst du hier nicht hochladen.';
  end if;

  -- Schon abgelegt (z. B. erneuter Versuch nach Netzfehler)? Dann denselben Eintrag liefern.
  select id into v_neu from public.dokument where datei_pfad = p_pfad;
  if v_neu is not null then return v_neu; end if;

  select o.metadata into v_obj from storage.objects o where o.bucket_id = 'personalakte' and o.name = p_pfad;
  if v_obj is null then raise exception 'Datei nicht gefunden. Bitte noch einmal hochladen.'; end if;
  v_typ := v_obj.metadata ->> 'mimetype';
  v_groesse := (v_obj.metadata ->> 'size')::bigint;
  if v_typ not in ('application/pdf', 'image/jpeg', 'image/png') then raise exception 'Nur PDF, JPG oder PNG.'; end if;
  if v_groesse > 10485760 then raise exception 'Die Datei ist größer als 10 MB.'; end if;
  if coalesce(p_hash, '') !~ '^[0-9a-f]{64}$' then raise exception 'Der Fingerabdruck der Datei fehlt.'; end if;

  if v_ergebnis is not null and v_ergebnis not in ('unterschrieben', 'abgelehnt') then
    raise exception 'Ergebnis: unterschrieben oder abgelehnt.';
  end if;
  if p_kategorie = 'onboarding' and v_ergebnis is null then v_ergebnis := 'unterschrieben'; end if;

  if p_dokument_id is not null then
    select * into v_alt from public.dokument
    where id = p_dokument_id and organisation_id = v_org and dienstverhaeltnis_id = p_dienstverhaeltnis_id;
    if v_alt.id is null then raise exception 'Das Dokument wurde nicht gefunden.'; end if;
    if v_alt.typ = 'dienstzettel' then
      raise exception 'Ein Dienstzettel wird nicht ersetzt. Bitte „Neu unterschreiben lassen“ oder einen Papier-Dienstzettel ablegen.';
    end if;
    if v_alt.typ = 'dienstvertrag' then
      raise exception 'Ein Dienstvertrag wird nicht ersetzt. Bitte „Neu unterschreiben lassen“.';
    end if;
    if v_alt.kategorie <> p_kategorie then
      raise exception 'Der Ablageort der Datei passt nicht zu dieser Person oder Kategorie.';
    end if;
    if v_alt.ersetzt_durch is not null then raise exception 'Dieses Dokument wurde schon ersetzt.'; end if;

    if v_alt.datei_pfad is null then
      -- Datei fehlt noch (z. B. Nachweis): am bestehenden Eintrag ergänzen
      update public.dokument set datei_pfad = p_pfad, datei_hash = p_hash, datei_typ = v_typ,
        datei_groesse = v_groesse, hochgeladen_am = now(), hochgeladen_von = auth.uid(),
        bezeichnung = coalesce(p_bezeichnung, bezeichnung),
        onboarding_ergebnis = case when kategorie = 'onboarding' then v_ergebnis end,
        status = case when v_ergebnis = 'abgelehnt' then 'abgelehnt' else 'abgeschlossen' end
      where id = v_alt.id;
      perform app.onboarding_nach_ablage(v_alt.id);
      return v_alt.id;
    end if;

    if not app.ist_buero() then raise exception 'Ersetzen kann nur das Personalbüro.'; end if;
    insert into public.dokument (organisation_id, dienstverhaeltnis_id, vorlage_id, typ, kategorie, bezeichnung,
      vertragsstand_id, onboarding_unterlage_id, onboarding_ergebnis, status,
      datei_pfad, datei_hash, datei_typ, datei_groesse, hochgeladen_am, hochgeladen_von)
    values (v_org, p_dienstverhaeltnis_id, v_alt.vorlage_id, v_alt.typ, v_alt.kategorie,
      coalesce(p_bezeichnung, v_alt.bezeichnung), v_alt.vertragsstand_id, v_alt.onboarding_unterlage_id,
      case when v_alt.kategorie = 'onboarding' then coalesce(p_onboarding_ergebnis, v_alt.onboarding_ergebnis) end,
      case when coalesce(p_onboarding_ergebnis, v_alt.onboarding_ergebnis) = 'abgelehnt' then 'abgelehnt' else 'abgeschlossen' end,
      p_pfad, p_hash, v_typ, v_groesse, now(), auth.uid())
    returning id into v_neu;
    update public.dokument set ersetzt_durch = v_neu, ersetzt_am = now() where id = v_alt.id;
    perform app.onboarding_nach_ablage(v_neu);
    return v_neu;
  end if;

  if coalesce(trim(p_bezeichnung), '') = '' then raise exception 'Bitte eine Bezeichnung angeben.'; end if;
  insert into public.dokument (organisation_id, dienstverhaeltnis_id, typ, kategorie, bezeichnung,
    onboarding_unterlage_id, onboarding_ergebnis, status,
    datei_pfad, datei_hash, datei_typ, datei_groesse, hochgeladen_am, hochgeladen_von)
  values (v_org, p_dienstverhaeltnis_id,
    case p_kategorie when 'onboarding' then 'onboarding' when 'anmeldung' then 'anmeldebestaetigung'
                     when 'vereinbarung' then 'einzelvereinbarung' else 'sonstiges' end,
    p_kategorie, trim(p_bezeichnung), p_onboarding_unterlage_id,
    case when p_kategorie = 'onboarding' then v_ergebnis end,
    case when v_ergebnis = 'abgelehnt' then 'abgelehnt' else 'abgeschlossen' end,
    p_pfad, p_hash, v_typ, v_groesse, now(), auth.uid())
  returning id into v_neu;
  perform app.onboarding_nach_ablage(v_neu);
  return v_neu;
end $$;

-- ---------------------------------------------------------------------
-- 6. „Ablehnung vermerken“: doppelt abgeschickt ergibt einen Eintrag
-- ---------------------------------------------------------------------
create or replace function public.onboarding_vermerken(p_dienstverhaeltnis_id uuid, p_unterlage_id uuid, p_vermerk text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_org uuid := app.organisation_id();
  v_u   public.onboarding_unterlage%rowtype;
  v_dok uuid;
  v_ergebnis text;
begin
  if not app.ist_buero() then raise exception 'Eine Ablehnung ohne Unterlage vermerkt das Personalbüro.'; end if;
  if coalesce(trim(p_vermerk), '') = '' then raise exception 'Bitte einen Vermerk angeben.'; end if;
  select * into v_u from public.onboarding_unterlage where id = p_unterlage_id and organisation_id = v_org;
  if v_u.id is null then raise exception 'Diese Unterlage wurde nicht gefunden.'; end if;
  if not exists (select 1 from public.dienstverhaeltnis where id = p_dienstverhaeltnis_id and organisation_id = v_org) then
    raise exception 'Diese Person wurde nicht gefunden.';
  end if;

  -- Gleichzeitiges oder doppeltes Absenden nacheinander abarbeiten: Ist die Unterlage schon abgelehnt und
  -- noch offen (Klärung nicht abgeschlossen), gibt es denselben Eintrag zurück statt eines zweiten.
  perform 1 from public.dienstverhaeltnis where id = p_dienstverhaeltnis_id for update;
  select x.id, x.onboarding_ergebnis into v_dok, v_ergebnis from public.dokument x
  where x.dienstverhaeltnis_id = p_dienstverhaeltnis_id and x.kategorie = 'onboarding' and x.onboarding_unterlage_id = v_u.id
    and x.ersetzt_durch is null and (x.datei_pfad is not null or x.onboarding_ergebnis = 'abgelehnt')
  order by coalesce(x.hochgeladen_am, x.created_at) desc
  limit 1;
  if v_ergebnis = 'abgelehnt' and (not v_u.pflicht
      or not exists (select 1 from public.onboarding_klaerung k where k.dienstverhaeltnis_id = p_dienstverhaeltnis_id
                     and k.onboarding_unterlage_id = v_u.id)
      or exists (select 1 from public.onboarding_klaerung k where k.dienstverhaeltnis_id = p_dienstverhaeltnis_id
                 and k.onboarding_unterlage_id = v_u.id and k.geschlossen_am is null)) then
    perform app.onboarding_nach_ablage(v_dok);
    return v_dok;
  end if;

  insert into public.dokument (organisation_id, dienstverhaeltnis_id, typ, kategorie, bezeichnung,
    onboarding_unterlage_id, onboarding_ergebnis, status)
  values (v_org, p_dienstverhaeltnis_id, 'onboarding', 'onboarding', v_u.bezeichnung || ' – abgelehnt: ' || trim(p_vermerk),
    v_u.id, 'abgelehnt', 'abgelehnt')
  returning id into v_dok;
  perform app.onboarding_nach_ablage(v_dok);
  return v_dok;
end $$;

-- ---------------------------------------------------------------------
-- 7. Probearbeit: Eine alte Zuständigkeit allein reicht nicht mehr (z. B. nach einem Rollenwechsel zu „Mitarbeiter“)
-- ---------------------------------------------------------------------
alter policy leitung_probearbeit on public.probearbeit
  using (organisation_id = (select app.organisation_id()) and (select app.ist_leitung())
         and standort_id in (select app.meine_standorte()))
  with check (organisation_id = (select app.organisation_id()) and (select app.ist_leitung())
         and standort_id in (select app.meine_standorte()));

-- ---------------------------------------------------------------------
-- 8. Indizes für die Firmen-Regel
-- ---------------------------------------------------------------------
create index if not exists vertragsabschnitt_organisation_id_idx on public.vertragsabschnitt (organisation_id);
create index if not exists unterlagen_uebergabe_organisation_id_idx on public.unterlagen_uebergabe (organisation_id);
