-- Staff-Solutions - Migration 038 (live seit 29.11.2026, hier nachgetragen)
create or replace function app.gruppe_schuetzen() returns trigger
-- Bewusst ohne security definer (wie nur_ueber_funktionen): sonst wäre current_user immer der Eigentümer.
language plpgsql set search_path = '' as $$
begin
  if new.gruppe is distinct from old.gruppe and current_user = 'authenticated' then
    raise exception 'Die Gruppe einer Rolle (Zentrale, Leitung, Sonstige) lässt sich nicht ändern.';
  end if;
  return new;
end $$;

create trigger gruppe_schuetzen before update on public.rollen_recht
  for each row execute function app.gruppe_schuetzen();
