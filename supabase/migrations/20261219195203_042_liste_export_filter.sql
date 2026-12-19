-- =====================================================================
-- Staff-Solutions - Migration 042: Export-Vermerk nur mit bekannten Filter-Angaben
-- =====================================================================
-- Vermerk des Exports: nur bekannte Filter-Angaben übernehmen, Länge begrenzen (Fund der Prüfung vom 19.12.2026).
-- Hinweis: Das Recht „Liste exportieren“ steuert den Knopf und sorgt für den Vermerk. Die Zeilen selbst
-- liegen schon im Browser (sie stehen ja in der Liste); es ist also ein Protokoll, keine Sperre.
create or replace function public.liste_export_vermerken(p_anzahl int, p_filter jsonb default null)
returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  v_id bigint;
  v_filter jsonb := '{}'::jsonb;
  k text;
begin
  if not app.darf_liste_export() then
    raise exception 'Mit deinem Zugang kannst du die Liste nicht exportieren.';
  end if;
  if p_anzahl is null or p_anzahl < 0 or p_anzahl > 100000 then raise exception 'Ungültige Anzahl.'; end if;
  if p_filter is not null and jsonb_typeof(p_filter) = 'object' then
    foreach k in array array['status', 'standort', 'suche', 'sortierung', 'von', 'bis'] loop
      if p_filter ? k and jsonb_typeof(p_filter -> k) in ('string', 'null') then
        v_filter := v_filter || jsonb_build_object(k, left(p_filter ->> k, 100));
      end if;
    end loop;
  end if;
  insert into public.audit_log (organisation_id, user_id, tabelle, datensatz_id, aktion, neu)
  values (app.organisation_id(), (select auth.uid()), 'mitarbeiterliste', null, 'export',
          jsonb_build_object('anzahl', p_anzahl, 'filter', v_filter))
  returning id into v_id;
  return v_id;
end $$;
