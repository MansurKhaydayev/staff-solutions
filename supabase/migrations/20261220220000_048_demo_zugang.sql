-- =====================================================================
-- 048 Demo-Zugang von der öffentlichen Startseite
-- Jeder Besucher bekommt eine eigene Kopie der „Demo Fitness Gruppe“ mit erfundenen Mitarbeitern,
-- ist dort Admin und kann 7 Tage lang alles ausprobieren. Danach sperrt die Datenbank den Zugriff
-- (app.organisation_id liefert nichts mehr) und die Edge Function „demo“ löscht Firma, Dateien und Zugang.
--
-- Angelegt und gelöscht wird nur über die Edge Function mit dem Dienst-Schlüssel (service_role).
-- Die Vorlage ist die Firma aus supabase/seed_demo.sql; ändert sich dort etwas, erben neue Demos es.
-- =====================================================================

-- 1) Firma als Demo kennzeichnen
alter table public.organisation add column if not exists demo_bis timestamptz;
comment on column public.organisation.demo_bis is
  'Nur bei Demo-Firmen von der Startseite: bis wann der Zugang gilt. Danach sieht niemand mehr Daten, die Firma wird gelöscht.';

-- 2) Abgelaufene Demo: kein Zugriff mehr. Alle Zugriffsregeln hängen an dieser Funktion.
create or replace function app.organisation_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select p.organisation_id from public.profil p
  join public.organisation o on o.id = p.organisation_id
  where p.user_id = (select auth.uid()) and (o.demo_bis is null or o.demo_bis > now())
$$;

-- Für die App: Ende der eigenen Demo (null = keine Demo). Funktioniert auch nach Ablauf,
-- damit die Anmeldung „Deine Demo ist abgelaufen“ sagen kann statt eines Fehlers.
create or replace function public.mein_demo_ende() returns timestamptz
language sql stable security definer set search_path = '' as $$
  select o.demo_bis from public.profil p join public.organisation o on o.id = p.organisation_id
  where p.user_id = (select auth.uid())
$$;
revoke execute on function public.mein_demo_ende() from public, anon;
grant execute on function public.mein_demo_ende() to authenticated;

-- 3) Schutz vor Missbrauch: wie viele Demos pro Tag (gesamt und je Anschluss)
create table if not exists app.demo_anfrage (
  id          bigint generated always as identity primary key,
  ip_hash     text not null,
  angelegt_am timestamptz not null default now()
);
create index if not exists demo_anfrage_zeit on app.demo_anfrage (angelegt_am);
revoke all on app.demo_anfrage from public, anon, authenticated;

-- 4) Hilfsfunktion: Zeilen einer Tabelle aus der Vorlage in die neue Firma kopieren.
--    Neue IDs werden in pg_temp.demo_id gemerkt, damit Verweise (z. B. standort.gesellschaft_id) mitwandern.
--    p_verweise: 'spalte=tabelle', z. B. '{gesellschaft_id=gesellschaft,tarifzone_id=tarifzone}'
--    Kopiert alle Spalten, auch solche aus späteren Migrationen.
create or replace function app.demo_kopieren(p_tabelle text, p_vorlage uuid, p_org uuid, p_verweise text[] default '{}',
                                             p_reihenfolge text default 't.organisation_id') returns void
language plpgsql security definer set search_path = '' as $$
declare
  r record; j jsonb; neu uuid; v text; spalte text; ziel text; z uuid;
begin
  for r in execute format('select to_jsonb(t) as j from public.%I t where t.organisation_id = $1 order by %s',
                          p_tabelle, p_reihenfolge) using p_vorlage loop
    j := r.j || jsonb_build_object('organisation_id', p_org);
    if j ? 'id' then
      neu := gen_random_uuid();
      insert into pg_temp.demo_id values (p_tabelle, (j ->> 'id')::uuid, neu);
      j := j || jsonb_build_object('id', neu);
    end if;
    foreach v in array p_verweise loop
      spalte := split_part(v, '=', 1); ziel := split_part(v, '=', 2);
      if j ->> spalte is not null then
        select d.neu into z from pg_temp.demo_id d where d.tabelle = ziel and d.alt = (j ->> spalte)::uuid;
        j := j || jsonb_build_object(spalte, z);
      end if;
    end loop;
    if j ? 'created_at' then j := j || jsonb_build_object('created_at', now()); end if;
    execute format('insert into public.%I select (jsonb_populate_record(null::public.%I, $1)).*', p_tabelle, p_tabelle) using j;
  end loop;
end $$;

-- 5) Demo-Firma anlegen. Gibt die neue Firma und die Dienstverhältnisse zurück, die eine
--    Anmeldebestätigung bekommen sollen (die Edge Function legt dafür eine Demo-PDF ab).
create or replace function app.demo_firma_anlegen(p_user uuid, p_vorname text, p_firma text, p_ip_hash text,
                                                  p_tage int default 7)
returns table (organisation_id uuid, angemeldet uuid[])
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  vorlage constant uuid := 'de000000-0000-0000-0000-000000000001';
  org uuid := gen_random_uuid();
  vornamen text[] := array['Anna','Lukas','Sophie','David','Lena','Jonas','Marie','Elias','Laura','Felix','Sarah','Paul',
    'Julia','Simon','Hannah','Tobias','Lea','Fabian','Nina','Florian','Katharina','Matteo','Emilia','Noah','Valentina',
    'Leon','Clara','Jakob','Ivana','Mehmet'];
  nachnamen text[] := array['Berger','Gruber','Huber','Mayer','Wagner','Bauer','Pichler','Moser','Hofer','Leitner',
    'Steiner','Fuchs','Eder','Schmid','Winkler','Weber','Brunner','Lang','Novak','Horvat','Yılmaz','Kovačević',
    'Haas','Wolf','Koller','Auer','Lechner','Reiter','Egger','Strasser'];
  -- Eintritt in Tagen vor heute (negativ = kommt noch), Austritt in Tagen nach dem Eintritt (null = im Dienst)
  eintritte int[] := array[720, 650, 610, 540, 500, 460, 430, 400, 380, 350, 320, 300, 270, 250, 230, 200, 180, 160,
    140, 120, 100, 80, 60, 45, 30, 20, 10, -4, -9, -16];
  austritte int[] := array[null, 220, null, null, 90, null, null, 300, null, null, 45, null, null, 160, null, null, 30, null,
    null, null, 25, null, null, null, null, null, null, null, null, null];
  standorte uuid[]; buero uuid; f_service uuid; f_reinigung uuid; f_sl uuid; f_verw uuid;
  st uuid; fu uuid; v_art text; v_std numeric; v_tage int; netto numeric; ma uuid; dv uuid; ein date; aus date;
  liste uuid[] := '{}';
  i int;
begin
  if not exists (select 1 from public.organisation where id = vorlage) then
    raise exception 'Die Vorlage für Demo-Firmen fehlt (supabase/seed_demo.sql einspielen).';
  end if;
  if exists (select 1 from public.profil where user_id = p_user) then
    raise exception 'Dieser Zugang gehört schon zu einer Firma.';
  end if;
  if (select count(*) from app.demo_anfrage where angelegt_am > now() - interval '1 day') >= 50 then
    raise exception 'Heute wurden schon sehr viele Demos angelegt. Bitte morgen noch einmal versuchen.';
  end if;
  if (select count(*) from app.demo_anfrage where ip_hash = p_ip_hash and angelegt_am > now() - interval '1 day') >= 3 then
    raise exception 'Von diesem Anschluss wurden heute schon mehrere Demos angelegt. Bitte morgen noch einmal versuchen.';
  end if;
  insert into app.demo_anfrage (ip_hash) values (coalesce(p_ip_hash, ''));

  drop table if exists pg_temp.demo_id;
  create temp table demo_id (tabelle text, alt uuid, neu uuid, primary key (tabelle, alt)) on commit drop;

  -- Firma mit den Einstellungen der Vorlage (Rechte, Begriffe, Austrittsarten legen Trigger an)
  insert into public.organisation
  select (jsonb_populate_record(null::public.organisation, to_jsonb(o) || jsonb_build_object(
    'id', org,
    'name', coalesce(nullif(left(trim(p_firma), 80), ''), 'Demo Fitness Gruppe'),
    'demo_bis', now() + make_interval(days => p_tage),
    'created_at', now()))).*
  from public.organisation o where o.id = vorlage;
  update public.rollen_recht r set bezeichnung = t.bezeichnung
    from public.rollen_recht t where t.organisation_id = vorlage and t.rolle = r.rolle and r.organisation_id = org;
  update public.begriff b set einzahl = t.einzahl, mehrzahl = t.mehrzahl
    from public.begriff t where t.organisation_id = vorlage and t.schluessel = b.schluessel and b.organisation_id = org;

  perform app.demo_kopieren('tarifzone', vorlage, org);
  perform app.demo_kopieren('marke', vorlage, org);
  perform app.demo_kopieren('lohnverrechner', vorlage, org);
  perform app.demo_kopieren('gesellschaft', vorlage, org,
    '{lohnverrechner_id=lohnverrechner,marke_id=marke,holding_id=gesellschaft}', 't.holding_id nulls first');
  perform app.demo_kopieren('standort', vorlage, org, '{gesellschaft_id=gesellschaft,tarifzone_id=tarifzone}');
  perform app.demo_kopieren('funktion', vorlage, org);
  perform app.demo_kopieren('brutto_tabelle', vorlage, org, '{tarifzone_id=tarifzone}');
  perform app.demo_kopieren('vorlage', vorlage, org, '{funktion_id=funktion}');
  perform app.demo_kopieren('onboarding_unterlage', vorlage, org);
  perform app.demo_kopieren('textbaustein', vorlage, org, '{gesellschaft_id=gesellschaft}');
  perform app.demo_kopieren('vertragsvorlage', vorlage, org,
    '{funktion_id=funktion,gesellschaft_id=gesellschaft,ersetzt_durch=vertragsvorlage}', 't.ersetzt_durch nulls first');
  perform app.demo_kopieren('vertragsabschnitt', vorlage, org, '{vorlage_id=vertragsvorlage}');

  -- Der Besucher ist Admin seiner Demo-Firma
  insert into public.profil (user_id, organisation_id, rolle) values (p_user, org, 'admin');

  -- Erfundene Belegschaft
  select array_agg(s.id order by s.name) into standorte from public.standort s where s.organisation_id = org and s.art = 'standort';
  select s.id into buero from public.standort s where s.organisation_id = org and s.art <> 'standort' limit 1;
  select f.id into f_service from public.funktion f where f.organisation_id = org and f.name = 'Servicekraft';
  select f.id into f_reinigung from public.funktion f where f.organisation_id = org and f.name = 'Reinigungskraft';
  select f.id into f_sl from public.funktion f where f.organisation_id = org and f.name = 'Studioleitung';
  select f.id into f_verw from public.funktion f where f.organisation_id = org and f.bereich <> 'standort' limit 1;
  if coalesce(array_length(standorte, 1), 0) = 0 or f_service is null then
    raise exception 'Die Vorlage für Demo-Firmen braucht Studios und die Funktion Servicekraft.';
  end if;

  for i in 1 .. array_length(eintritte, 1) loop
    -- Je Studio eine Leitung (die ersten), zwei Bürokräfte, sonst Service und Reinigung
    if i <= array_length(standorte, 1) and f_sl is not null then
      st := standorte[i]; fu := f_sl; v_art := 'vollzeit'; v_std := 40; v_tage := 5;
    elsif i in (5, 12) and buero is not null and f_verw is not null then
      st := buero; fu := f_verw; v_art := 'vollzeit'; v_std := 38.5; v_tage := 5;
    else
      st := standorte[1 + (i % array_length(standorte, 1))];
      fu := case when i % 4 = 0 and f_reinigung is not null then f_reinigung else f_service end;
      v_art := (array['teilzeit', 'geringfuegig', 'teilzeit', 'vollzeit'])[1 + (i % 4)];
      v_std := case v_art when 'vollzeit' then 40 when 'teilzeit' then (array[20, 25, 30])[1 + (i % 3)] else (array[6, 8, 10])[1 + (i % 3)] end;
      v_tage := case when v_std >= 25 then 5 when v_std >= 10 then 3 else 2 end;
    end if;
    ein := current_date - eintritte[i];
    aus := case when austritte[i] is null then null else least(ein + austritte[i], current_date - 1) end;
    netto := round(v_std * 4.33 * 11.5 / 50) * 50;

    insert into public.mitarbeiter (organisation_id, anrede, vorname, nachname, geburtsdatum, strasse, plz, ort, email, telefon)
    values (org, case when i % 2 = 1 then 'Frau' else 'Herr' end, vornamen[i], nachnamen[i],
      date '1975-01-01' + (i * 397 % 9000), 'Musterweg ' || i, '8010', 'Graz',
      lower(translate(vornamen[i] || '.' || nachnamen[i], 'ıčćäöüß', 'iccaous')) || '@demo.invalid',
      '+43 660 000 ' || lpad(i::text, 4, '0'))
    returning id into ma;
    insert into public.mitarbeiter_sensibel (mitarbeiter_id, organisation_id, sv_nummer, iban, staatsangehoerigkeit, sv_nummer_nachreichen)
    values (ma, org, case when i in (3, 26) then null else lpad(i::text, 4, '0') || to_char(date '1975-01-01' + (i * 397 % 9000), 'DDMMYY') end,
      'AT611904300234573201', 'Österreich', i in (3, 26));
    insert into public.dienstverhaeltnis (organisation_id, mitarbeiter_id, gesellschaft_id, heimstandort_id, funktion_id,
      beschaeftigungsart, wochenstunden, arbeitstage_woche, eintritt, austritt, sonderzahlung)
    select org, ma, s.gesellschaft_id, st, fu, v_art, v_std, v_tage, ein, aus, true from public.standort s where s.id = st
    returning id into dv;
    insert into public.entgelt (organisation_id, dienstverhaeltnis_id, netto, brutto, quelle, gueltig_ab)
    values (org, dv, netto, round(netto * 1.3, 2), 'tabelle', ein);
    -- Alle bis auf die neuesten vier sind schon bei der Sozialversicherung angemeldet
    if eintritte[i] > 15 then liste := liste || dv; end if;
  end loop;

  return query select org, liste;
end $$;

-- 6) Anmeldebestätigungen der Demo eintragen (die Datei hat die Edge Function schon abgelegt)
create or replace function app.demo_anmeldungen_eintragen(p_org uuid, p_dienstverhaeltnisse uuid[], p_dateiname text,
                                                          p_hash text, p_groesse int) returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.dokument (organisation_id, dienstverhaeltnis_id, typ, kategorie, bezeichnung, status,
    datei_pfad, datei_hash, datei_typ, datei_groesse, hochgeladen_am)
  select p_org, d.id, 'anmeldebestaetigung', 'anmeldung', 'Anmeldebestätigung (Demo)', 'abgeschlossen',
    p_org || '/' || d.id || '/anmeldung/' || p_dateiname, p_hash, 'application/pdf', p_groesse, now()
  from public.dienstverhaeltnis d
  where d.organisation_id = p_org and d.id = any (p_dienstverhaeltnisse);
end $$;

-- 7) Abgelaufene Demos finden und löschen
create or replace function app.demo_abgelaufen() returns table (organisation_id uuid, benutzer uuid[], dateien text[])
language sql stable security definer set search_path = '' as $$
  select o.id,
    coalesce((select array_agg(p.user_id) from public.profil p where p.organisation_id = o.id), '{}'),
    coalesce((select array_agg(s.name) from storage.objects s where s.bucket_id = 'personalakte' and s.name like o.id || '/%'), '{}')
  from public.organisation o
  where o.demo_bis is not null and o.demo_bis < now()
  order by o.demo_bis
  limit 20
$$;

-- Löscht alles einer Demo-Firma. Läuft ohne angemeldete Person (Dienst-Schlüssel), darum greift das
-- Löschverbot der Personalakte hier nicht. Echte Firmen (ohne demo_bis) werden nie angefasst.
create or replace function app.demo_loeschen(p_org uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  t text; offen text[]; runde int := 0; rest int;
begin
  if (select auth.uid()) is not null then raise exception 'Nur für den Betreiber.'; end if;
  if not exists (select 1 from public.organisation where id = p_org and demo_bis is not null) then
    raise exception 'Das ist keine Demo-Firma.';
  end if;
  select array_agg(c.relname::text) into offen
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind = 'r' and c.relname not in ('organisation', 'audit_log')
    and exists (select 1 from pg_attribute a where a.attrelid = c.oid and a.attname = 'organisation_id' and not a.attisdropped);
  -- Tabellen verweisen aufeinander: so lange löschen, bis alles weg ist
  while coalesce(array_length(offen, 1), 0) > 0 loop
    runde := runde + 1;
    if runde > 30 then raise exception 'Demo-Firma ließ sich nicht vollständig löschen: %', offen; end if;
    foreach t in array offen loop
      begin
        execute format('delete from public.%I where organisation_id = $1', t) using p_org;
        offen := array_remove(offen, t);
      exception when foreign_key_violation then
        null; -- später noch einmal
      end;
    end loop;
  end loop;
  delete from public.audit_log where organisation_id = p_org;
  delete from public.organisation where id = p_org;
end $$;

revoke execute on function app.demo_kopieren(text, uuid, uuid, text[], text),
  app.demo_firma_anlegen(uuid, text, text, text, int), app.demo_anmeldungen_eintragen(uuid, uuid[], text, text, int),
  app.demo_abgelaufen(), app.demo_loeschen(uuid) from public, anon, authenticated;
grant usage on schema app to service_role;
grant execute on function app.demo_firma_anlegen(uuid, text, text, text, int), app.demo_anmeldungen_eintragen(uuid, uuid[], text, text, int),
  app.demo_abgelaufen(), app.demo_loeschen(uuid) to service_role;

-- Die Edge Function ruft über die REST-Schnittstelle nur Funktionen im Schema public auf: dünne Hüllen,
-- nur für den Dienst-Schlüssel.
create or replace function public.demo_firma_anlegen(p_user uuid, p_vorname text, p_firma text, p_ip_hash text)
returns table (organisation_id uuid, angemeldet uuid[])
language sql security definer set search_path = '' as $$
  select * from app.demo_firma_anlegen(p_user, p_vorname, p_firma, p_ip_hash)
$$;
create or replace function public.demo_anmeldungen_eintragen(p_org uuid, p_dienstverhaeltnisse uuid[], p_dateiname text,
                                                             p_hash text, p_groesse int) returns void
language sql security definer set search_path = '' as $$
  select app.demo_anmeldungen_eintragen(p_org, p_dienstverhaeltnisse, p_dateiname, p_hash, p_groesse)
$$;
create or replace function public.demo_abgelaufen() returns table (organisation_id uuid, benutzer uuid[], dateien text[])
language sql stable security definer set search_path = '' as $$
  select * from app.demo_abgelaufen()
$$;
create or replace function public.demo_loeschen(p_org uuid) returns void
language sql security definer set search_path = '' as $$
  select app.demo_loeschen(p_org)
$$;
revoke execute on function public.demo_firma_anlegen(uuid, text, text, text), public.demo_anmeldungen_eintragen(uuid, uuid[], text, text, int),
  public.demo_abgelaufen(), public.demo_loeschen(uuid) from public, anon, authenticated;
grant execute on function public.demo_firma_anlegen(uuid, text, text, text), public.demo_anmeldungen_eintragen(uuid, uuid[], text, text, int),
  public.demo_abgelaufen(), public.demo_loeschen(uuid) to service_role;
