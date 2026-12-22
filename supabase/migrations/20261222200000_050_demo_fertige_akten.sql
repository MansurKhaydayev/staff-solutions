-- =====================================================================
-- 050 Demo: fertige Personalakten für alle, die schon arbeiten
-- Bisher hatte in einer neuen Demo niemand einen unterschriebenen Dienstzettel oder erledigte
-- Onboarding-Unterlagen. Folge: Bei Personen, die seit Monaten arbeiten, fehlte das ganze Onboarding,
-- und die Unterschriftsmappe verlangte einen „Grund für die dringende Anmeldung“ (Eintritt liegt vor dem
-- frühesten Dienstantritt und es gibt noch keinen Dienstzettel). Die Regel stimmt, nur die Demo-Daten nicht.
--
-- Jetzt: Wer schon begonnen hat (Eintritt heute oder früher, auch Ausgetretene), bekommt eine sauber
-- durchlaufene Akte: Dienstzettel (und Dienstvertrag, falls die Firma ihn in der Mappe hat) von beiden
-- Seiten unterschrieben, an den Lohnverrechner übermittelt und ausgehändigt, alle Onboarding-Unterlagen
-- erledigt (freiwillige teils abgelehnt). Die Unterlagen sind ein paar Tage vor dem Eintritt datiert.
-- Wer erst in den nächsten Tagen beginnt, bleibt offen: Daran können Besucher die Mappe selbst ausprobieren.
--
-- Ablauf (Edge Function „demo“ nach dem Anlegen der Firma):
--   1. demo_akten_plan(org): welche Dateien an welchem Ort gebraucht werden (je Dienstverhältnis
--      ein Dienstzettel-PDF, je Onboarding-Unterlage ein PDF, zwei Unterschriftsbilder).
--   2. Die Edge Function legt kleine, als Demo beschriftete Dateien im Speicher ab.
--   3. demo_akten_eintragen(org, dateien): trägt Dokumente und Unterschriften ein – nur für Dienstverhältnisse,
--      deren Dateien alle abgelegt wurden. Fehlt eine, bleibt diese Person offen wie bisher.
-- Echte Firmen (ohne demo_bis) werden nie angefasst. Nur für den Dienst-Schlüssel (service_role).
-- =====================================================================

create or replace function app.demo_akten_plan(p_org uuid)
returns table (dienstverhaeltnis_id uuid, art text, unterlage_id uuid, pfad text, titel text, name text,
               datum date, ergebnis text)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if not exists (select 1 from public.organisation o where o.id = p_org and o.demo_bis is not null) then
    raise exception 'Das ist keine Demo-Firma.';
  end if;
  return query
  with dv as (
    select d.id, d.eintritt, s.art as st_art, m.vorname || ' ' || m.nachname as name,
           row_number() over (order by d.eintritt, d.id) as nr
    from public.dienstverhaeltnis d
    join public.mitarbeiter m on m.id = d.mitarbeiter_id
    join public.standort s on s.id = d.heimstandort_id
    where d.organisation_id = p_org
      and d.eintritt <= app.heute_wien()
      -- schon ein Dienstzettel da (z. B. zweiter Aufruf)? Dann nichts mehr tun
      and not exists (select 1 from public.dokument x where x.dienstverhaeltnis_id = d.id and x.typ = 'dienstzettel')
  ), zeilen as (
    select dv.id, 1 as reihe, 'dienstzettel'::text as art, null::uuid as unterlage_id,
           p_org || '/' || dv.id || '/vereinbarung/dienstzettel-demo.pdf' as pfad, 'Dienstzettel'::text as titel,
           dv.name, dv.eintritt, 'unterschrieben'::text as ergebnis
    from dv
    union all
    -- Dienstvertrag nur, wenn die Firma ihn in der Mappe hat und der Vertrag vollständig wäre
    select dv.id, 2, 'dienstvertrag', null, p_org || '/' || dv.id || '/vereinbarung/dienstvertrag-demo.pdf', 'Dienstvertrag',
           dv.name, dv.eintritt, 'unterschrieben'
    from dv
    where app.vertrag_in_mappe_fuer(dv.id)
      and coalesce(jsonb_array_length(app.dienstvertrag_inhalt(dv.id) -> 'fehlend'), 0) = 0
      and app.dienstvertrag_inhalt(dv.id) is not null
    union all
    -- Pflichtunterlagen immer unterschrieben; freiwillige bei etwa jeder dritten Person abgelehnt
    select dv.id, 3 + u.reihenfolge, 'onboarding', u.id, p_org || '/' || dv.id || '/onboarding/' || u.id || '-demo.pdf',
           u.bezeichnung, dv.name, dv.eintritt,
           case when not u.pflicht and (dv.nr + u.reihenfolge) % 3 = 0 then 'abgelehnt' else 'unterschrieben' end
    from dv
    join public.onboarding_unterlage u on u.organisation_id = p_org and u.aktiv
      and (u.gilt_fuer = 'beide' or u.gilt_fuer = dv.st_art)
    union all
    select dv.id, 1000, 'unterschrift_mitarbeiter', null, p_org || '/' || dv.id || '/unterschrift/mitarbeiter-demo.png',
           null, dv.name, dv.eintritt, null
    from dv
    union all
    select dv.id, 1001, 'unterschrift_arbeitgeber', null, p_org || '/' || dv.id || '/unterschrift/arbeitgeber-demo.png',
           null, dv.name, dv.eintritt, null
    from dv
  )
  select z.id, z.art, z.unterlage_id, z.pfad, z.titel, z.name, z.eintritt, z.ergebnis
  from zeilen z order by z.eintritt, z.id, z.reihe, z.titel;
end $$;

-- p_dateien: [{ "pfad": …, "hash": SHA-256 (hex), "groesse": Bytes }] – was die Edge Function abgelegt hat.
-- Gibt zurück, wie viele Dienstverhältnisse fertig eingetragen wurden.
create or replace function app.demo_akten_eintragen(p_org uuid, p_dateien jsonb) returns int
language plpgsql security definer set search_path = '' as $$
declare
  v_plan    jsonb;
  v_dateien jsonb;
  r         record;
  p         record;
  v_dok     uuid;
  v_inhalt  jsonb;
  v_ma      timestamptz;
  v_ag      timestamptz;
  v_png_ma  jsonb;
  v_png_ag  jsonb;
  v_datei   jsonb;
  v_ort     text;
  v_ag_ort  text;
  n         int := 0;
begin
  if (select auth.uid()) is not null then raise exception 'Nur für den Betreiber.'; end if;
  -- Plan neu berechnen (prüft auch, dass es eine Demo-Firma ist): Es zählen nur Orte aus dem Plan
  select coalesce(jsonb_agg(to_jsonb(x)), '[]') into v_plan from app.demo_akten_plan(p_org) x;
  select coalesce(jsonb_object_agg(f ->> 'pfad', f), '{}') into v_dateien
  from jsonb_array_elements(case when jsonb_typeof(p_dateien) = 'array' then p_dateien else '[]' end) f
  where coalesce(f ->> 'hash', '') ~ '^[0-9a-f]{64}$' and coalesce(f ->> 'groesse', '') ~ '^[0-9]{1,8}$';

  for r in
    select x.dienstverhaeltnis_id as dv, min(x.datum) as eintritt, bool_and(v_dateien ? x.pfad) as vollstaendig,
           row_number() over (order by min(x.datum), x.dienstverhaeltnis_id) as nr
    from jsonb_to_recordset(v_plan) as x(dienstverhaeltnis_id uuid, datum date, pfad text)
    group by x.dienstverhaeltnis_id
  loop
    continue when not r.vollstaendig;
    perform 1 from public.dienstverhaeltnis where id = r.dv for update;
    continue when exists (select 1 from public.dokument x where x.dienstverhaeltnis_id = r.dv and x.typ = 'dienstzettel');

    -- Mitarbeiter unterschreibt drei Tage vor dem Eintritt, der Arbeitgeber am Tag darauf
    v_ma := ((r.eintritt - 3)::timestamp + time '10:00') at time zone 'Europe/Vienna';
    v_ag := ((r.eintritt - 2)::timestamp + time '15:00') at time zone 'Europe/Vienna';
    v_png_ma := v_dateien -> (p_org || '/' || r.dv || '/unterschrift/mitarbeiter-demo.png');
    v_png_ag := v_dateien -> (p_org || '/' || r.dv || '/unterschrift/arbeitgeber-demo.png');
    v_ort := app.unterschrift_ort(r.dv);
    select g.ort into v_ag_ort from public.dienstverhaeltnis d join public.gesellschaft g on g.id = d.gesellschaft_id
    where d.id = r.dv;

    for p in
      select x.* from jsonb_to_recordset(v_plan) as x(dienstverhaeltnis_id uuid, art text, unterlage_id uuid, pfad text,
                                                       titel text, name text, datum date, ergebnis text)
      where x.dienstverhaeltnis_id = r.dv and x.art in ('dienstzettel', 'dienstvertrag', 'onboarding')
    loop
      v_datei := v_dateien -> p.pfad;
      if p.art in ('dienstzettel', 'dienstvertrag') then
        v_inhalt := case p.art when 'dienstzettel' then app.dienstzettel_inhalt(r.dv) else app.dienstvertrag_inhalt(r.dv) end;
        -- Gleich der fertig gegengezeichnete Stand (wie nach arbeitgeber_ablegen): nicht mehr in Mappe,
        -- Arbeitgeber-Liste oder offenen Punkten. Dienstzettel schon an den Lohnverrechner übermittelt.
        insert into public.dokument (organisation_id, dienstverhaeltnis_id, typ, kategorie, bezeichnung, status,
          datei_pfad, datei_hash, datei_typ, datei_groesse, hochgeladen_am, created_at, inhalt, inhalt_hash,
          vertragsvorlage_id, uebermittelt_am, ausgehaendigt_am, ausgehaendigt_art)
        values (p_org, r.dv, p.art, 'vereinbarung', p.titel || ' (Demo)', 'abgeschlossen',
          p.pfad, v_datei ->> 'hash', 'application/pdf', (v_datei ->> 'groesse')::int, v_ag, v_ag, v_inhalt,
          app.fassung(v_inhalt),
          case when p.art = 'dienstvertrag' then (v_inhalt ->> 'vorlage_id')::uuid end,
          case when p.art = 'dienstzettel' then v_ag + interval '1 hour' end,
          v_ag + interval '1 hour', case when r.nr % 2 = 0 then 'email' else 'ausdruck' end)
        returning id into v_dok;
        insert into public.unterschrift (organisation_id, dokument_id, rolle, user_id, name, datei_hash, datei_pfad, ort, zeitpunkt)
        values (p_org, v_dok, 'mitarbeiter', null, p.name, v_png_ma ->> 'hash', v_png_ma ->> 'pfad', v_ort, v_ma),
               (p_org, v_dok, 'arbeitgeber', null, 'Geschäftsführung (Demo)', v_png_ag ->> 'hash', v_png_ag ->> 'pfad',
                v_ag_ort, v_ag);
      else
        v_inhalt := app.onboarding_inhalt(r.dv, p.unterlage_id);
        insert into public.dokument (organisation_id, dienstverhaeltnis_id, typ, kategorie, bezeichnung, status,
          onboarding_unterlage_id, onboarding_ergebnis, datei_pfad, datei_hash, datei_typ, datei_groesse,
          hochgeladen_am, created_at, inhalt, inhalt_hash)
        values (p_org, r.dv, 'onboarding', 'onboarding', p.titel || ' (Demo)',
          case when p.ergebnis = 'abgelehnt' then 'abgelehnt' else 'abgeschlossen' end,
          p.unterlage_id, p.ergebnis, p.pfad, v_datei ->> 'hash', 'application/pdf', (v_datei ->> 'groesse')::int,
          v_ma, v_ma, v_inhalt, app.fassung(v_inhalt))
        returning id into v_dok;
        if p.ergebnis = 'unterschrieben' then
          insert into public.unterschrift (organisation_id, dokument_id, rolle, user_id, name, datei_hash, datei_pfad, ort, zeitpunkt)
          values (p_org, v_dok, 'mitarbeiter', null, p.name, v_png_ma ->> 'hash', v_png_ma ->> 'pfad', v_ort, v_ma);
        end if;
        perform app.onboarding_nach_ablage(v_dok);
      end if;
    end loop;
    n := n + 1;
  end loop;
  return n;
end $$;

revoke execute on function app.demo_akten_plan(uuid), app.demo_akten_eintragen(uuid, jsonb) from public, anon, authenticated;
grant execute on function app.demo_akten_plan(uuid), app.demo_akten_eintragen(uuid, jsonb) to service_role;

-- Hüllen für die Edge Function (REST-Schnittstelle), nur für den Dienst-Schlüssel
create or replace function public.demo_akten_plan(p_org uuid)
returns table (dienstverhaeltnis_id uuid, art text, unterlage_id uuid, pfad text, titel text, name text,
               datum date, ergebnis text)
language sql stable security definer set search_path = '' as $$
  select * from app.demo_akten_plan(p_org)
$$;
create or replace function public.demo_akten_eintragen(p_org uuid, p_dateien jsonb) returns int
language sql security definer set search_path = '' as $$
  select app.demo_akten_eintragen(p_org, p_dateien)
$$;
revoke execute on function public.demo_akten_plan(uuid), public.demo_akten_eintragen(uuid, jsonb)
  from public, anon, authenticated;
grant execute on function public.demo_akten_plan(uuid), public.demo_akten_eintragen(uuid, jsonb) to service_role;
