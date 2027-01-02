-- =====================================================================
-- 054 Dienstzettel nur einmal, Längen und Schrift
--   1. dienstzettel_speichern: Geht die Antwort unterwegs verloren und die App sendet noch einmal, entsteht kein
--      zweiter Dienstzettel. Vor dem Speichern weist sie auf Personen hin, die es vielleicht schon gibt.
--   2. Namen, Adresse und Kontakt: Höchstlängen, und nur Zeichen, die das PDF der Mappe drucken kann.
--      Geprüft wird nur, was sich ändert: Alte Einträge bleiben bearbeitbar.
-- Verträgt sich mit der bisherigen App: dienstzettel_erfassen bleibt unverändert und aufrufbar.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Dienstzettel speichern
-- ---------------------------------------------------------------------
-- Merkt sich zu jeder Vorgangsnummer der App, welcher Dienstzettel daraus entstanden ist. Nur intern.
-- Gebraucht wird das nur kurz (noch einmal senden), darum löscht dienstzettel_speichern alles, was älter als 7 Tage ist.
create table app.erfassung_vorgang (
  vorgang              uuid primary key,
  user_id              uuid not null references auth.users (id) on delete cascade,
  dienstverhaeltnis_id uuid not null references public.dienstverhaeltnis (id) on delete cascade,
  created_at           timestamptz not null default now()
);
create index erfassung_vorgang_user on app.erfassung_vorgang (user_id);
create index erfassung_vorgang_dienstverhaeltnis on app.erfassung_vorgang (dienstverhaeltnis_id);
alter table app.erfassung_vorgang enable row level security;
revoke all on app.erfassung_vorgang from public, anon, authenticated;

-- Namen zum Vergleichen: ohne unsichtbare Zeichen, ein Leerzeichen, alles klein.
-- Die Sortierung „und-x-icu“ macht auch Ä, Ş und Ж klein, unabhängig von der Einstellung der Datenbank.
create or replace function app.name_vergleich(p_name text) returns text
language sql immutable set search_path = '' as $$
  select btrim(lower(regexp_replace(regexp_replace(normalize(coalesce(p_name, ''), nfc),
    '[\u00AD\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF]', '', 'g'),
    '[\s\u00A0\u2000-\u200A\u202F\u205F\u3000]+', ' ', 'g') collate "und-x-icu"))
$$;
revoke execute on function app.name_vergleich(text) from public, anon, authenticated;

-- Personen, die mit dem neuen Dienstzettel p_neu gemeint sein könnten (höchstens 5), sonst null.
-- Auskunft nur über Akten in der eigenen Reichweite. Gleiche Versicherungsnummer zählt nur, wenn die Rolle sie dort
-- sehen darf. Gleicher Name genügt; wo die Rolle Personendaten sieht, muss auch das Geburtsdatum stimmen.
create or replace function app.dienstzettel_doppelte(p_neu uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_treffer jsonb := '[]';
  r         record;
begin
  for r in
    select d.id, m.vorname, m.nachname, coalesce(s.vertragsbezeichnung, s.name) as arbeitsort, d.eintritt, d.austritt,
           d.heimstandort_id, coalesce(x.sv_nummer = nx.sv_nummer, false) as gleiche_nummer,
           app.name_vergleich(m.vorname) = app.name_vergleich(nm.vorname)
             and app.name_vergleich(m.nachname) = app.name_vergleich(nm.nachname) as gleicher_name,
           m.geburtsdatum is not distinct from nm.geburtsdatum as gleicher_geburtstag
    from public.dienstverhaeltnis nd
    join public.mitarbeiter nm on nm.id = nd.mitarbeiter_id
    left join public.mitarbeiter_sensibel nx on nx.mitarbeiter_id = nm.id
    join public.dienstverhaeltnis d on d.organisation_id = nd.organisation_id and d.id <> nd.id
    join public.mitarbeiter m on m.id = d.mitarbeiter_id
    left join public.mitarbeiter_sensibel x on x.mitarbeiter_id = m.id
    join public.standort s on s.id = d.heimstandort_id
    where nd.id = p_neu
      and (x.sv_nummer = nx.sv_nummer or (app.name_vergleich(m.vorname) = app.name_vergleich(nm.vorname)
                                          and app.name_vergleich(m.nachname) = app.name_vergleich(nm.nachname)))
    order by d.austritt desc nulls first, d.eintritt desc, d.id
  loop
    continue when not app.in_reichweite(r.id);
    continue when not ((r.gleiche_nummer and app.sieht('lohnverrechnung', r.heimstandort_id))
      or (r.gleicher_name and (r.gleicher_geburtstag or not app.sieht('personendaten', r.heimstandort_id))));
    v_treffer := v_treffer || jsonb_build_object('dienstverhaeltnis_id', r.id, 'vorname', r.vorname, 'nachname', r.nachname,
      'arbeitsort', r.arbeitsort, 'eintritt', r.eintritt, 'austritt', r.austritt);
    exit when jsonb_array_length(v_treffer) = 5;
  end loop;
  return nullif(v_treffer, '[]');
end $$;
revoke execute on function app.dienstzettel_doppelte(uuid) from public, anon, authenticated;

-- p_vorgang:  Nummer der App für genau diese Angaben. Kommt sie noch einmal, wird nichts doppelt angelegt.
-- p_angaben:  dieselben Namen wie die Parameter von dienstzettel_erfassen (p_vorname, p_nachname …)
-- p_trotzdem: auch anlegen, wenn es die Person vielleicht schon gibt (z. B. Wiedereinstellung)
-- Rückgabe:   {dienstverhaeltnis_id} | {dienstverhaeltnis_id, wiederholt: true} | {doppelt: [...]} (nichts gespeichert)
create or replace function public.dienstzettel_speichern(p_vorgang uuid, p_angaben jsonb, p_trotzdem boolean default false)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_user    uuid := (select auth.uid());
  v_alt     app.erfassung_vorgang%rowtype;
  v_dv      uuid;
  v_doppelt jsonb;
begin
  if v_user is null then raise exception 'Bitte melde dich an.'; end if;
  if p_vorgang is null or p_angaben is null or jsonb_typeof(p_angaben) <> 'object' then
    raise exception 'Die Angaben zum Dienstzettel fehlen.';
  end if;

  -- Läuft derselbe Vorgang gerade noch, hier warten, bis er fertig ist
  perform pg_advisory_xact_lock(hashtextextended(p_vorgang::text, 54));
  select * into v_alt from app.erfassung_vorgang where vorgang = p_vorgang;
  if found then
    if v_alt.user_id <> v_user then
      raise exception 'Der Dienstzettel konnte nicht gespeichert werden. Bitte die Seite neu laden.';
    end if;
    return jsonb_build_object('dienstverhaeltnis_id', v_alt.dienstverhaeltnis_id, 'wiederholt', true);
  end if;

  -- Zuerst anlegen, dann nach doppelten Personen sehen: So prüft nur dienstzettel_erfassen, wer anlegen darf, und
  -- ohne diese Erlaubnis gibt es auch keine Auskunft. Bei einem Treffer macht der Fehler alles wieder rückgängig.
  begin
    v_dv := public.dienstzettel_erfassen(
      p_standort_id            => (p_angaben ->> 'p_standort_id')::uuid,
      p_funktion_id            => (p_angaben ->> 'p_funktion_id')::uuid,
      p_vorname                => p_angaben ->> 'p_vorname',
      p_nachname               => p_angaben ->> 'p_nachname',
      p_eintritt               => (p_angaben ->> 'p_eintritt')::date,
      p_beschaeftigungsart     => p_angaben ->> 'p_beschaeftigungsart',
      p_wochenstunden          => (p_angaben ->> 'p_wochenstunden')::numeric,
      p_arbeitstage_woche      => (p_angaben ->> 'p_arbeitstage_woche')::int,
      p_netto                  => (p_angaben ->> 'p_netto')::numeric,
      p_anrede                 => p_angaben ->> 'p_anrede',
      p_geburtsdatum           => (p_angaben ->> 'p_geburtsdatum')::date,
      p_strasse                => p_angaben ->> 'p_strasse',
      p_plz                    => p_angaben ->> 'p_plz',
      p_ort                    => p_angaben ->> 'p_ort',
      p_telefon                => p_angaben ->> 'p_telefon',
      p_email                  => p_angaben ->> 'p_email',
      p_staatsangehoerigkeit   => p_angaben ->> 'p_staatsangehoerigkeit',
      p_iban                   => p_angaben ->> 'p_iban',
      p_sv_nummer              => p_angaben ->> 'p_sv_nummer',
      p_sv_nummer_nachreichen  => coalesce((p_angaben ->> 'p_sv_nummer_nachreichen')::boolean, false),
      p_bic                    => p_angaben ->> 'p_bic',
      p_sonderzahlung          => coalesce((p_angaben ->> 'p_sonderzahlung')::boolean, false),
      p_leiterzulage_netto     => (p_angaben ->> 'p_leiterzulage_netto')::numeric,
      p_dringend_grund         => p_angaben ->> 'p_dringend_grund');
    if not coalesce(p_trotzdem, false) then
      v_doppelt := app.dienstzettel_doppelte(v_dv);
      if v_doppelt is not null then raise exception using errcode = 'DZ054', message = 'doppelt'; end if;
    end if;
  exception when sqlstate 'DZ054' then
    return jsonb_build_object('doppelt', v_doppelt);
  end;

  insert into app.erfassung_vorgang (vorgang, user_id, dienstverhaeltnis_id) values (p_vorgang, v_user, v_dv);
  delete from app.erfassung_vorgang where created_at < now() - interval '7 days';
  return jsonb_build_object('dienstverhaeltnis_id', v_dv);
end $$;
revoke execute on function public.dienstzettel_speichern(uuid, jsonb, boolean) from public, anon;
grant execute on function public.dienstzettel_speichern(uuid, jsonb, boolean) to authenticated;

-- ---------------------------------------------------------------------
-- 2. Längen und Schrift
-- ---------------------------------------------------------------------
-- Kann das PDF der Mappe jedes Zeichen drucken? Latein mit allen Akzenten, Griechisch, Kyrillisch und Satzzeichen.
-- WICHTIG: Dieselben Zeichenbereiche stehen in app/pruefungen.js (tests/unit/saeubern.test.mjs vergleicht sie).
create or replace function app.druckbar(p_text text) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(p_text, '') !~ '[^\u0020-\u007E\u00A0-\u00AC\u00AE-\u024F\u0259\u02BB\u02BC\u0300-\u034E\u0370-\u0377\u037A-\u037F\u0384-\u038A\u038C\u038E-\u03A1\u03A3-\u04FF\u1E00-\u1EFB\u2000-\u200A\u2010-\u2027\u202F-\u205F\u20AC\u2122]'
$$;
revoke execute on function app.druckbar(text) from public, anon, authenticated;

-- Ein Trigger für beide Tabellen: prüft nur Felder, die neu sind oder sich ändern
create or replace function app.laenge_und_schrift() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_neu jsonb := to_jsonb(new);
  v_alt jsonb := case when tg_op = 'UPDATE' then to_jsonb(old) else '{}' end;
  f     record;
begin
  for f in select * from (values
      ('mitarbeiter', 'vorname', 'Vorname', 100), ('mitarbeiter', 'nachname', 'Nachname', 100),
      ('mitarbeiter', 'strasse', 'Straße', 120), ('mitarbeiter', 'ort', 'Ort', 80),
      ('mitarbeiter', 'telefon', 'Telefonnummer', 30), ('mitarbeiter', 'email', 'E-Mail-Adresse', 254),
      ('mitarbeiter_sensibel', 'staatsangehoerigkeit', 'Staatsangehörigkeit', 60), ('mitarbeiter_sensibel', 'bic', 'BIC', 11)
    ) as g (tabelle, feld, name, hoechstens) where g.tabelle = tg_table_name
  loop
    continue when v_neu ->> f.feld is not distinct from v_alt ->> f.feld;
    if char_length(v_neu ->> f.feld) > f.hoechstens then
      raise exception '%: höchstens % Zeichen.', f.name, f.hoechstens;
    end if;
    if not app.druckbar(v_neu ->> f.feld) then
      raise exception '%', case when f.feld = 'email' then 'E-Mail-Adresse ist ungültig.'
        else f.name || ': Bitte in lateinischen Buchstaben schreiben, wie im Reisepass.' end;
    end if;
  end loop;
  return new;
end $$;
revoke execute on function app.laenge_und_schrift() from public, anon, authenticated;
create trigger laenge_und_schrift before insert or update on public.mitarbeiter
  for each row execute function app.laenge_und_schrift();
create trigger laenge_und_schrift before insert or update on public.mitarbeiter_sensibel
  for each row execute function app.laenge_und_schrift();
