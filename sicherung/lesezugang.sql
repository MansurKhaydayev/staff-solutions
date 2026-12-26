-- Nur-Lese-Zugänge für die Datensicherung. KEINE Migration: Wird erst beim Einschalten einmal im
-- Supabase SQL Editor ausgeführt (docs/datensicherung.md, Schritt 3). Kann gefahrlos wiederholt werden;
-- dann gilt ein neues Datenbank-Passwort und das alte nicht mehr.
--
-- Vorher in Supabase unter Authentication → Users den Benutzer sicherung@staff-solutions.invalid anlegen
-- („Auto Confirm User“ angehakt). Er hat keine Firma und kommt in der App nirgends hinein.

begin;

-- 1) Datenbank: darf alles lesen und nichts ändern
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'sicherung') then
    create role sicherung;
  end if;
end $$;
alter role sicherung with login bypassrls nocreatedb nocreaterole connection limit 5;
alter role sicherung set default_transaction_read_only = on;
grant pg_read_all_data to sicherung;

-- 2) Dateien: Der Datei-Zugang darf alle Dateien lesen, sonst nichts. Das Merkmal kann nur der Betreiber setzen.
do $$ begin
  update auth.users set raw_app_meta_data = coalesce(raw_app_meta_data, '{}') || '{"zweck": "datensicherung"}'
    where email = 'sicherung@staff-solutions.invalid';
  if not found then
    raise exception 'Bitte zuerst unter Authentication → Users den Benutzer sicherung@staff-solutions.invalid anlegen.';
  end if;
end $$;
drop policy if exists datensicherung_lesen on storage.objects;
create policy datensicherung_lesen on storage.objects for select to authenticated
  using ((select auth.jwt() -> 'app_metadata' ->> 'zweck') = 'datensicherung');

-- 3) Zufälliges Passwort setzen und einmal anzeigen. Es steht danach nirgends mehr im Klartext.
create function pg_temp.neues_passwort() returns text language plpgsql as $$
declare p text := encode(extensions.gen_random_bytes(24), 'hex');
begin
  execute format('alter role sicherung password %L', p);
  return p;
end $$;
select pg_temp.neues_passwort() as "DB_PASSWORT (nur jetzt sichtbar)";

commit;
