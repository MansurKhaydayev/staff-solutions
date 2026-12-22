-- =====================================================================
-- 049 Geheimer Wert für das Aufräumen der Demos nur noch an einer Stelle (Vault)
-- Der Zeitplan demo-aufraeumen schickt den Wert aus dem Vault („demo_aufraeumen“) als Kopfzeile mit.
-- Die Edge Function „demo“ fragt hier nach, ob er stimmt, statt ihn selbst als Geheimnis zu kennen.
-- So muss niemand den Wert sehen oder abtippen: Er wird in der Datenbank zufällig erzeugt.
-- =====================================================================
create or replace function app.demo_aufraeumen_erlaubt(p_schluessel text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(p_schluessel, '') <> '' and exists (
    select 1 from vault.decrypted_secrets s
    where s.name = 'demo_aufraeumen' and s.decrypted_secret = p_schluessel)
$$;
revoke execute on function app.demo_aufraeumen_erlaubt(text) from public, anon, authenticated;
grant execute on function app.demo_aufraeumen_erlaubt(text) to service_role;

create or replace function public.demo_aufraeumen_erlaubt(p_schluessel text) returns boolean
language sql stable security definer set search_path = '' as $$
  select app.demo_aufraeumen_erlaubt(p_schluessel)
$$;
revoke execute on function public.demo_aufraeumen_erlaubt(text) from public, anon, authenticated;
grant execute on function public.demo_aufraeumen_erlaubt(text) to service_role;

-- Wert anlegen, falls er noch fehlt (zufällig, verlässt die Datenbank nie)
do $$
begin
  if not exists (select 1 from vault.secrets where name = 'demo_aufraeumen') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'demo_aufraeumen',
      'Geheimer Wert für das stündliche Aufräumen der Demo-Firmen (Zeitplan demo-aufraeumen)');
  end if;
end $$;
