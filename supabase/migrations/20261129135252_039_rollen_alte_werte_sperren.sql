-- =====================================================================
-- Staff-Solutions - Migration 039: alte Rollennamen und Begriffe sperren
-- Am 29.11.2026 in die Live-Datenbank eingespielt; hier nachgetragen
-- (Inhalt aus supabase_migrations.schema_migrations).
-- =====================================================================
do $$
begin
  if exists (select 1 from public.profil where rolle in ('studioleitung', 'regionalleitung')) then
    raise exception 'Migration 039 abgebrochen: profil.rolle enthält noch alte Rollennamen.';
  end if;
  if exists (select 1 from public.rollen_recht where rolle in ('studioleitung', 'regionalleitung')) then
    raise exception 'Migration 039 abgebrochen: rollen_recht.rolle enthält noch alte Rollennamen.';
  end if;
  if exists (select 1 from public.funktion where anlegen_durch && array['studioleitung', 'regionalleitung']::text[]) then
    raise exception 'Migration 039 abgebrochen: funktion.anlegen_durch enthält noch alte Rollennamen.';
  end if;
  if exists (select 1 from public.funktion where bereich in ('studio', 'buero')) then
    raise exception 'Migration 039 abgebrochen: funktion.bereich enthält noch alte Werte (studio, buero).';
  end if;
  if exists (select 1 from public.standort where art in ('studio', 'buero')) then
    raise exception 'Migration 039 abgebrochen: standort.art enthält noch alte Werte (studio, buero).';
  end if;
  if exists (select 1 from public.onboarding_unterlage where gilt_fuer in ('studio', 'buero')) then
    raise exception 'Migration 039 abgebrochen: onboarding_unterlage.gilt_fuer enthält noch alte Werte (studio, buero).';
  end if;
end $$;

alter table public.profil drop constraint profil_rolle_check;
alter table public.profil add constraint profil_rolle_check check (rolle in (
  'admin', 'geschaeftsfuehrung', 'hr', 'verwaltung', 'buchhaltung',
  'bereichsleitung', 'standortleitung', 'mitarbeiter'
));

alter table public.rollen_recht drop constraint rollen_recht_rolle_check;
alter table public.rollen_recht add constraint rollen_recht_rolle_check check (rolle in (
  'admin', 'geschaeftsfuehrung', 'hr', 'verwaltung', 'buchhaltung',
  'bereichsleitung', 'standortleitung', 'mitarbeiter'
));

alter table public.unterschrift drop constraint unterschrift_rolle_check;
alter table public.unterschrift add constraint unterschrift_rolle_check check (rolle in (
  'mitarbeiter', 'bewerber', 'arbeitgeber', 'standortleitung', 'bereichsleitung'
)) not valid;

alter table public.funktion drop constraint funktion_anlegen_durch_check;
alter table public.funktion add constraint funktion_anlegen_durch_check
  check (anlegen_durch <@ array['standortleitung', 'bereichsleitung']::text[]);

alter table public.funktion drop constraint funktion_bereich_check;
alter table public.funktion add constraint funktion_bereich_check check (bereich in ('standort', 'zentrale'));

alter table public.funktion drop constraint funktion_buero_nur_buero;
alter table public.funktion add constraint funktion_buero_nur_buero
  check (bereich = 'standort' or anlegen_durch = '{}'::text[]);

alter table public.standort drop constraint standort_art_check;
alter table public.standort add constraint standort_art_check check (art in ('standort', 'zentrale'));

alter table public.onboarding_unterlage drop constraint onboarding_unterlage_gilt_fuer_check;
alter table public.onboarding_unterlage add constraint onboarding_unterlage_gilt_fuer_check
  check (gilt_fuer in ('standort', 'zentrale', 'beide'));

-- Aktenkopf: nur noch der neutrale Schlüssel rechte.zentrale (rechte.buero entfällt)
CREATE OR REPLACE FUNCTION public.akte_kopf(p_dienstverhaeltnis_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  v_tag := greatest(current_date, v_dv.eintritt);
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
        from public.zulage z where z.dienstverhaeltnis_id = v_dv.id and (z.gueltig_bis is null or z.gueltig_bis >= current_date)), '[]'),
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
end $function$;
