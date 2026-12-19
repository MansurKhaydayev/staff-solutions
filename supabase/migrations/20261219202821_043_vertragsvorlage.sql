-- Dienstvertrag, Teil 1: Vertragsvorlagen mit Abschnitten, Bedingungen und Platzhaltern,
-- Tätigkeitsbeschreibung je Funktion, Schalter „Dienstvertrag in der Mappe“.
-- Vorlagen werden nie überschrieben: Speichern legt eine neue Fassung an (ersetzt_durch).

-- Tätigkeit je Funktion (steht im Vertrag und im Dienstzettel)
alter table public.funktion add column taetigkeit text not null default ''
  check (length(taetigkeit) <= 2000);

-- Firma entscheidet, ob der Vertrag in der Mappe mit unterschrieben wird
alter table public.organisation add column vertrag_in_mappe boolean not null default false;

-- ---------------------------------------------------------------------
-- Tabellen
-- ---------------------------------------------------------------------
create table public.vertragsvorlage (
  id               uuid primary key default gen_random_uuid(),
  organisation_id  uuid not null references public.organisation(id),
  name             text not null check (length(btrim(name)) between 1 and 120),
  funktion_id      uuid,
  gesellschaft_id  uuid,
  aktiv            boolean not null default true,
  ersetzt_durch    uuid,
  erstellt_von     uuid default auth.uid(),
  created_at       timestamptz not null default now(),
  unique (id, organisation_id),
  foreign key (funktion_id, organisation_id) references public.funktion (id, organisation_id),
  foreign key (gesellschaft_id, organisation_id) references public.gesellschaft (id, organisation_id),
  foreign key (ersetzt_durch, organisation_id) references public.vertragsvorlage (id, organisation_id)
);
-- Je Geltungsbereich höchstens eine gültige Vorlage
create unique index vertragsvorlage_ein_bereich on public.vertragsvorlage (organisation_id,
  coalesce(funktion_id, '00000000-0000-0000-0000-000000000000'::uuid),
  coalesce(gesellschaft_id, '00000000-0000-0000-0000-000000000000'::uuid))
  where aktiv and ersetzt_durch is null;
create index on public.vertragsvorlage (funktion_id, organisation_id);
create index on public.vertragsvorlage (gesellschaft_id, organisation_id);
create index on public.vertragsvorlage (ersetzt_durch, organisation_id);

create table public.vertragsabschnitt (
  id               uuid primary key default gen_random_uuid(),
  vorlage_id       uuid not null,
  organisation_id  uuid not null references public.organisation(id),
  reihenfolge      int not null check (reihenfolge > 0),
  titel            text not null check (length(btrim(titel)) between 1 and 120),
  text             text not null default '' check (length(text) <= 10000),
  bedingung        text not null default 'immer'
    check (bedingung in ('immer', 'befristet', 'unbefristet', 'teilzeit', 'geringfuegig', 'zulage')),
  unique (vorlage_id, reihenfolge),
  foreign key (vorlage_id, organisation_id) references public.vertragsvorlage (id, organisation_id)
);
create index on public.vertragsabschnitt (vorlage_id, organisation_id);

-- Lesen: nur das Büro (Gruppe zentrale). Schreiben nur über die Funktionen unten.
alter table public.vertragsvorlage enable row level security;
alter table public.vertragsabschnitt enable row level security;
create policy buero_lesen on public.vertragsvorlage for select to authenticated
  using (organisation_id = (select app.organisation_id()) and (select app.ist_buero()));
create policy buero_lesen on public.vertragsabschnitt for select to authenticated
  using (organisation_id = (select app.organisation_id()) and (select app.ist_buero()));

create trigger nur_ueber_funktionen before insert or update on public.vertragsvorlage
  for each row execute function app.nur_ueber_funktionen();
create trigger nur_ueber_funktionen before insert or update on public.vertragsabschnitt
  for each row execute function app.nur_ueber_funktionen();
create trigger loeschen_verboten before delete on public.vertragsvorlage
  for each row execute function app.loeschen_verboten();
create trigger loeschen_verboten before delete on public.vertragsabschnitt
  for each row execute function app.loeschen_verboten();
create trigger audit_vertragsvorlage after insert or update or delete on public.vertragsvorlage
  for each row execute function app.audit();
create trigger audit_vertragsabschnitt after insert or update or delete on public.vertragsabschnitt
  for each row execute function app.audit();

-- ---------------------------------------------------------------------
-- Platzhalter
-- ---------------------------------------------------------------------
create or replace function app.vertrag_platzhalter() returns text[]
language sql immutable set search_path = '' as $$
  select array['anrede', 'vorname', 'nachname', 'geburtsdatum', 'adresse', 'arbeitgeber', 'arbeitgeber_adresse',
    'arbeitsort', 'funktion', 'taetigkeit', 'eintritt', 'probezeit', 'befristet_bis', 'wochenstunden',
    'arbeitstage', 'beschaeftigungsart', 'brutto', 'zulagen', 'sonderzahlungen']
$$;

-- Vorschlag bei häufigen Verwechslungen („{{gehalt}}“ → „{{brutto}}“)
create or replace function app.vertrag_platzhalter_vorschlag(p_name text) returns text
language sql immutable set search_path = '' as $$
  select case lower(p_name)
    when 'gehalt' then 'brutto' when 'lohn' then 'brutto' when 'entgelt' then 'brutto' when 'bruttogehalt' then 'brutto'
    when 'beginn' then 'eintritt' when 'dienstantritt' then 'eintritt' when 'start' then 'eintritt' when 'eintrittsdatum' then 'eintritt'
    when 'stunden' then 'wochenstunden' when 'arbeitszeit' then 'wochenstunden'
    when 'ende' then 'befristet_bis' when 'befristung' then 'befristet_bis' when 'befristungsende' then 'befristet_bis'
    when 'firma' then 'arbeitgeber' when 'gesellschaft' then 'arbeitgeber' when 'gmbh' then 'arbeitgeber'
    when 'standort' then 'arbeitsort' when 'studio' then 'arbeitsort' when 'dienstort' then 'arbeitsort'
    when 'name' then 'nachname' when 'familienname' then 'nachname'
    when 'tage' then 'arbeitstage' when 'arbeitstage_woche' then 'arbeitstage'
    when 'zulage' then 'zulagen' when 'sonderzahlung' then 'sonderzahlungen'
    when 'geburtstag' then 'geburtsdatum' when 'anschrift' then 'adresse' when 'wohnort' then 'adresse'
    when 'position' then 'funktion' when 'stelle' then 'funktion'
    else null end
$$;

-- Prüft einen Text; wirft eine verständliche Meldung, wenn ein Platzhalter nicht stimmt
create or replace function app.vertrag_text_pruefen(p_text text) returns void
language plpgsql immutable set search_path = '' as $$
declare
  v_treffer text[];
  v_name text;
  v_vorschlag text;
  v_ohne text;
begin
  for v_treffer in select regexp_matches(coalesce(p_text, ''), '\{\{([^{}]*)\}\}', 'g') loop
    v_name := btrim(v_treffer[1]);
    if not (v_name = any (app.vertrag_platzhalter())) then
      v_vorschlag := app.vertrag_platzhalter_vorschlag(v_name);
      raise exception '{{%}} gibt es nicht.%', v_name,
        case when v_vorschlag is not null then ' Meintest du {{' || v_vorschlag || '}}?' else '' end;
    end if;
  end loop;
  v_ohne := regexp_replace(coalesce(p_text, ''), '\{\{[^{}]*\}\}', '', 'g');
  if position('{{' in v_ohne) > 0 or position('}}' in v_ohne) > 0 then
    raise exception 'Ein Platzhalter ist nicht richtig geschrieben. Bitte so schreiben: {{vorname}}';
  end if;
end $$;

-- ---------------------------------------------------------------------
-- Speichern (immer neue Fassung) und Ein-/Ausschalten
-- ---------------------------------------------------------------------
create or replace function public.vertragsvorlage_speichern(
  p_vorlage_id uuid, p_name text, p_funktion_id uuid, p_gesellschaft_id uuid, p_abschnitte jsonb
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_org uuid := app.organisation_id();
  v_alt public.vertragsvorlage%rowtype;
  v_neu uuid;
  v_abschnitt jsonb;
  v_nr int := 0;
  v_titel text;
  v_text text;
  v_bedingung text;
begin
  if v_org is null or not (app.ist_buero() or app.darf_verwalten()) then
    raise exception 'Vertragsvorlagen pflegt nur das Büro.';
  end if;
  if p_name is null or length(btrim(p_name)) = 0 then
    raise exception 'Bitte einen Namen für die Vorlage eingeben.';
  end if;
  if length(btrim(p_name)) > 120 then
    raise exception 'Der Name ist zu lang (höchstens 120 Zeichen).';
  end if;
  if p_funktion_id is not null and not exists (select 1 from public.funktion where id = p_funktion_id and organisation_id = v_org) then
    raise exception 'Diese Funktion gibt es nicht.';
  end if;
  if p_gesellschaft_id is not null and not exists (select 1 from public.gesellschaft where id = p_gesellschaft_id and organisation_id = v_org) then
    raise exception 'Diese GmbH gibt es nicht.';
  end if;
  if p_abschnitte is null or jsonb_typeof(p_abschnitte) <> 'array' or jsonb_array_length(p_abschnitte) = 0 then
    raise exception 'Die Vorlage braucht mindestens einen Abschnitt.';
  end if;
  if jsonb_array_length(p_abschnitte) > 60 then
    raise exception 'Zu viele Abschnitte (höchstens 60).';
  end if;

  if p_vorlage_id is not null then
    select * into v_alt from public.vertragsvorlage where id = p_vorlage_id and organisation_id = v_org for update;
    if not found then
      raise exception 'Diese Vorlage gibt es nicht.';
    end if;
    if v_alt.ersetzt_durch is not null then
      raise exception 'Diese Vorlage wurde inzwischen geändert. Bitte die Seite neu laden.';
    end if;
  end if;

  -- Neue Fassung zuerst ausgeschaltet anlegen, damit der Geltungsbereich nicht doppelt belegt ist
  insert into public.vertragsvorlage (organisation_id, name, funktion_id, gesellschaft_id, aktiv)
  values (v_org, btrim(p_name), p_funktion_id, p_gesellschaft_id, false)
  returning id into v_neu;

  for v_abschnitt in select value from jsonb_array_elements(p_abschnitte) loop
    v_nr := v_nr + 1;
    if jsonb_typeof(v_abschnitt) <> 'object' then
      raise exception 'Abschnitt %: ungültige Angabe.', v_nr;
    end if;
    v_titel := btrim(coalesce(v_abschnitt ->> 'titel', ''));
    v_text := coalesce(v_abschnitt ->> 'text', '');
    v_bedingung := coalesce(nullif(v_abschnitt ->> 'bedingung', ''), 'immer');
    if v_titel = '' then
      raise exception 'Abschnitt %: Bitte einen Titel eingeben.', v_nr;
    end if;
    if length(v_titel) > 120 then
      raise exception 'Abschnitt %: Der Titel ist zu lang (höchstens 120 Zeichen).', v_nr;
    end if;
    if length(v_text) > 10000 then
      raise exception 'Abschnitt %: Der Text ist zu lang (höchstens 10.000 Zeichen).', v_nr;
    end if;
    if v_bedingung not in ('immer', 'befristet', 'unbefristet', 'teilzeit', 'geringfuegig', 'zulage') then
      raise exception 'Abschnitt %: Diese Bedingung gibt es nicht.', v_nr;
    end if;
    begin
      perform app.vertrag_text_pruefen(v_titel);
      perform app.vertrag_text_pruefen(v_text);
    exception when raise_exception then
      raise exception 'Abschnitt % („%“): %', v_nr, v_titel, sqlerrm;
    end;
    insert into public.vertragsabschnitt (vorlage_id, organisation_id, reihenfolge, titel, text, bedingung)
    values (v_neu, v_org, v_nr, v_titel, v_text, v_bedingung);
  end loop;

  if p_vorlage_id is not null then
    update public.vertragsvorlage set ersetzt_durch = v_neu where id = p_vorlage_id;
  end if;

  begin
    update public.vertragsvorlage set aktiv = coalesce(v_alt.aktiv, true) where id = v_neu;
  exception when unique_violation then
    raise exception 'Für diesen Bereich gibt es schon eine Vorlage. Bitte die bestehende Vorlage ändern oder zuerst ausschalten.';
  end;
  return v_neu;
end $$;

create or replace function public.vertragsvorlage_aktiv_setzen(p_vorlage_id uuid, p_aktiv boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_org uuid := app.organisation_id();
  v_vorlage public.vertragsvorlage%rowtype;
begin
  if v_org is null or not (app.ist_buero() or app.darf_verwalten()) then
    raise exception 'Vertragsvorlagen pflegt nur das Büro.';
  end if;
  if p_aktiv is null then
    raise exception 'Bitte ein- oder ausschalten.';
  end if;
  select * into v_vorlage from public.vertragsvorlage where id = p_vorlage_id and organisation_id = v_org for update;
  if not found then
    raise exception 'Diese Vorlage gibt es nicht.';
  end if;
  if v_vorlage.ersetzt_durch is not null then
    raise exception 'Diese Vorlage wurde inzwischen geändert. Bitte die Seite neu laden.';
  end if;
  begin
    update public.vertragsvorlage set aktiv = p_aktiv where id = p_vorlage_id;
  exception when unique_violation then
    raise exception 'Für diesen Bereich gibt es schon eine eingeschaltete Vorlage. Bitte diese zuerst ausschalten.';
  end;
end $$;

-- ---------------------------------------------------------------------
-- Welche Vorlage gilt für ein Dienstverhältnis? Die genaueste aktive:
-- Funktion und GmbH, dann Funktion, dann GmbH, dann Firma.
-- ---------------------------------------------------------------------
create or replace function app.vertragsvorlage_fuer(p_dv uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select v.id
  from public.dienstverhaeltnis d
  join public.vertragsvorlage v on v.organisation_id = d.organisation_id
  where d.id = p_dv
    and v.aktiv and v.ersetzt_durch is null
    and (v.funktion_id is null or v.funktion_id = d.funktion_id)
    and (v.gesellschaft_id is null or v.gesellschaft_id = d.gesellschaft_id)
  order by (v.funktion_id is not null) desc, (v.gesellschaft_id is not null) desc
  limit 1
$$;

revoke execute on function app.vertrag_platzhalter(), app.vertrag_platzhalter_vorschlag(text), app.vertrag_text_pruefen(text),
  app.vertragsvorlage_fuer(uuid) from public, anon;
grant execute on function app.vertrag_platzhalter(), app.vertrag_platzhalter_vorschlag(text), app.vertrag_text_pruefen(text),
  app.vertragsvorlage_fuer(uuid) to authenticated;
revoke execute on function public.vertragsvorlage_speichern(uuid, text, uuid, uuid, jsonb),
  public.vertragsvorlage_aktiv_setzen(uuid, boolean) from public, anon;
grant execute on function public.vertragsvorlage_speichern(uuid, text, uuid, uuid, jsonb),
  public.vertragsvorlage_aktiv_setzen(uuid, boolean) to authenticated;
