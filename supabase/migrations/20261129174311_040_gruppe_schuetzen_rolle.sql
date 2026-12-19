-- Staff-Solutions - Migration 040 (live seit 29.11.2026, hier nachgetragen)
create or replace function app.gruppe_schuetzen() returns trigger
language plpgsql set search_path = '' as $$
begin
  if (new.gruppe is distinct from old.gruppe or new.rolle is distinct from old.rolle) and current_user = 'authenticated' then
    raise exception 'Die Gruppe einer Rolle (Zentrale, Leitung, Sonstige) und die Rolle selbst lassen sich nicht ändern.';
  end if;
  return new;
end $$;
