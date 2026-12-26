-- Nachbau der Supabase-Teile, die die Migrationen voraussetzen: Rollen, Anmeldung (auth), Dateispeicher
-- (storage), Vault, Zeitpläne (cron) und Web-Aufrufe (net). Nur für tests/datenbank.sh, nie im Live-System einspielen.
-- Es ist ein NACHBAU: stark vereinfacht. Das echte Supabase kann sich in Einzelheiten anders verhalten.

-- Rollen
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
create role supabase_auth_admin nologin; create role authenticator noinherit login; grant anon, authenticated, service_role to authenticator;

-- Schemas und Standardrechte wie bei Supabase (neue Tabellen und Funktionen in public sind zunächst offen)
create schema extensions;
grant usage on schema extensions to public;
create extension pgcrypto schema extensions;
grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;

-- Anmeldung: Wer angemeldet ist, steht wie bei Supabase in request.jwt.claims
create schema auth;
grant usage on schema auth to anon, authenticated, service_role;
create table auth.users (
  id uuid primary key, instance_id uuid, email text, aud text, role text, encrypted_password text,
  raw_app_meta_data jsonb, raw_user_meta_data jsonb, email_confirmed_at timestamptz, confirmed_at timestamptz,
  last_sign_in_at timestamptz, banned_until timestamptz, created_at timestamptz default now(), updated_at timestamptz default now()
);
grant all on auth.users to service_role;
create function auth.jwt() returns jsonb language sql stable as $$
  select nullif(current_setting('request.jwt.claims', true), '')::jsonb
$$;
create function auth.uid() returns uuid language sql stable as $$
  select (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid
$$;
create function auth.role() returns text language sql stable as $$
  select nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role'
$$;

-- Dateispeicher: nur die Einträge, keine echten Dateien
create schema storage;
grant usage on schema storage to anon, authenticated, service_role;
create table storage.buckets (
  id text primary key, name text, public boolean default false, file_size_limit bigint, allowed_mime_types text[]
);
create table storage.objects (
  id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets, name text, owner uuid, owner_id text,
  created_at timestamptz default now(), updated_at timestamptz default now(), last_accessed_at timestamptz, metadata jsonb,
  unique (bucket_id, name)
);
alter table storage.objects enable row level security;
grant all on storage.objects, storage.buckets to anon, authenticated, service_role;
create function storage.foldername(name text) returns text[] language sql immutable as $$
  select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1]
$$;
create function storage.filename(name text) returns text language sql immutable as $$
  select (string_to_array(name, '/'))[array_length(string_to_array(name, '/'), 1)]
$$;

-- Vault: ohne Verschlüsselung, es liegen nur Testwerte darin
create schema vault;
create table vault.secrets (id uuid default gen_random_uuid(), name text, description text, secret text);
create view vault.decrypted_secrets as select *, secret as decrypted_secret from vault.secrets;
create function vault.create_secret(s text, n text, d text) returns uuid language sql as $$
  insert into vault.secrets (name, description, secret) values (n, d, s) returning id
$$;

-- Web-Aufrufe und Zeitpläne tun nichts (pg_net und pg_cron gibt es hier nicht)
create schema net;
create function net.http_post(url text, body jsonb default '{}', params jsonb default '{}', headers jsonb default '{}',
  timeout_milliseconds int default 5000) returns bigint language sql as $$ select 1::bigint $$;
create schema cron;
create table cron.job (jobid bigserial, jobname text unique, schedule text, command text, active boolean default true);
create function cron.schedule(n text, s text, c text) returns bigint language sql as $$
  insert into cron.job (jobname, schedule, command) values (n, s, c)
  on conflict (jobname) do update set schedule = excluded.schedule, command = excluded.command returning jobid
$$;
