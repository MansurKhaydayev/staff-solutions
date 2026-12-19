-- =====================================================================
-- Staff-Solutions - Migration 037: Rollen und Begriffe neutral (Teil 2)
-- Am 29.11.2026 in die Live-Datenbank eingespielt; hier nachgetragen
-- (Inhalt aus supabase_migrations.schema_migrations).
--
-- Eine Transaktion: Gruppen-Hilfen, Datenumstellung auf die neuen Namen und
-- alle Funktionen mit Rollennamen oder 'studio'/'buero' auf die Gruppen.
--   studioleitung -> standortleitung, regionalleitung -> bereichsleitung,
--   'studio' -> 'standort', 'buero' -> 'zentrale'.
-- Nicht umgeschrieben (Nachweise und Namen als Daten): unterschrift.rolle,
-- audit_log, dokument.inhalt, funktion.name, vorlage.name, Textbausteine.
-- Meldungstexte mit „Studio“/„Büro“ bleiben (Anzeige der Begriffe kommt in der App).
-- Ausgangsfassung aller Funktionen: pg_get_functiondef der Live-Datenbank.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Gruppen-Hilfen
-- ---------------------------------------------------------------------
-- Gehört die Rolle der angemeldeten Person (in ihrer Firma) zur Gruppe? Ohne Profil oder
-- ohne rollen_recht-Zeile: false (kein Fehler, kein Rechtegewinn).
create or replace function app.in_gruppe(a_gruppe text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select r.gruppe = a_gruppe from public.profil p
    join public.rollen_recht r on r.organisation_id = p.organisation_id and r.rolle = p.rolle
    where p.user_id = (select auth.uid())), false)
$$;

create or replace function app.ist_zentrale() returns boolean
language sql stable security definer set search_path = '' as $$
  select app.in_gruppe('zentrale')
$$;

create or replace function app.ist_leitung() returns boolean
language sql stable security definer set search_path = '' as $$
  select app.in_gruppe('leitung')
$$;

-- Altes Kürzel: alle bisherigen Aufrufer laufen unverändert weiter
create or replace function app.ist_buero() returns boolean
language sql stable security definer set search_path = '' as $$
  select app.ist_zentrale()
$$;

revoke execute on function app.in_gruppe(text), app.ist_zentrale(), app.ist_leitung() from public, anon;
grant execute on function app.in_gruppe(text), app.ist_zentrale(), app.ist_leitung() to authenticated;

-- ---------------------------------------------------------------------
-- 2. Daten auf die neuen Werte umstellen (die Regeln aus 036 erlauben beide)
-- ---------------------------------------------------------------------
update public.profil
  set rolle = case rolle when 'studioleitung' then 'standortleitung' else 'bereichsleitung' end
  where rolle in ('studioleitung', 'regionalleitung');

update public.rollen_recht
  set rolle = case rolle when 'studioleitung' then 'standortleitung' else 'bereichsleitung' end
  where rolle in ('studioleitung', 'regionalleitung');

update public.funktion
  set anlegen_durch = array(
        select case x when 'studioleitung' then 'standortleitung' when 'regionalleitung' then 'bereichsleitung' else x end
        from unnest(anlegen_durch) with ordinality u(x, i) order by i),
      bereich = case bereich when 'studio' then 'standort' when 'buero' then 'zentrale' else bereich end
  where anlegen_durch && array['studioleitung', 'regionalleitung']::text[] or bereich in ('studio', 'buero');

update public.standort
  set art = case art when 'studio' then 'standort' else 'zentrale' end
  where art in ('studio', 'buero');

update public.onboarding_unterlage
  set gilt_fuer = case gilt_fuer when 'studio' then 'standort' else 'zentrale' end
  where gilt_fuer in ('studio', 'buero');

-- Standardwerte der Spalten
alter table public.funktion alter column bereich set default 'standort';
alter table public.funktion alter column anlegen_durch set default '{standortleitung,bereichsleitung}'::text[];
alter table public.standort alter column art set default 'standort';

-- ---------------------------------------------------------------------
-- 3. Begriffe: anon hat wie bei rollen_recht keine Rechte
-- ---------------------------------------------------------------------
revoke all on public.begriff from anon;

-- ---------------------------------------------------------------------
-- 4. Funktionen auf Gruppen und neue Werte
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION app.darf_hochladen(p_kategorie text, p_dv uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select app.sieht_dokument(p_kategorie, p_dv) and (
    app.ist_buero()
    or (p_kategorie = 'onboarding' and app.ist_leitung()))
$function$;

-- Neue Firmen: neutrale Namen und Anzeigenamen; bestehende Zeilen behalten ihre bezeichnung
CREATE OR REPLACE FUNCTION app.standard_rechte(org uuid)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
  insert into public.rollen_recht (organisation_id, rolle, bezeichnung, gruppe, sieht_kontakt, sieht_personendaten,
    sieht_entgelt, sieht_lohnverrechnung, sieht_dokumente, reichweite, darf_anlegen, darf_verwalten,
    darf_arbeitgeber_unterschreiben, darf_analyse_export, vergibt_analyse_export)
  values
    (org, 'admin',              'Admin',             'zentrale', true,  true,  true,  true,  true,  'alle',       true,  true,  true,  true,  true),
    (org, 'geschaeftsfuehrung', 'Geschäftsführung',  'zentrale', true,  true,  true,  true,  true,  'alle',       true,  false, true,  true,  true),
    (org, 'hr',                 'Personalbüro',      'zentrale', true,  true,  true,  true,  true,  'alle',       true,  false, false, false, false),
    (org, 'verwaltung',         'Verwaltung',        'sonstige', true,  false, false, false, false, 'alle',       false, false, false, false, false),
    (org, 'buchhaltung',        'Buchhaltung',       'sonstige', true,  true,  true,  true,  false, 'alle',       false, false, false, false, false),
    (org, 'bereichsleitung',    'Bereichsleitung',   'leitung',  true,  true,  true,  false, true,  'zugeordnet', true,  false, false, false, false),
    (org, 'standortleitung',    'Standortleitung',   'leitung',  true,  false, false, false, true,  'zugeordnet', true,  false, false, false, false),
    (org, 'mitarbeiter',        'Mitarbeiter',       'sonstige', false, false, false, false, false, 'eigene',     false, false, false, false, false)
  on conflict (organisation_id, rolle) do nothing
$function$;

CREATE OR REPLACE FUNCTION app.unterschrift_ort(p_dv uuid)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select case when s.art = 'zentrale' then coalesce(s.vertragsbezeichnung, s.name) else s.name end
  from public.dienstverhaeltnis d join public.standort s on s.id = d.heimstandort_id where d.id = p_dv
$function$;

CREATE OR REPLACE FUNCTION public.dienstzettel_erfassen(p_standort_id uuid, p_funktion_id uuid, p_vorname text, p_nachname text, p_eintritt date, p_beschaeftigungsart text, p_wochenstunden numeric, p_arbeitstage_woche integer, p_netto numeric, p_anrede text, p_geburtsdatum date, p_strasse text, p_plz text, p_ort text, p_telefon text, p_email text, p_staatsangehoerigkeit text, p_iban text, p_sv_nummer text DEFAULT NULL::text, p_sv_nummer_nachreichen boolean DEFAULT false, p_bic text DEFAULT NULL::text, p_sonderzahlung boolean DEFAULT false, p_leiterzulage_netto numeric DEFAULT NULL::numeric, p_dringend_grund text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_org      public.organisation%rowtype;
  v_rolle    text := app.rolle();
  v_standort public.standort%rowtype;
  v_funktion public.funktion%rowtype;
  v_brutto   numeric;
  v_sv       text := nullif(replace(coalesce(p_sv_nummer, ''), ' ', ''), '');
  v_iban     text := upper(replace(coalesce(p_iban, ''), ' ', ''));
  v_alter    int;
  v_ma       uuid;
  v_dv       uuid;
  v_frueh    date;
  v_dringend boolean := false;
begin
  select * into v_org from public.organisation where id = app.organisation_id();
  if v_org.id is null then
    raise exception 'Dein Zugang ist keiner Firma zugeordnet.';
  end if;

  select * into v_standort from public.standort
  where id = p_standort_id and organisation_id = v_org.id;
  if v_standort.id is null then raise exception 'Bitte ein Studio wählen.'; end if;

  select * into v_funktion from public.funktion
  where id = p_funktion_id and organisation_id = v_org.id;
  if v_funktion.id is null then raise exception 'Bitte eine Funktion wählen.'; end if;

  if app.ist_zentrale() then
    null;
  elsif app.ist_leitung() then
    if not exists (select 1 from public.zustaendigkeit z
                   where z.user_id = (select auth.uid()) and z.standort_id = p_standort_id) then
      raise exception 'Du bist für dieses Studio nicht zuständig.';
    end if;
    if not (v_rolle = any (v_funktion.anlegen_durch)) then
      raise exception 'Die Funktion % darfst du nicht anlegen. Das übernimmt %.', v_funktion.name,
        case when 'bereichsleitung' = any (v_funktion.anlegen_durch)
             then 'die Regionalleitung oder das Personalbüro' else 'das Personalbüro' end;
    end if;
  else
    raise exception 'Mit deinem Zugang kannst du keine Mitarbeiter anlegen.';
  end if;

  if v_funktion.bereich = 'zentrale' and v_standort.art <> 'zentrale' then
    raise exception 'Die Funktion % gehört ins Büro. Bitte das Büro als Arbeitsort wählen.', v_funktion.name;
  end if;
  if v_funktion.bereich = 'standort' and v_standort.art = 'zentrale' then
    raise exception 'Die Funktion % gehört in ein Studio, nicht ins Büro.', v_funktion.name;
  end if;

  if coalesce(trim(p_vorname), '') = '' or coalesce(trim(p_nachname), '') = '' then
    raise exception 'Vor- und Nachname fehlen.'; end if;
  if coalesce(trim(p_anrede), '') = '' then raise exception 'Anrede fehlt.'; end if;
  if p_geburtsdatum is null then raise exception 'Geburtsdatum fehlt.'; end if;
  if coalesce(trim(p_strasse), '') = '' or coalesce(trim(p_ort), '') = '' then
    raise exception 'Adresse ist unvollständig.'; end if;
  if coalesce(p_plz, '') !~ '^[0-9]{4,5}$' then raise exception 'PLZ hat 4 oder 5 Ziffern.'; end if;
  if coalesce(trim(p_telefon), '') !~ '^\+?[0-9 /()-]{6,}$' then raise exception 'Telefonnummer fehlt oder ist ungültig.'; end if;
  if coalesce(trim(p_email), '') !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'E-Mail-Adresse fehlt oder ist ungültig.'; end if;
  if coalesce(trim(p_staatsangehoerigkeit), '') = '' then raise exception 'Staatsangehörigkeit fehlt.'; end if;

  v_alter := extract(year from age(p_eintritt, p_geburtsdatum));
  if v_alter < 15 then raise exception 'Zum Dienstantritt ist die Person erst % Jahre alt.', v_alter; end if;
  if v_alter > 80 then raise exception 'Geburtsdatum bitte prüfen (Alter %).', v_alter; end if;

  if v_sv is null and not p_sv_nummer_nachreichen then
    raise exception 'Versicherungsnummer fehlt. Falls es noch keine gibt: "wird nachgereicht" ankreuzen.';
  end if;
  if v_sv is not null and not app.sv_nummer_gueltig(v_sv) then
    raise exception 'Die Versicherungsnummer ist ungültig (Prüfziffer stimmt nicht).';
  end if;
  if not app.iban_gueltig(v_iban) then raise exception 'Die IBAN ist ungültig.'; end if;

  if p_eintritt < app.heute_wien() then raise exception 'Der Dienstantritt kann nicht in der Vergangenheit liegen.'; end if;
  if p_eintritt > app.heute_wien() + 365 then raise exception 'Der Dienstantritt liegt mehr als 1 Jahr in der Zukunft.'; end if;
  v_frueh := app.fruehester_dienstantritt(v_org.id, app.jetzt_wien());
  if p_eintritt < v_frueh then
    if coalesce(trim(p_dringend_grund), '') = '' then raise exception '%', app.frist_meldung(v_frueh); end if;
    v_dringend := true;
  end if;

  perform app.arbeitszeit_pruefen(v_org, p_beschaeftigungsart, p_wochenstunden, p_arbeitstage_woche, p_netto);
  if p_leiterzulage_netto is not null then
    if not v_funktion.leiterzulage_moeglich then
      raise exception 'Für die Funktion % gibt es keine Leiterzulage.', v_funktion.name; end if;
    if p_leiterzulage_netto <= 0 then
      raise exception 'Leiterzulage muss größer als 0 sein oder leer bleiben.'; end if;
  end if;

  v_brutto := app.brutto_fuer(v_org.id, v_standort.tarifzone_id, p_netto, p_eintritt);

  insert into public.mitarbeiter (organisation_id, anrede, vorname, nachname, geburtsdatum,
                                  strasse, plz, ort, telefon, email)
  values (v_org.id, trim(p_anrede), trim(p_vorname), trim(p_nachname), p_geburtsdatum,
          trim(p_strasse), p_plz, trim(p_ort), trim(p_telefon), lower(trim(p_email)))
  returning id into v_ma;

  insert into public.mitarbeiter_sensibel (mitarbeiter_id, organisation_id, sv_nummer, sv_nummer_nachreichen,
                                           iban, bic, staatsangehoerigkeit)
  values (v_ma, v_org.id, v_sv, v_sv is null, v_iban, nullif(upper(trim(coalesce(p_bic, ''))), ''),
          trim(p_staatsangehoerigkeit));

  insert into public.dienstverhaeltnis (organisation_id, mitarbeiter_id, gesellschaft_id,
         heimstandort_id, funktion_id, beschaeftigungsart, wochenstunden,
         arbeitstage_woche, sonderzahlung, eintritt, dringend_grund, dringend_von, dringend_am)
  values (v_org.id, v_ma, v_standort.gesellschaft_id, p_standort_id, p_funktion_id, p_beschaeftigungsart,
          p_wochenstunden, p_arbeitstage_woche, p_sonderzahlung, p_eintritt,
          case when v_dringend then trim(p_dringend_grund) end,
          case when v_dringend then auth.uid() end,
          case when v_dringend then now() end)
  returning id into v_dv;

  insert into public.entgelt (organisation_id, dienstverhaeltnis_id, netto, brutto, quelle, gueltig_ab)
  values (v_org.id, v_dv, p_netto, v_brutto,
          case when v_brutto is null then 'offen' else 'tabelle' end, p_eintritt);

  if p_leiterzulage_netto is not null then
    insert into public.zulage (organisation_id, dienstverhaeltnis_id, art, netto, gueltig_ab)
    values (v_org.id, v_dv, 'Leiterzulage', p_leiterzulage_netto, p_eintritt);
  end if;

  return v_dv;
end $function$;

CREATE OR REPLACE FUNCTION public.mappe_inhalt(p_dienstverhaeltnis_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_dv     public.dienstverhaeltnis%rowtype;
  v_dz     public.dokument%rowtype;
  v_inhalt jsonb;
  v_schritte jsonb := '[]';
  v_frueh  date;
  o        record;
begin
  select * into v_dv from public.dienstverhaeltnis where id = p_dienstverhaeltnis_id and organisation_id = app.organisation_id();
  if v_dv.id is null or not app.in_reichweite(v_dv.id)
     or not (app.ist_buero() or (app.ist_leitung() and app.sieht('dokumente', v_dv.heimstandort_id))) then
    raise exception 'Keine Berechtigung für diese Mappe.';
  end if;
  if not app.dv_aktiv(v_dv.id) then
    raise exception 'Diese Person ist nicht mehr beschäftigt. Die Mappe ist geschlossen.';
  end if;

  v_dz := app.aktueller_dienstzettel(v_dv.id);
  if v_dz.id is not null then
    v_schritte := v_schritte || jsonb_build_object('art', 'dienstzettel', 'status', v_dz.status, 'dokument_id', v_dz.id,
      'papier', v_dz.papier, 'fassung', v_dz.inhalt_hash);
  else
    v_inhalt := app.dienstzettel_inhalt(v_dv.id);
    v_schritte := v_schritte || jsonb_build_object('art', 'dienstzettel', 'status', 'offen',
      'fassung', app.fassung(v_inhalt), 'inhalt', v_inhalt);
  end if;

  for o in select * from public.onboarding_stand(v_dv.id) loop
    if o.status = 'fehlt' then
      v_inhalt := app.onboarding_inhalt(v_dv.id, o.unterlage_id);
      v_schritte := v_schritte || jsonb_build_object('art', 'onboarding', 'unterlage_id', o.unterlage_id, 'status', 'offen',
        'pflicht', o.pflicht, 'fassung', app.fassung(v_inhalt), 'inhalt', v_inhalt);
    else
      v_schritte := v_schritte || jsonb_build_object('art', 'onboarding', 'unterlage_id', o.unterlage_id,
        'status', case when o.status = 'erledigt' then 'abgeschlossen' else 'abgelehnt' end,
        'dokument_id', o.dokument_id, 'titel', o.bezeichnung,
        'fassung', (select x.inhalt_hash from public.dokument x where x.id = o.dokument_id));
    end if;
  end loop;

  v_frueh := app.fruehester_dienstantritt(v_dv.organisation_id, app.jetzt_wien());
  return jsonb_build_object(
    'dienstverhaeltnis_id', v_dv.id,
    'organisation_id', v_dv.organisation_id,
    'ort', app.unterschrift_ort(v_dv.id),
    'name', (select m.vorname || ' ' || m.nachname from public.mitarbeiter m where m.id = v_dv.mitarbeiter_id),
    'eintritt', v_dv.eintritt,
    'frist', jsonb_build_object('fruehester', v_frueh,
      'verletzt', v_dv.eintritt < v_frueh and v_dv.dringend_grund is null
        and not exists (select 1 from public.dokument x where x.dienstverhaeltnis_id = v_dv.id and x.typ = 'dienstzettel'),
      'dringend_grund', v_dv.dringend_grund),
    'schritte', v_schritte);
end $function$;

-- Aktenkopf: neutraler Schlüssel 'zentrale' zusätzlich; 'buero' bleibt, bis die App umgestellt ist
-- (wurde mit Migration 039 entfernt; dort steht die aktuelle Fassung von akte_kopf)
-- Die Fassung von akte_kopf aus dieser Migration ist in 039 vollständig ersetzt und deshalb hier nicht wiederholt.
