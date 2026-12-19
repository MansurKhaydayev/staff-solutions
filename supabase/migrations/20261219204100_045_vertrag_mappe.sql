-- Dienstvertrag, Teil 3: Vertrag in der Mappe (nach dem Dienstzettel), Arbeitgeber-Unterschrift,
-- Neu-Anfordern und Vermerke für beide Dokumente, Wahl der Übergabe, offene Punkte.

-- ---------------------------------------------------------------------
-- 1. Einstellung: ab welchem Dienstantritt der Vertrag in die Mappe kommt
--    (wer schon vorher da war, bekommt keinen neuen Vertrag vorgelegt)
-- ---------------------------------------------------------------------
alter table public.organisation add column vertrag_ab date;

create or replace function app.vertrag_ab_setzen() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.vertrag_in_mappe and new.vertrag_ab is null
     and (tg_op = 'INSERT' or not coalesce(old.vertrag_in_mappe, false)) then
    new.vertrag_ab := app.heute_wien();
  end if;
  return new;
end $$;
create trigger vertrag_ab before insert or update of vertrag_in_mappe on public.organisation
  for each row execute function app.vertrag_ab_setzen();

create or replace function app.vertrag_in_mappe_fuer(p_dv uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select o.vertrag_in_mappe and d.eintritt >= coalesce(o.vertrag_ab, '-infinity'::date)
    from public.dienstverhaeltnis d join public.organisation o on o.id = d.organisation_id where d.id = p_dv), false)
$$;

-- Welche Vorlage-Fassung ein Vertrag hatte (Beweissicherung)
alter table public.dokument add column vertragsvorlage_id uuid;
alter table public.dokument add constraint dokument_vertragsvorlage_fk
  foreign key (vertragsvorlage_id, organisation_id) references public.vertragsvorlage (id, organisation_id);
create index on public.dokument (vertragsvorlage_id, organisation_id);

create or replace function app.aktueller_dienstvertrag(p_dv uuid) returns public.dokument
language sql stable security definer set search_path = '' as $$
  select x.* from public.dokument x
  where x.dienstverhaeltnis_id = p_dv and x.typ = 'dienstvertrag' and x.ersetzt_durch is null
    and x.neu_angefordert_am is null and x.status in ('unterschrieben', 'abgeschlossen')
  order by x.created_at desc limit 1
$$;

-- ---------------------------------------------------------------------
-- 2. Wahl der Übergabe („Wie möchtest du deine Unterlagen erhalten?“)
-- ---------------------------------------------------------------------
create table public.unterlagen_uebergabe (
  id                    uuid primary key default gen_random_uuid(),
  organisation_id       uuid not null references public.organisation(id),
  dienstverhaeltnis_id  uuid not null,
  art                   text not null check (art in ('ausdruck', 'email')),
  erfasst_von           uuid default auth.uid(),
  erfasst_am            timestamptz not null default now(),
  foreign key (dienstverhaeltnis_id, organisation_id) references public.dienstverhaeltnis (id, organisation_id)
);
create index on public.unterlagen_uebergabe (dienstverhaeltnis_id, organisation_id, erfasst_am desc);
alter table public.unterlagen_uebergabe enable row level security;
create policy buero_lesen on public.unterlagen_uebergabe for select to authenticated
  using (organisation_id = (select app.organisation_id()) and (select app.ist_buero()));
create trigger nur_ueber_funktionen before insert or update on public.unterlagen_uebergabe
  for each row execute function app.nur_ueber_funktionen();
create trigger loeschen_verboten before delete on public.unterlagen_uebergabe
  for each row execute function app.loeschen_verboten();
create trigger audit_unterlagen_uebergabe after insert or update or delete on public.unterlagen_uebergabe
  for each row execute function app.audit();

create or replace function public.uebergabe_festhalten(p_dienstverhaeltnis_id uuid, p_art text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_dv public.dienstverhaeltnis%rowtype;
begin
  select * into v_dv from public.dienstverhaeltnis where id = p_dienstverhaeltnis_id and organisation_id = app.organisation_id();
  if v_dv.id is null or not app.in_reichweite(v_dv.id)
     or not (app.ist_buero() or (app.ist_leitung() and app.sieht('dokumente', v_dv.heimstandort_id))) then
    raise exception 'Keine Berechtigung für diese Mappe.';
  end if;
  if coalesce(p_art, '') not in ('ausdruck', 'email') then
    raise exception 'Bitte Ausdruck oder E-Mail wählen.';
  end if;
  insert into public.unterlagen_uebergabe (organisation_id, dienstverhaeltnis_id, art)
  values (v_dv.organisation_id, v_dv.id, p_art);
end $$;

-- ---------------------------------------------------------------------
-- 3. Mappe: Schritt „dienstvertrag“ direkt nach dem Dienstzettel
-- ---------------------------------------------------------------------
create or replace function public.mappe_inhalt(p_dienstverhaeltnis_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_dv     public.dienstverhaeltnis%rowtype;
  v_dz     public.dokument%rowtype;
  v_inhalt jsonb;
  v_schritte jsonb := '[]';
  v_frueh  date;
  o        record;
begin
  select * into v_dv from public.dienstverhaeltnis where id = p_dienstverhaeltnis_id and organisation_id = app.organisation_id();
  if v_dv.id is null or not app.in_reichweite(v_dv.id)
     or not (app.ist_buero() or (app.ist_leitung() and app.sieht('dokumente', v_dv.heimstandort_id))) then
    raise exception 'Keine Berechtigung für diese Mappe.';
  end if;
  if not app.dv_aktiv(v_dv.id) then
    raise exception 'Diese Person ist nicht mehr beschäftigt. Die Mappe ist geschlossen.';
  end if;

  v_dz := app.aktueller_dienstzettel(v_dv.id);
  if v_dz.id is not null then
    v_schritte := v_schritte || jsonb_build_object('art', 'dienstzettel', 'status', v_dz.status, 'dokument_id', v_dz.id,
      'papier', v_dz.papier, 'fassung', v_dz.inhalt_hash);
  else
    v_inhalt := app.dienstzettel_inhalt(v_dv.id);
    v_schritte := v_schritte || jsonb_build_object('art', 'dienstzettel', 'status', 'offen',
      'fassung', app.fassung(v_inhalt), 'inhalt', v_inhalt);
  end if;

  -- Dienstvertrag (nur wenn die Firma ihn eingeschaltet hat und eine Vorlage passt)
  v_dz := app.aktueller_dienstvertrag(v_dv.id);
  if v_dz.id is not null then
    v_schritte := v_schritte || jsonb_build_object('art', 'dienstvertrag', 'status', v_dz.status, 'dokument_id', v_dz.id,
      'papier', v_dz.papier, 'fassung', v_dz.inhalt_hash);
  elsif app.vertrag_in_mappe_fuer(v_dv.id) then
    v_inhalt := app.dienstvertrag_inhalt(v_dv.id);
    if v_inhalt is not null then
      v_schritte := v_schritte || jsonb_build_object('art', 'dienstvertrag', 'status', 'offen',
        'fassung', app.fassung(v_inhalt), 'inhalt', v_inhalt);
    end if;
  end if;

  for o in select * from public.onboarding_stand(v_dv.id) loop
    if o.status = 'fehlt' then
      v_inhalt := app.onboarding_inhalt(v_dv.id, o.unterlage_id);
      v_schritte := v_schritte || jsonb_build_object('art', 'onboarding', 'unterlage_id', o.unterlage_id, 'status', 'offen',
        'pflicht', o.pflicht, 'fassung', app.fassung(v_inhalt), 'inhalt', v_inhalt);
    else
      v_schritte := v_schritte || jsonb_build_object('art', 'onboarding', 'unterlage_id', o.unterlage_id,
        'status', case when o.status = 'erledigt' then 'abgeschlossen' else 'abgelehnt' end,
        'dokument_id', o.dokument_id, 'titel', o.bezeichnung,
        'fassung', (select x.inhalt_hash from public.dokument x where x.id = o.dokument_id));
    end if;
  end loop;

  v_frueh := app.fruehester_dienstantritt(v_dv.organisation_id, app.jetzt_wien());
  return jsonb_build_object(
    'dienstverhaeltnis_id', v_dv.id,
    'organisation_id', v_dv.organisation_id,
    'ort', app.unterschrift_ort(v_dv.id),
    'name', (select m.vorname || ' ' || m.nachname from public.mitarbeiter m where m.id = v_dv.mitarbeiter_id),
    'eintritt', v_dv.eintritt,
    'frist', jsonb_build_object('fruehester', v_frueh,
      'verletzt', v_dv.eintritt < v_frueh and v_dv.dringend_grund is null
        and not exists (select 1 from public.dokument x where x.dienstverhaeltnis_id = v_dv.id and x.typ = 'dienstzettel'),
      'dringend_grund', v_dv.dringend_grund),
    'uebergabe', (select u.art from public.unterlagen_uebergabe u where u.dienstverhaeltnis_id = v_dv.id
                  order by u.erfasst_am desc, u.id desc limit 1),
    'schritte', v_schritte);
end $$;

-- ---------------------------------------------------------------------
-- 4. Ablage der Mitarbeiter-Unterschrift (über die Edge Function)
-- ---------------------------------------------------------------------
create or replace function public.mappe_ablegen(p_user uuid, p_dienstverhaeltnis_id uuid, p_art text, p_unterlage_id uuid,
  p_fassung text, p_ergebnis text, p_pdf_pfad text, p_pdf_hash text, p_png_pfad text, p_png_hash text,
  p_dringend_grund text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_vorhanden uuid;
  v_mappe  jsonb;
  v_schritt jsonb;
  v_dv     public.dienstverhaeltnis%rowtype;
  v_org    text;
  v_kat    text := case when p_art in ('dienstzettel', 'dienstvertrag') then 'vereinbarung' else 'onboarding' end;
  v_obj    record;
  v_neu    uuid;
  v_frueh  date;
  v_fehlt  text;
begin
  -- Ab hier handelt die Person, deren Zugang die Edge Function geprüft hat
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);

  if p_art not in ('dienstzettel', 'dienstvertrag', 'onboarding') then raise exception 'Unbekannte Unterlage.'; end if;
  -- Gleichzeitiges Absenden (zwei Geräte, Wiederholung) nacheinander abarbeiten
  perform 1 from public.dienstverhaeltnis where id = p_dienstverhaeltnis_id for update;
  if p_art = 'dienstvertrag' and p_ergebnis is distinct from 'unterschrieben' then
    raise exception 'Den Vertrag kann man nicht ablehnen.';
  end if;
  if p_ergebnis not in ('unterschrieben', 'abgelehnt') or (p_art = 'dienstzettel' and p_ergebnis <> 'unterschrieben') then
    raise exception 'Der Dienstzettel kann nicht abgelehnt werden.';
  end if;

  -- Doppelt abgeschickt? Dann dasselbe Dokument liefern.
  select x.id into v_vorhanden from public.dokument x
  where x.dienstverhaeltnis_id = p_dienstverhaeltnis_id and x.inhalt_hash = p_fassung
    and x.neu_angefordert_am is null and x.ersetzt_durch is null
    and ((p_art in ('dienstzettel', 'dienstvertrag') and x.typ = p_art) or x.onboarding_unterlage_id = p_unterlage_id);
  if v_vorhanden is not null then return v_vorhanden; end if;

  v_mappe := public.mappe_inhalt(p_dienstverhaeltnis_id);  -- prüft auch die Rechte
  select s.value into v_schritt from jsonb_array_elements(v_mappe -> 'schritte') as s
  where s.value ->> 'art' = p_art and (p_art <> 'onboarding' or s.value ->> 'unterlage_id' = p_unterlage_id::text);
  if v_schritt is null then raise exception 'Diese Unterlage gehört nicht zu dieser Person.'; end if;
  if v_schritt ->> 'status' <> 'offen' then raise exception 'Diese Unterlage ist schon erledigt.'; end if;
  if v_schritt ->> 'fassung' is distinct from p_fassung then
    raise exception 'Die Daten wurden geändert. Bitte die Mappe neu öffnen.';
  end if;

  select * into v_dv from public.dienstverhaeltnis where id = p_dienstverhaeltnis_id;
  v_org := v_dv.organisation_id::text;

  if p_art = 'dienstvertrag' then
    if (app.aktueller_dienstzettel(v_dv.id)).id is null then
      raise exception 'Bitte zuerst den Dienstzettel unterschreiben.';
    end if;
    select string_agg(app.vertrag_platzhalter_bezeichnung(f), ', ') into v_fehlt
    from jsonb_array_elements_text(v_schritt -> 'inhalt' -> 'fehlend') f;
    if v_fehlt is not null then
      raise exception 'Im Vertrag fehlt: %. Bitte zuerst ergänzen.', v_fehlt;
    end if;
  end if;

  -- Fristregel bei der ersten Unterschrift des Dienstzettels
  if p_art = 'dienstzettel' and v_dv.dringend_grund is null
     and not exists (select 1 from public.dokument x where x.dienstverhaeltnis_id = v_dv.id and x.typ = 'dienstzettel') then
    v_frueh := app.fruehester_dienstantritt(v_dv.organisation_id, app.jetzt_wien());
    if v_dv.eintritt < v_frueh then
      if coalesce(trim(p_dringend_grund), '') = '' then raise exception 'FRIST: %', app.frist_meldung(v_frueh); end if;
      update public.dienstverhaeltnis set dringend_grund = trim(p_dringend_grund), dringend_von = p_user, dringend_am = now()
      where id = v_dv.id;
    end if;
  end if;

  -- Dateien liegen im Speicher, am richtigen Ort
  if (storage.foldername(p_pdf_pfad))[1] <> v_org or (storage.foldername(p_pdf_pfad))[2] <> v_dv.id::text
     or (storage.foldername(p_pdf_pfad))[3] <> v_kat or coalesce(p_pdf_hash, '') !~ '^[0-9a-f]{64}$' then
    raise exception 'Der Ablageort des PDF passt nicht.';
  end if;
  select o.metadata into v_obj from storage.objects o where o.bucket_id = 'personalakte' and o.name = p_pdf_pfad;
  if v_obj is null then raise exception 'PDF nicht gefunden.'; end if;
  if p_ergebnis = 'unterschrieben' then
    if (storage.foldername(p_png_pfad))[1] <> v_org or (storage.foldername(p_png_pfad))[2] <> v_dv.id::text
       or (storage.foldername(p_png_pfad))[3] <> 'unterschrift' or coalesce(p_png_hash, '') !~ '^[0-9a-f]{64}$'
       or not exists (select 1 from storage.objects o where o.bucket_id = 'personalakte' and o.name = p_png_pfad) then
      raise exception 'Die Unterschrift wurde nicht gefunden.';
    end if;
  end if;

  insert into public.dokument (organisation_id, dienstverhaeltnis_id, typ, kategorie, bezeichnung, status,
    onboarding_unterlage_id, onboarding_ergebnis, datei_pfad, datei_hash, datei_typ, datei_groesse,
    hochgeladen_am, hochgeladen_von, inhalt, inhalt_hash, vertragsvorlage_id)
  values (v_dv.organisation_id, v_dv.id, p_art, v_kat,
    case p_art when 'dienstzettel' then 'Dienstzettel' when 'dienstvertrag' then 'Dienstvertrag'
      else v_schritt -> 'inhalt' ->> 'titel' end,
    case when p_art in ('dienstzettel', 'dienstvertrag') then 'unterschrieben' when p_ergebnis = 'abgelehnt' then 'abgelehnt'
      else 'abgeschlossen' end,
    p_unterlage_id, case when p_art = 'onboarding' then p_ergebnis end,
    p_pdf_pfad, p_pdf_hash, 'application/pdf', (v_obj.metadata ->> 'size')::int, now(), p_user,
    v_schritt -> 'inhalt', p_fassung,
    case when p_art = 'dienstvertrag' then (v_schritt -> 'inhalt' ->> 'vorlage_id')::uuid end)
  returning id into v_neu;

  if p_ergebnis = 'unterschrieben' then
    insert into public.unterschrift (organisation_id, dokument_id, rolle, user_id, name, datei_hash, datei_pfad, ort)
    select v_dv.organisation_id, v_neu, 'mitarbeiter', p_user, m.vorname || ' ' || m.nachname, p_png_hash, p_png_pfad,
           app.unterschrift_ort(v_dv.id)
    from public.mitarbeiter m where m.id = v_dv.mitarbeiter_id;
  end if;

  -- Frühere, zum Neu-Unterschreiben angeforderte Fassung wird ersetzt
  if p_art in ('dienstzettel', 'dienstvertrag') then
    update public.dokument set ersetzt_durch = v_neu, ersetzt_am = now()
    where dienstverhaeltnis_id = v_dv.id and typ = p_art and id <> v_neu and ersetzt_durch is null
      and neu_angefordert_am is not null;
  end if;

  perform app.onboarding_nach_ablage(v_neu);
  return v_neu;
end $$;

-- ---------------------------------------------------------------------
-- 5. Arbeitgeber-Unterschrift für Dienstzettel und Dienstvertrag
-- ---------------------------------------------------------------------
create or replace function app.dokument_name(p_typ text) returns text
language sql immutable set search_path = '' as $$
  select case p_typ when 'dienstvertrag' then 'Vertrag' else 'Dienstzettel' end
$$;

create or replace function app.dienstzettel_fuer_arbeitgeber(p_dokument_id uuid) returns public.dokument
language plpgsql stable security definer set search_path = '' as $$
declare v public.dokument%rowtype;
begin
  if not app.darf_arbeitgeber_unterschreiben() then
    raise exception 'Keine Berechtigung: Arbeitgeber-Unterschriften sind dir nicht freigegeben.';
  end if;
  select * into v from public.dokument where id = p_dokument_id and organisation_id = app.organisation_id()
    and typ in ('dienstzettel', 'dienstvertrag');
  if v.id is null then raise exception 'Das Dokument wurde nicht gefunden.'; end if;
  if v.neu_angefordert_am is not null then
    raise exception 'Dieser % wird neu erstellt und kann nicht mehr unterschrieben werden.', app.dokument_name(v.typ);
  end if;
  return v;
end $$;

-- Neue Liste mit Dokumenttyp (die alte arbeitgeber_offen bleibt für ältere App-Stände unverändert)
create or replace function public.arbeitgeber_offen_liste()
returns table(dokument_id uuid, dienstverhaeltnis_id uuid, typ text, vorname text, nachname text, arbeitsort text,
  eintritt date, unterschrieben_am timestamptz, dringend_grund text, pdf_pfad text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not app.darf_arbeitgeber_unterschreiben() then
    raise exception 'Keine Berechtigung: Arbeitgeber-Unterschriften sind dir nicht freigegeben.';
  end if;
  return query
    select x.id, d.id, x.typ, m.vorname, m.nachname, coalesce(s.vertragsbezeichnung, s.name), d.eintritt,
           x.hochgeladen_am, d.dringend_grund, x.datei_pfad
    from public.dokument x
    join public.dienstverhaeltnis d on d.id = x.dienstverhaeltnis_id
    join public.mitarbeiter m on m.id = d.mitarbeiter_id
    join public.standort s on s.id = d.heimstandort_id
    where x.organisation_id = app.organisation_id() and x.typ in ('dienstzettel', 'dienstvertrag')
      and x.status = 'unterschrieben' and x.ersetzt_durch is null and x.neu_angefordert_am is null
    -- Vertrag direkt nach dem Dienstzettel derselben Person
    order by (d.dringend_grund is null), d.eintritt, m.nachname, m.vorname, d.id, (x.typ = 'dienstvertrag');
end $$;

create or replace function public.arbeitgeber_inhalt(p_dokument_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v public.dokument%rowtype := app.dienstzettel_fuer_arbeitgeber(p_dokument_id);
  u public.unterschrift%rowtype;
  w public.dokument%rowtype;
  v_felder text[];
begin
  -- Schon gegengezeichnet? Dann das fertige Dokument nennen (erneutes Absenden nach Netzfehler)
  if v.ersetzt_durch is not null then
    select * into w from public.dokument where id = v.ersetzt_durch;
    if w.status = 'abgeschlossen' and w.neu_angefordert_am is null and w.inhalt_hash = v.inhalt_hash then
      return jsonb_build_object('erledigt', true, 'dokument_id', w.id, 'fassung', w.inhalt_hash, 'typ', v.typ);
    end if;
  end if;
  if v.status <> 'unterschrieben' or v.ersetzt_durch is not null then
    raise exception 'Dieser % ist schon fertig unterschrieben.', app.dokument_name(v.typ);
  end if;
  select * into u from public.unterschrift where dokument_id = v.id and rolle = 'mitarbeiter' order by zeitpunkt limit 1;
  -- Nur ein Hinweis: Ein Fehler beim Vergleichen darf das Unterschreiben nicht verhindern
  begin
    if v.typ = 'dienstvertrag' then
      v_felder := case when app.fassung(app.dienstvertrag_inhalt(v.dienstverhaeltnis_id)) is distinct from v.inhalt_hash
                       then array['Vertragsinhalt'] else '{}'::text[] end;
    else
      v_felder := app.dienstzettel_aenderungen(v.id);
    end if;
  exception when others then
    v_felder := array[case when v.typ = 'dienstvertrag' then 'Vertragsinhalt' else 'Dienstzettel-Inhalt' end];
  end;
  return jsonb_build_object(
    'dokument_id', v.id,
    'typ', v.typ,
    'organisation_id', v.organisation_id,
    'dienstverhaeltnis_id', v.dienstverhaeltnis_id,
    'fassung', v.inhalt_hash,
    'inhalt', v.inhalt,
    'mitarbeiter', jsonb_build_object('png_pfad', u.datei_pfad, 'ort', u.ort, 'datum', u.zeitpunkt),
    'arbeitgeber_ort', (select g.ort from public.dienstverhaeltnis d join public.gesellschaft g on g.id = d.gesellschaft_id
                        where d.id = v.dienstverhaeltnis_id),
    'geaendert', cardinality(v_felder) > 0,
    'geaenderte_felder', to_jsonb(v_felder));
end $$;

create or replace function public.arbeitgeber_ablegen(p_user uuid, p_dokument_id uuid, p_fassung text, p_pdf_pfad text,
  p_pdf_hash text, p_png_pfad text, p_png_hash text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v      public.dokument%rowtype;
  v_org  text;
  v_obj  record;
  v_neu  uuid;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  v := app.dienstzettel_fuer_arbeitgeber(p_dokument_id);  -- Recht, Organisation, nicht neu angefordert
  -- Zeile sperren und frisch lesen: „neu unterschreiben lassen“ kann gleichzeitig kommen
  select * into v from public.dokument where id = v.id for update;
  if v.neu_angefordert_am is not null then
    raise exception 'Dieser % wird neu erstellt und kann nicht mehr unterschrieben werden.', app.dokument_name(v.typ);
  end if;

  -- Doppelt abgeschickt? Dann das fertige Dokument liefern.
  if v.ersetzt_durch is not null then
    select x.id into v_neu from public.dokument x
    where x.id = v.ersetzt_durch and x.status = 'abgeschlossen' and x.inhalt_hash = p_fassung;
    if v_neu is not null then return v_neu; end if;
  end if;
  if v.status <> 'unterschrieben' or v.ersetzt_durch is not null then
    raise exception 'Dieser % ist schon fertig unterschrieben.', app.dokument_name(v.typ);
  end if;
  if v.inhalt_hash is distinct from p_fassung then
    raise exception 'Die Daten wurden geändert. Bitte die Liste neu öffnen.';
  end if;

  v_org := v.organisation_id::text;
  if (storage.foldername(p_pdf_pfad))[1] <> v_org or (storage.foldername(p_pdf_pfad))[2] <> v.dienstverhaeltnis_id::text
     or (storage.foldername(p_pdf_pfad))[3] <> 'vereinbarung' or coalesce(p_pdf_hash, '') !~ '^[0-9a-f]{64}$' then
    raise exception 'Der Ablageort des PDF passt nicht.';
  end if;
  select o.metadata into v_obj from storage.objects o where o.bucket_id = 'personalakte' and o.name = p_pdf_pfad;
  if v_obj is null then raise exception 'PDF nicht gefunden.'; end if;
  if (storage.foldername(p_png_pfad))[1] <> v_org or (storage.foldername(p_png_pfad))[2] <> v.dienstverhaeltnis_id::text
     or (storage.foldername(p_png_pfad))[3] <> 'unterschrift' or coalesce(p_png_hash, '') !~ '^[0-9a-f]{64}$'
     or not exists (select 1 from storage.objects o where o.bucket_id = 'personalakte' and o.name = p_png_pfad) then
    raise exception 'Die Unterschrift wurde nicht gefunden.';
  end if;

  insert into public.dokument (organisation_id, dienstverhaeltnis_id, typ, kategorie, bezeichnung, status,
    datei_pfad, datei_hash, datei_typ, datei_groesse, hochgeladen_am, hochgeladen_von, inhalt, inhalt_hash, vertragsvorlage_id)
  values (v.organisation_id, v.dienstverhaeltnis_id, v.typ, 'vereinbarung', v.bezeichnung, 'abgeschlossen',
    p_pdf_pfad, p_pdf_hash, 'application/pdf', (v_obj.metadata ->> 'size')::int, now(), p_user, v.inhalt, v.inhalt_hash,
    v.vertragsvorlage_id)
  returning id into v_neu;

  -- Mitarbeiter-Unterschrift auf das fertige Dokument übernehmen (das Original bleibt am ersten Dokument)
  insert into public.unterschrift (organisation_id, dokument_id, rolle, user_id, name, datei_hash, datei_pfad, ort, zeitpunkt)
  select u.organisation_id, v_neu, u.rolle, u.user_id, u.name, u.datei_hash, u.datei_pfad, u.ort, u.zeitpunkt
  from public.unterschrift u
  where u.id = (select x.id from public.unterschrift x where x.dokument_id = v.id and x.rolle = 'mitarbeiter'
                order by x.zeitpunkt limit 1);

  insert into public.unterschrift (organisation_id, dokument_id, rolle, user_id, name, datei_hash, datei_pfad, ort)
  select v.organisation_id, v_neu, 'arbeitgeber', p_user, coalesce(au.email, 'Arbeitgeber'), p_png_hash, p_png_pfad, g.ort
  from public.dienstverhaeltnis d
  join public.gesellschaft g on g.id = d.gesellschaft_id
  left join auth.users au on au.id = p_user
  where d.id = v.dienstverhaeltnis_id;

  update public.dokument set ersetzt_durch = v_neu, ersetzt_am = now() where id = v.id;
  return v_neu;
end $$;

-- ---------------------------------------------------------------------
-- 6. Neu unterschreiben lassen und Vermerke
-- ---------------------------------------------------------------------
create or replace function public.dienstzettel_neu_anfordern(p_dokument_id uuid, p_grund text) returns void
language plpgsql security definer set search_path = '' as $$
declare v public.dokument%rowtype;
begin
  if not app.ist_buero() then raise exception 'Neu unterschreiben lassen kann nur das Personalbüro.'; end if;
  if coalesce(trim(p_grund), '') = '' then raise exception 'Bitte einen Grund angeben.'; end if;
  select * into v from public.dokument where id = p_dokument_id and organisation_id = app.organisation_id()
    and typ in ('dienstzettel', 'dienstvertrag') for update;
  if v.id is null then raise exception 'Das Dokument wurde nicht gefunden.'; end if;
  if v.ersetzt_durch is not null or v.neu_angefordert_am is not null then
    raise exception 'Dieser % ist nicht mehr gültig.', app.dokument_name(v.typ);
  end if;
  update public.dokument set neu_angefordert_am = now(), neu_angefordert_grund = trim(p_grund),
    status = case when status = 'unterschrieben' then 'abgelehnt' else status end
  where id = v.id;
  -- Dienstzettel neu → Vertrag ebenfalls neu (sonst widersprechen sich die beiden)
  if v.typ = 'dienstzettel' then
    update public.dokument set neu_angefordert_am = now(), neu_angefordert_grund = trim(p_grund),
      status = case when status = 'unterschrieben' then 'abgelehnt' else status end
    where dienstverhaeltnis_id = v.dienstverhaeltnis_id and typ = 'dienstvertrag'
      and ersetzt_durch is null and neu_angefordert_am is null;
  end if;
end $$;

create or replace function public.dienstzettel_vermerken(p_dokument_id uuid, p_was text, p_art text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare v public.dokument%rowtype;
begin
  if not app.ist_buero() then raise exception 'Das kann nur das Personalbüro vermerken.'; end if;
  if p_was not in ('uebermittelt', 'ausgehaendigt') then raise exception 'Unbekannter Vermerk.'; end if;
  if p_was = 'ausgehaendigt' and coalesce(p_art, '') not in ('ausdruck', 'email') then
    raise exception 'Bitte Ausdruck oder E-Mail wählen.';
  end if;
  select * into v from public.dokument where id = p_dokument_id and organisation_id = app.organisation_id()
    and typ in ('dienstzettel', 'dienstvertrag') for update;
  if v.id is null then raise exception 'Das Dokument wurde nicht gefunden.'; end if;
  if p_was = 'uebermittelt' and v.typ = 'dienstvertrag' then
    raise exception 'Der Vertrag geht nicht an den Lohnverrechner.';
  end if;
  if v.status <> 'abgeschlossen' or v.ersetzt_durch is not null or v.neu_angefordert_am is not null then
    raise exception 'Der % ist noch nicht abgeschlossen.', app.dokument_name(v.typ);
  end if;
  -- Ein erster Vermerk wird nie überschrieben
  if p_was = 'uebermittelt' then
    update public.dokument set uebermittelt_am = now(), uebermittelt_von = auth.uid()
    where id = v.id and uebermittelt_am is null;
  else
    update public.dokument set ausgehaendigt_am = now(), ausgehaendigt_art = p_art
    where id = v.id and ausgehaendigt_am is null;
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 7. Offene Punkte: Vertrag unterschreiben, Vorlage fehlt, Arbeitgeber auch für Verträge
-- ---------------------------------------------------------------------
create or replace function public.offene_punkte()
returns table(dienstverhaeltnis_id uuid, vorname text, nachname text, standort_id uuid, art text, beschreibung text, datum date)
language sql stable security definer set search_path = '' as $$
  with aktiv as (
    select d.id, d.mitarbeiter_id, d.heimstandort_id, d.eintritt, d.dringend_grund, d.funktion_id, m.vorname, m.nachname
    from public.dienstverhaeltnis d
    join public.mitarbeiter m on m.id = d.mitarbeiter_id
    where d.organisation_id = app.organisation_id()
      and app.in_reichweite(d.id)
      and app.dv_aktiv(d.id)
  ),
  -- erst filtern, dann die Checkliste holen (onboarding_stand wirft ohne Recht einen Fehler)
  mit_dokumenten as materialized (
    select * from aktiv where app.sieht('dokumente', heimstandort_id)
  ),
  -- Wer einen Vertrag in der Mappe bekommt und noch keinen gültigen hat
  vertrag_offen as materialized (
    select a.*, app.vertragsvorlage_fuer(a.id) as vorlage_id
    from mit_dokumenten a
    where app.vertrag_in_mappe_fuer(a.id) and (app.aktueller_dienstvertrag(a.id)).id is null
  )
  -- Onboarding fehlt / Klärung offen
  select a.id, a.vorname, a.nachname, a.heimstandort_id,
         case o.status when 'fehlt' then 'onboarding' else 'klaerung' end, o.bezeichnung, null::date
  from mit_dokumenten a
  cross join lateral public.onboarding_stand(a.id) o
  where o.status in ('fehlt', 'klaerung')
  union all
  -- Stundenanpassung ohne Nachweis
  select a.id, a.vorname, a.nachname, a.heimstandort_id, 'nachweis_stunden', 'Stundenanpassung', t
  from aktiv a
  cross join lateral app.staende_ohne_nachweis(a.id) t
  where app.sieht('personendaten', a.heimstandort_id)
  union all
  -- Stammdatenänderung ohne Nachweis
  select a.id, a.vorname, a.nachname, a.heimstandort_id, 'nachweis_stammdaten',
         string_agg(case s.feld when 'anrede' then 'Anrede' when 'vorname' then 'Vorname' when 'nachname' then 'Nachname'
           when 'geburtsdatum' then 'Geburtsdatum' when 'strasse' then 'Straße' when 'plz' then 'PLZ' when 'ort' then 'Ort'
           when 'telefon' then 'Telefon' when 'email' then 'E-Mail' when 'sv_nummer' then 'Versicherungsnummer'
           when 'iban' then 'IBAN' when 'bic' then 'BIC' else 'Staatsangehörigkeit' end, ', ' order by s.feld),
         min(s.gueltig_ab)
  from aktiv a
  join public.dokument x on x.dienstverhaeltnis_id = a.id and x.kategorie in ('nachweis_personendaten', 'nachweis_lohnverrechnung')
    and x.datei_pfad is null and x.ersetzt_durch is null
  join public.stammdaten_aenderung s on s.dokument_id = x.id
  where app.sieht('dokumente', a.heimstandort_id) and app.sieht(s.stufe, a.heimstandort_id)
  group by a.id, a.vorname, a.nachname, a.heimstandort_id, x.id
  union all
  -- Versicherungsnummer nachreichen
  select a.id, a.vorname, a.nachname, a.heimstandort_id, 'sv_nummer', 'Versicherungsnummer nachreichen', null::date
  from aktiv a
  join public.mitarbeiter_sensibel s on s.mitarbeiter_id = a.mitarbeiter_id and s.sv_nummer_nachreichen
  where app.sieht('lohnverrechnung', a.heimstandort_id)
  union all
  -- Dienstzettel fehlt (oder soll neu unterschrieben werden)
  select a.id, a.vorname, a.nachname, a.heimstandort_id, 'dienstzettel',
         case when exists (select 1 from public.dokument x where x.dienstverhaeltnis_id = a.id and x.typ = 'dienstzettel'
                             and x.neu_angefordert_am is not null and x.ersetzt_durch is null)
              then 'Dienstzettel neu unterschreiben lassen' else 'Dienstzettel unterschreiben lassen' end,
         a.eintritt
  from mit_dokumenten a
  where (app.aktueller_dienstzettel(a.id)).id is null
  union all
  -- Dienstvertrag fehlt (oder soll neu unterschrieben werden)
  select a.id, a.vorname, a.nachname, a.heimstandort_id, 'dienstvertrag',
         case when exists (select 1 from public.dokument x where x.dienstverhaeltnis_id = a.id and x.typ = 'dienstvertrag'
                             and x.neu_angefordert_am is not null and x.ersetzt_durch is null)
              then 'Dienstvertrag neu unterschreiben lassen' else 'Dienstvertrag unterschreiben lassen' end,
         a.eintritt
  from vertrag_offen a
  where a.vorlage_id is not null
  union all
  -- Keine passende Vertragsvorlage (nur Büro: dort werden Vorlagen gepflegt)
  select a.id, a.vorname, a.nachname, a.heimstandort_id, 'vertrag_vorlage',
         'Keine Vertragsvorlage für Funktion ' || coalesce((select f.name from public.funktion f where f.id = a.funktion_id), '?'),
         a.eintritt
  from vertrag_offen a
  where a.vorlage_id is null and app.ist_buero()
  union all
  -- Arbeitgeber-Unterschrift fehlt
  select a.id, a.vorname, a.nachname, a.heimstandort_id, 'arbeitgeber',
         case x.typ when 'dienstvertrag' then 'Arbeitgeber-Unterschrift fehlt (Vertrag)' else 'Arbeitgeber-Unterschrift fehlt' end,
         a.eintritt
  from aktiv a
  join public.dokument x on x.dienstverhaeltnis_id = a.id and x.typ in ('dienstzettel', 'dienstvertrag') and x.status = 'unterschrieben'
    and x.ersetzt_durch is null and x.neu_angefordert_am is null
  where app.darf_arbeitgeber_unterschreiben()
  union all
  -- Fertigen Dienstzettel an den Lohnverrechner übermitteln
  select a.id, a.vorname, a.nachname, a.heimstandort_id, 'uebermittlung', 'Dienstzettel an Lohnverrechner übermitteln', a.eintritt
  from aktiv a
  join public.dokument x on x.dienstverhaeltnis_id = a.id and x.typ = 'dienstzettel' and x.status = 'abgeschlossen'
    and x.ersetzt_durch is null and x.neu_angefordert_am is null and x.uebermittelt_am is null
  where app.ist_buero()
  union all
  -- Dringende Anmeldung, noch keine Anmeldebestätigung
  select a.id, a.vorname, a.nachname, a.heimstandort_id, 'dringend', 'Dringende Anmeldung: ' || a.dringend_grund, a.eintritt
  from aktiv a
  where app.ist_buero() and a.dringend_grund is not null and not app.angemeldet(a.id)
  union all
  -- Austritt / nicht angetreten bestätigen (Büro)
  select d.id, ma.vorname, ma.nachname, d.heimstandort_id, 'austritt_bestaetigen',
         case m.art when 'austritt' then 'Austritt bestätigen' else 'Nicht angetreten bestätigen' end,
         coalesce(m.letzter_arbeitstag, d.eintritt)
  from public.austritt_meldung m
  join public.dienstverhaeltnis d on d.id = m.dienstverhaeltnis_id
  join public.mitarbeiter ma on ma.id = d.mitarbeiter_id
  where m.organisation_id = app.organisation_id() and app.ist_buero()
    and m.ersetzt_durch is null and m.bestaetigt_am is null and not m.zurueckgenommen
  union all
  -- Abmeldung übermitteln bzw. Bestätigung hochladen, Storno ausständig (Büro, auch nach dem letzten Arbeitstag)
  select d.id, ma.vorname, ma.nachname, d.heimstandort_id,
         case s.status when 'austritt_bestaetigt' then 'abmeldung' else 'storno' end,
         case when s.status = 'storno_ausstaendig' then 'Storno ausständig'
              when exists (select 1 from public.dokument x where x.austritt_meldung_id = (app.letzte_meldung(d.id)).id
                           and x.uebermittelt_am is not null)
                then 'Abmeldebestätigung hochladen (Frist ' || to_char(d.austritt + o.abmeldefrist_tage, 'DD.MM.YYYY') || ')'
              else 'Abmeldung übermitteln bis ' || to_char(d.austritt + o.abmeldefrist_tage, 'DD.MM.YYYY') end,
         case when s.status = 'austritt_bestaetigt' then d.austritt + o.abmeldefrist_tage end
  from public.dienstverhaeltnis d
  join public.mitarbeiter ma on ma.id = d.mitarbeiter_id
  join public.organisation o on o.id = d.organisation_id
  cross join lateral (select app.dv_status(d.id) as status) s
  where d.organisation_id = app.organisation_id() and app.ist_buero()
    and s.status in ('austritt_bestaetigt', 'storno_ausstaendig')
  union all
  -- Abschrift der Abmeldung aushändigen (Büro)
  select d.id, ma.vorname, ma.nachname, d.heimstandort_id, 'abschrift', 'Abschrift der Abmeldung aushändigen', d.austritt
  from public.dokument x
  join public.dienstverhaeltnis d on d.id = x.dienstverhaeltnis_id
  join public.mitarbeiter ma on ma.id = d.mitarbeiter_id
  where x.organisation_id = app.organisation_id() and app.ist_buero()
    and x.kategorie = 'abmeldung' and x.datei_pfad is not null and x.ersetzt_durch is null and x.ausgehaendigt_am is null
    and x.typ not in ('austrittsmeldung', 'stornomeldung', 'korrekturmeldung')
$$;

-- aktueller_dienstvertrag liefert das ganze Dokument (mit Entgelt): nur für die Funktionen hier, nicht für die App
revoke execute on function app.vertrag_in_mappe_fuer(uuid), app.aktueller_dienstvertrag(uuid), app.dokument_name(text)
  from public, anon;
grant execute on function app.vertrag_in_mappe_fuer(uuid), app.dokument_name(text) to authenticated;
revoke execute on function public.uebergabe_festhalten(uuid, text), public.arbeitgeber_offen_liste() from public, anon;
grant execute on function public.uebergabe_festhalten(uuid, text), public.arbeitgeber_offen_liste() to authenticated;
