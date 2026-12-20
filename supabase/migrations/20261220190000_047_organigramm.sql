-- =====================================================================
-- Staff-Solutions - Migration 047: Organigramm nach Rollen
--
-- 1. Jede Funktion bekommt eine Ebene im Organigramm (oder keine):
--    geschaeftsfuehrung, abteilung (Leitung im Büro), region, standort.
--    Vorbelegung aus dem Namen; das Büro stellt es in den Einstellungen ein.
-- 2. public.organigramm(): liefert nur Leitungen, und nur die, die die Rolle sehen darf.
--    - Reichweite „alle“ (Büro): alle Leitungen der Firma.
--    - Reichweite „zugeordnet“ (Studio-/Regionalleitung): Geschäftsführung und Abteilungen,
--      die Leitungen der eigenen Studios und deren Regionalleitung.
--    - Reichweite „eigene“ (Mitarbeiter): nur die eigene Studioleitung und Regionalleitung
--      (im Büro: die Abteilungsleitung und die Geschäftsführung).
--    Telefon und E-Mail nur mit der Datenstufe Kontakt. Keine weiteren Personendaten.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Ebene je Funktion
-- ---------------------------------------------------------------------
alter table public.funktion add column organigramm text
  check (organigramm in ('geschaeftsfuehrung', 'abteilung', 'region', 'standort'));
comment on column public.funktion.organigramm is
  'Ebene im Organigramm: geschaeftsfuehrung, abteilung (Leitung im Büro), region, standort; null = erscheint nicht';

-- Vorbelegung (wie bisher die App: Rollen-Bezeichnung, Leiterzulage oder „leit“ im Namen)
update public.funktion f set organigramm = case
    when lower(f.name) like '%geschäftsführ%' or lower(f.name) like '%geschaeftsfuehr%' then 'geschaeftsfuehrung'
    when lower(f.name) = (select lower(r.bezeichnung) from public.rollen_recht r
                          where r.organisation_id = f.organisation_id and r.rolle = 'bereichsleitung')
      or (lower(f.name) ~ '(region|bereich|gebiet)' and lower(f.name) like '%leit%') then 'region'
    when f.bereich = 'zentrale' and lower(f.name) like '%leit%' then 'abteilung'
    when f.bereich <> 'zentrale' and (f.leiterzulage_moeglich or lower(f.name) like '%leit%'
      or lower(f.name) = (select lower(r.bezeichnung) from public.rollen_recht r
                          where r.organisation_id = f.organisation_id and r.rolle = 'standortleitung')) then 'standort'
  end;

-- ---------------------------------------------------------------------
-- 2. Welche Standorte betreut eine Regionalleitung?
--    Hat sie einen Zugang mit Zuständigkeiten, gelten diese; sonst alle Standorte der GmbH ihres Arbeitsorts.
-- ---------------------------------------------------------------------
create or replace function app.betreute_standorte(p_dv uuid) returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select array_agg(distinct z.standort_id order by z.standort_id)
     from public.dienstverhaeltnis d
     join public.profil p on p.mitarbeiter_id = d.mitarbeiter_id and p.organisation_id = d.organisation_id
     join public.zustaendigkeit z on z.user_id = p.user_id
     where d.id = p_dv),
    (select array_agg(s2.id order by s2.id)
     from public.dienstverhaeltnis d
     join public.standort s on s.id = d.heimstandort_id
     join public.standort s2 on s2.gesellschaft_id = s.gesellschaft_id and s2.organisation_id = d.organisation_id
                            and s2.art <> 'zentrale'
     where d.id = p_dv),
    '{}')
$$;

-- ---------------------------------------------------------------------
-- 3. Organigramm
-- ---------------------------------------------------------------------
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
      and (d.austritt is null or d.austritt >= current_date)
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
      and (d.austritt is null or d.austritt >= current_date)
      and d.eintritt <= current_date + 60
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

revoke execute on function app.betreute_standorte(uuid) from public, anon;
-- nur innerhalb von organigramm() (läuft als Eigentümer), nicht direkt aufrufbar
revoke execute on function public.organigramm() from public, anon;
grant execute on function public.organigramm() to authenticated;
