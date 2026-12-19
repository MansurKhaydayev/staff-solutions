-- =====================================================================
-- Staff-Solutions - Migration 041: Mitarbeiterliste exportieren
-- Recht „Liste exportieren“ je Rolle (Vorgabe: Gruppe zentrale) und Protokoll jedes Exports.
-- Die Datei entsteht im Browser aus der angezeigten Liste; ohne Vermerk gibt es keine Datei.
-- =====================================================================

alter table public.rollen_recht add column darf_liste_export boolean not null default false;

-- Bestehende Firmen: das Büro darf exportieren (mit where, sonst fragt Supabase nach)
update public.rollen_recht set darf_liste_export = true where gruppe = 'zentrale';

-- Neue Firmen: gleiche Voreinstellung (Fassung aus Migration 037 plus die neue Spalte)
create or replace function app.standard_rechte(org uuid) returns void
language sql security definer set search_path = '' as $$
  insert into public.rollen_recht (organisation_id, rolle, bezeichnung, gruppe, sieht_kontakt, sieht_personendaten,
    sieht_entgelt, sieht_lohnverrechnung, sieht_dokumente, reichweite, darf_anlegen, darf_verwalten,
    darf_arbeitgeber_unterschreiben, darf_analyse_export, vergibt_analyse_export, darf_liste_export)
  values
    (org, 'admin',              'Admin',             'zentrale', true,  true,  true,  true,  true,  'alle',       true,  true,  true,  true,  true,  true),
    (org, 'geschaeftsfuehrung', 'Geschäftsführung',  'zentrale', true,  true,  true,  true,  true,  'alle',       true,  false, true,  true,  true,  true),
    (org, 'hr',                 'Personalbüro',      'zentrale', true,  true,  true,  true,  true,  'alle',       true,  false, false, false, false, true),
    (org, 'verwaltung',         'Verwaltung',        'sonstige', true,  false, false, false, false, 'alle',       false, false, false, false, false, false),
    (org, 'buchhaltung',        'Buchhaltung',       'sonstige', true,  true,  true,  true,  false, 'alle',       false, false, false, false, false, false),
    (org, 'bereichsleitung',    'Bereichsleitung',   'leitung',  true,  true,  true,  false, true,  'zugeordnet', true,  false, false, false, false, false),
    (org, 'standortleitung',    'Standortleitung',   'leitung',  true,  false, false, false, true,  'zugeordnet', true,  false, false, false, false, false),
    (org, 'mitarbeiter',        'Mitarbeiter',       'sonstige', false, false, false, false, false, 'eigene',     false, false, false, false, false, false)
  on conflict (organisation_id, rolle) do nothing
$$;

create or replace function app.darf_liste_export() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select r.darf_liste_export from public.profil p
    join public.rollen_recht r on r.organisation_id = p.organisation_id and r.rolle = p.rolle
    where p.user_id = (select auth.uid())), false)
$$;

-- Jeder Export wird vor dem Erzeugen der Datei vermerkt. Ohne Recht: Fehler, keine Datei.
create or replace function public.liste_export_vermerken(p_anzahl int, p_filter jsonb default null)
returns bigint
language plpgsql security definer set search_path = '' as $$
declare v_id bigint;
begin
  if not app.darf_liste_export() then
    raise exception 'Mit deinem Zugang kannst du die Liste nicht exportieren.';
  end if;
  if p_anzahl is null or p_anzahl < 0 then raise exception 'Ungültige Anzahl.'; end if;
  insert into public.audit_log (organisation_id, user_id, tabelle, datensatz_id, aktion, neu)
  values (app.organisation_id(), (select auth.uid()), 'mitarbeiterliste', null, 'export',
          jsonb_build_object('anzahl', p_anzahl, 'filter', coalesce(p_filter, '{}'::jsonb)))
  returning id into v_id;
  return v_id;
end $$;

-- Ohne „revoke“ (Supabase fragt sonst nach); die Funktionen prüfen das Recht selbst.
grant execute on function app.darf_liste_export(), public.liste_export_vermerken(int, jsonb) to authenticated;
