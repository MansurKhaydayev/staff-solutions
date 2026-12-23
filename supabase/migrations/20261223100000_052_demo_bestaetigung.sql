-- =====================================================================
-- 052 Demo: E-Mail-Adresse bestätigen
-- Mit eingeschaltetem Mail-Versand legt die Edge Function „demo“ zuerst nur einen unbestätigten Zugang an.
-- Vertippt sich jemand beim Passwort oder geht die Mail verloren, muss er es mit derselben Adresse noch
-- einmal versuchen können. Dafür löscht diese Funktion den alten, nie bestätigten Demo-Zugang.
-- Nur wenn ALLES zutrifft: als Demo markiert (app_metadata.demo, setzt nur der Dienst-Schlüssel),
-- nie bestätigt und ohne Firma. Echte, bestätigte und benutzte Zugänge bleiben immer stehen.
-- Rückgabe: true = es wurde einer gelöscht.
-- =====================================================================
create or replace function app.demo_unbestaetigt_loeschen(p_email text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  delete from auth.users u
  where u.email = lower(trim(p_email))
    and u.raw_app_meta_data ->> 'demo' = 'true'
    and u.email_confirmed_at is null
    and not exists (select 1 from public.profil p where p.user_id = u.id);
  return found;
end $$;
revoke execute on function app.demo_unbestaetigt_loeschen(text) from public, anon, authenticated;
grant execute on function app.demo_unbestaetigt_loeschen(text) to service_role;

-- Dünne Hülle für die Schnittstelle, nur für den Dienst-Schlüssel (wie in 048)
create or replace function public.demo_unbestaetigt_loeschen(p_email text) returns boolean
language sql security definer set search_path = '' as $$
  select app.demo_unbestaetigt_loeschen(p_email)
$$;
revoke execute on function public.demo_unbestaetigt_loeschen(text) from public, anon, authenticated;
grant execute on function public.demo_unbestaetigt_loeschen(text) to service_role;

-- Hat dieser Zugang schon eine Firma? Fragt die Edge Function „demo“, bevor sie nach der Bestätigung eine anlegt.
-- Eigene Funktion statt direktem Lesen von „profil“: Der Dienst-Schlüssel braucht so kein Recht an der Tabelle.
create or replace function public.demo_hat_firma(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profil p where p.user_id = p_user)
$$;
revoke execute on function public.demo_hat_firma(uuid) from public, anon, authenticated;
grant execute on function public.demo_hat_firma(uuid) to service_role;
