-- =====================================================================
-- 050 Speicher-Obergrenze für Demo-Firmen
-- Eine Demo-Firma (organisation.demo_bis nicht null) gehört einem anonymen Besucher von der Startseite.
-- Ohne Grenze könnte er in 7 Tagen beliebig viele Dateien hochladen. Darum: höchstens 50 Dateien und
-- zusammen höchstens 100 MB je Demo-Firma (eine einzelne Datei darf weiterhin bis 10 MB groß sein).
-- Echte Firmen (demo_bis null) sind nicht betroffen.
--
-- Geprüft wird in der Zugriffsregel für das Hochladen in den Speicher „personalakte“ (wie bisher:
-- eigener Firmenordner und Recht für die Unterlage, siehe Migration 013), jetzt zusätzlich mit
-- app.demo_speicher_frei. Dateien, die Edge Functions mit dem Dienst-Schlüssel ablegen (Demo-
-- Anmeldebestätigung, PDFs der Mappe), laufen an dieser Regel vorbei und werden nur mitgezählt.
-- =====================================================================

-- true = Die Firma darf noch eine Datei ablegen. Für echte Firmen immer true.
create or replace function app.demo_speicher_frei(p_org uuid) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare
  anzahl bigint; bytes bigint;
begin
  if not exists (select 1 from public.organisation o where o.id = p_org and o.demo_bis is not null) then
    return true;
  end if;
  select count(*), coalesce(sum((s.metadata ->> 'size')::bigint), 0) into anzahl, bytes
  from storage.objects s
  where s.bucket_id = 'personalakte' and s.name like p_org::text || '/%';
  return anzahl < 50 and bytes < 100 * 1024 * 1024;
end $$;
comment on function app.demo_speicher_frei(uuid) is
  'Demo-Firmen: höchstens 50 Dateien und 100 MB im Speicher personalakte. Echte Firmen: immer true.';
revoke execute on function app.demo_speicher_frei(uuid) from public, anon;
grant execute on function app.demo_speicher_frei(uuid) to authenticated, service_role;

-- Für die App: Ist der Speicher der eigenen Demo voll? (Damit sie statt „Zugriff verweigert“
-- erklären kann, warum das Hochladen nicht geht.) Echte Firmen: immer false.
create or replace function public.demo_speicher_voll() returns boolean
language sql stable security definer set search_path = '' as $$
  select app.organisation_id() is not null and not app.demo_speicher_frei(app.organisation_id())
$$;
revoke execute on function public.demo_speicher_voll() from public, anon;
grant execute on function public.demo_speicher_voll() to authenticated;

-- Zugriffsregel fürs Hochladen: wie in Migration 013, plus Demo-Grenze
drop policy if exists personalakte_hochladen on storage.objects;
create policy personalakte_hochladen on storage.objects for insert to authenticated
  with check (bucket_id = 'personalakte'
    and (storage.foldername(name))[1] = (select app.organisation_id())::text
    and app.darf_hochladen((storage.foldername(name))[3], app.als_uuid((storage.foldername(name))[2]))
    and app.demo_speicher_frei((select app.organisation_id())));
