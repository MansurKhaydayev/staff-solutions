-- =====================================================================
-- Staff-Solutions - Migration 036: Rollen und Begriffe neutral (Teil 1)
-- Am 29.11.2026 in die Live-Datenbank eingespielt; hier nachgetragen
-- (Inhalt aus supabase_migrations.schema_migrations).
-- =====================================================================
alter table public.rollen_recht add column gruppe text;

update public.rollen_recht set gruppe = case
  when rolle in ('admin', 'geschaeftsfuehrung', 'hr') then 'zentrale'
  when rolle in ('studioleitung', 'regionalleitung', 'standortleitung', 'bereichsleitung') then 'leitung'
  else 'sonstige' end
  where gruppe is null;

alter table public.rollen_recht alter column gruppe set not null;
alter table public.rollen_recht add constraint rollen_recht_gruppe_check
  check (gruppe in ('zentrale', 'leitung', 'sonstige'));

alter table public.profil drop constraint profil_rolle_check;
alter table public.profil add constraint profil_rolle_check check (rolle in (
  'admin', 'geschaeftsfuehrung', 'hr', 'verwaltung', 'buchhaltung',
  'regionalleitung', 'studioleitung', 'bereichsleitung', 'standortleitung', 'mitarbeiter'
));

alter table public.rollen_recht drop constraint rollen_recht_rolle_check;
alter table public.rollen_recht add constraint rollen_recht_rolle_check check (rolle in (
  'admin', 'geschaeftsfuehrung', 'hr', 'verwaltung', 'buchhaltung',
  'regionalleitung', 'studioleitung', 'bereichsleitung', 'standortleitung', 'mitarbeiter'
));

alter table public.unterschrift drop constraint unterschrift_rolle_check;
alter table public.unterschrift add constraint unterschrift_rolle_check check (rolle in (
  'mitarbeiter', 'bewerber', 'arbeitgeber',
  'studioleitung', 'regionalleitung', 'standortleitung', 'bereichsleitung'
));

alter table public.funktion drop constraint funktion_anlegen_durch_check;
alter table public.funktion add constraint funktion_anlegen_durch_check
  check (anlegen_durch <@ array['studioleitung', 'regionalleitung', 'standortleitung', 'bereichsleitung']::text[]);

alter table public.funktion drop constraint funktion_bereich_check;
alter table public.funktion add constraint funktion_bereich_check
  check (bereich in ('studio', 'buero', 'standort', 'zentrale'));

alter table public.funktion drop constraint funktion_buero_nur_buero;
alter table public.funktion add constraint funktion_buero_nur_buero
  check (bereich in ('studio', 'standort') or anlegen_durch = '{}'::text[]);

alter table public.standort drop constraint standort_art_check;
alter table public.standort add constraint standort_art_check check (art in ('studio', 'buero', 'standort', 'zentrale'));

alter table public.onboarding_unterlage drop constraint onboarding_unterlage_gilt_fuer_check;
alter table public.onboarding_unterlage add constraint onboarding_unterlage_gilt_fuer_check
  check (gilt_fuer in ('studio', 'buero', 'beide', 'standort', 'zentrale'));

create or replace function app.standard_rechte(org uuid) returns void
language sql security definer set search_path = '' as $$
  insert into public.rollen_recht (organisation_id, rolle, bezeichnung, gruppe, sieht_kontakt, sieht_personendaten,
    sieht_entgelt, sieht_lohnverrechnung, sieht_dokumente, reichweite, darf_anlegen, darf_verwalten,
    darf_arbeitgeber_unterschreiben, darf_analyse_export, vergibt_analyse_export)
  values
    (org, 'admin',              'Admin',             'zentrale', true,  true,  true,  true,  true,  'alle',       true,  true,  true,  true,  true),
    (org, 'geschaeftsfuehrung', 'Geschäftsführung',  'zentrale', true,  true,  true,  true,  true,  'alle',       true,  false, true,  true,  true),
    (org, 'hr',                 'Personalbüro',      'zentrale', true,  true,  true,  true,  true,  'alle',       true,  false, false, false, false),
    (org, 'verwaltung',         'Verwaltung',        'sonstige', true,  false, false, false, false, 'alle',       false, false, false, false, false),
    (org, 'buchhaltung',        'Buchhaltung',       'sonstige', true,  true,  true,  true,  false, 'alle',       false, false, false, false, false),
    (org, 'regionalleitung',    'Regionalleitung',   'leitung',  true,  true,  true,  false, true,  'zugeordnet', true,  false, false, false, false),
    (org, 'studioleitung',      'Studioleitung',     'leitung',  true,  false, false, false, true,  'zugeordnet', true,  false, false, false, false),
    (org, 'mitarbeiter',        'Mitarbeiter',       'sonstige', false, false, false, false, false, 'eigene',     false, false, false, false, false)
  on conflict (organisation_id, rolle) do nothing
$$;

create table public.begriff (
  organisation_id uuid not null references public.organisation(id) on delete cascade,
  schluessel      text not null,
  einzahl         text not null,
  mehrzahl        text not null,
  primary key (organisation_id, schluessel)
);

alter table public.begriff enable row level security;

create policy alle_lesen on public.begriff for select to authenticated
  using (organisation_id = (select app.organisation_id()));
create policy verwalten on public.begriff for update to authenticated
  using (organisation_id = (select app.organisation_id()) and (select app.darf_verwalten()))
  with check (organisation_id = (select app.organisation_id()));

create or replace function app.standard_begriffe(org uuid) returns void
language sql security definer set search_path = '' as $$
  insert into public.begriff (organisation_id, schluessel, einzahl, mehrzahl)
  values
    (org, 'standort', 'Studio', 'Studios'),
    (org, 'zentrale', 'Büro',   'Büro')
  on conflict (organisation_id, schluessel) do nothing
$$;

revoke execute on function app.standard_begriffe(uuid) from public, anon, authenticated;

create or replace function app.neue_organisation() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform app.standard_rechte(new.id);
  perform app.standard_begriffe(new.id);
  return new;
end $$;

select app.standard_begriffe(id) from public.organisation;
