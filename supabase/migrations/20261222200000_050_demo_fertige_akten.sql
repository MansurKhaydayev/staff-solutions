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
--
-- Außerdem (Entscheidung 22.12.2026): Die Demo-Firma ist branchenneutral („Muster Gruppe“ mit Filialen)
-- statt einer Fitnesskette. Abschnitt am Ende: bestehende Vorlage umbenennen, demo_firma_anlegen anpassen.
-- Dort auch (Recht & Datenschutz): „Bildaufnahme“ ist freiwillig (keine Pflicht), „Einverständnis
-- Stundenaufzeichnung“ heißt „Kenntnisnahme Arbeitszeitaufzeichnung“ (Bestätigung der Information).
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


-- =====================================================================
-- Branchenneutrale Demo-Firma
-- 1) Die Vorlage (feste ID aus supabase/seed_demo.sql) bekommt neutrale Namen und Texte. Nur wenn es sie
--    gibt, und je Feld nur, solange dort noch der alte Fitness-Text steht: Was jemand selbst geändert hat,
--    bleibt. Andere Firmen werden nicht angefasst (jede Änderung hängt an der Vorlage-ID).
--    Bereits angelegte Demo-Firmen behalten ihre Namen, sie laufen nach 7 Tagen ab.
-- =====================================================================
do $$
declare
  v constant uuid := 'de000000-0000-0000-0000-000000000001';
begin
  if not exists (select 1 from public.organisation where id = v) then
    return;  -- keine Vorlage eingespielt (z. B. frische Datenbank): seed_demo.sql ist schon neutral
  end if;

  update public.organisation set name = 'Muster Gruppe' where id = v and name = 'Demo Fitness Gruppe';
  update public.rollen_recht set bezeichnung = 'Filialleitung'
    where organisation_id = v and rolle = 'standortleitung' and bezeichnung = 'Studioleitung';
  update public.begriff set einzahl = 'Filiale', mehrzahl = 'Filialen'
    where organisation_id = v and schluessel = 'standort' and einzahl = 'Studio' and mehrzahl = 'Studios';

  -- Namen sind je Firma eindeutig: nur umbenennen, wenn der neue Name noch frei ist
  update public.marke m set name = 'Muster'
    where m.organisation_id = v and m.id = 'de000000-0000-0000-0000-0000000000b1' and m.name = 'DemoFit'
      and not exists (select 1 from public.marke x where x.organisation_id = v and x.name = 'Muster');
  update public.gesellschaft g set name = n.neu
    from (values ('de000000-0000-0000-0000-0000000000d1'::uuid, 'DemoFit Holding GmbH', 'Muster Holding GmbH'),
                 ('de000000-0000-0000-0000-0000000000d2'::uuid, 'DemoFit Steiermark GmbH', 'Muster Steiermark GmbH'),
                 ('de000000-0000-0000-0000-0000000000d3'::uuid, 'DemoFit Wien GmbH', 'Muster Wien GmbH')) as n(id, alt, neu)
    where g.organisation_id = v and g.id = n.id and g.name = n.alt
      and not exists (select 1 from public.gesellschaft x where x.organisation_id = v and x.name = n.neu);
  update public.standort s set vertragsbezeichnung = n.neu
    from (values ('de000000-0000-0000-0000-0000000000e1'::uuid, 'DemoFit Leoben', 'Muster Leoben'),
                 ('de000000-0000-0000-0000-0000000000e2'::uuid, 'DemoFit Bruck an der Mur', 'Muster Bruck an der Mur'),
                 ('de000000-0000-0000-0000-0000000000e3'::uuid, 'DemoFit Wien Mitte', 'Muster Wien Mitte')) as n(id, alt, neu)
    where s.organisation_id = v and s.id = n.id and s.vertragsbezeichnung = n.alt;
  update public.funktion f set name = 'Filialleitung'
    where f.organisation_id = v and f.id = 'de000000-0000-0000-0000-0000000000f2' and f.name = 'Studioleitung'
      and not exists (select 1 from public.funktion x where x.organisation_id = v and x.name = 'Filialleitung');
  update public.funktion f set taetigkeit = n.neu
    from (values
      ('de000000-0000-0000-0000-0000000000f1'::uuid,
       'Betreuung und Beratung der Mitglieder, Empfang und Check-in, Probetrainings, Verkauf von Mitgliedschaften und Getränken, Sauberkeit auf der Trainingsfläche.',
       'Beratung und Betreuung der Kunden, Kassa und Verkauf, Annahme und Pflege der Ware, Ordnung und Sauberkeit in der Filiale.'),
      ('de000000-0000-0000-0000-0000000000f2'::uuid,
       'Leitung des Studios: Dienstplan, Einschulung neuer Mitarbeiter, Mitgliederbetreuung, Kassenführung und Ansprechperson für die Zentrale.',
       'Leitung der Filiale: Dienstplan, Einschulung neuer Mitarbeiter, Kundenbetreuung, Kassenführung und Ansprechperson für die Zentrale.'),
      ('de000000-0000-0000-0000-0000000000f3'::uuid,
       'Reinigung der Trainingsflächen, Geräte, Garderoben und Sanitärräume nach Reinigungsplan.',
       'Reinigung der Filialräume, Arbeitsbereiche, Sozial- und Sanitärräume nach Reinigungsplan.'),
      ('de000000-0000-0000-0000-0000000000f5'::uuid,
       'Betreuung mehrerer Studios in der Region, Unterstützung der Studioleitungen, Kontrolle der Standards.',
       'Betreuung mehrerer Filialen in der Region, Unterstützung der Filialleitungen, Kontrolle der Standards.')
    ) as n(id, alt, neu)
    where f.organisation_id = v and f.id = n.id and f.taetigkeit = n.alt;
  update public.vorlage set name = 'Arbeiterdienstvertrag Filialleitung (Demo)'
    where organisation_id = v and name = 'Arbeiterdienstvertrag Studioleitung (Demo)';

  update public.onboarding_unterlage set text = 'Ich bin einverstanden, dass im Rahmen meiner Tätigkeit Fotos und Videos von mir gemacht und für die Darstellung des Unternehmens verwendet werden. Die Einwilligung ist freiwillig und jederzeit für die Zukunft widerrufbar. (Demo-Text)'
    where organisation_id = v and id = 'de000000-0000-0000-0000-0000000000b2'
      and text = 'Ich bin einverstanden, dass im Rahmen meiner Tätigkeit Fotos und Videos von mir gemacht und für die Darstellung des Studios verwendet werden. Die Einwilligung ist freiwillig und jederzeit für die Zukunft widerrufbar. (Demo-Text)';
  update public.onboarding_unterlage set text = 'Ich habe die Arbeitsanweisung erhalten und gelesen (Arbeitskleidung, Namensschild, Verhalten gegenüber Kunden, Videoüberwachung in der Filiale). (Demo-Text)'
    where organisation_id = v and id = 'de000000-0000-0000-0000-0000000000b3'
      and text = 'Ich habe die Arbeitsanweisung erhalten und gelesen (Arbeitskleidung, Namensschild, Verhalten gegenüber Mitgliedern, Videoüberwachung im Studio). (Demo-Text)';
  update public.textbaustein set text = 'Die Lage der Arbeitszeit richtet sich nach dem Dienstplan der Filiale. (Demo-Text)'
    where organisation_id = v and schluessel = 'arbeitszeit_lage'
      and text = 'Die Lage der Arbeitszeit richtet sich nach dem Dienstplan des Studios. (Demo-Text)';
  -- Vertragsabschnitte ändern sich sonst nur als neue Fassung. Die Vorlage-Firma stellt normalerweise keine
  -- Verträge aus (Demo-Firmen bekommen eine Kopie), darum hier ausnahmsweise direkt, aber nur, solange
  -- noch kein Dokument auf diese Vorlage verweist.
  update public.vertragsabschnitt set text = 'Der Arbeitnehmer behandelt Betriebs- und Geschäftsgeheimnisse sowie Daten der Kunden vertraulich, auch nach dem Ende des Dienstverhältnisses. (Demo-Text)'
    where organisation_id = v and vorlage_id = 'de000000-0000-0000-0000-000000000071' and reihenfolge = 13
      and text = 'Der Arbeitnehmer behandelt Betriebs- und Geschäftsgeheimnisse sowie Daten der Mitglieder vertraulich, auch nach dem Ende des Dienstverhältnisses. (Demo-Text)'
      and not exists (select 1 from public.dokument d where d.vertragsvorlage_id = 'de000000-0000-0000-0000-000000000071');

  -- Onboarding-Unterlagen der Vorlage (Prüfung Recht & Datenschutz, 22.12.2026):
  -- Die Bildaufnahme ist eine freiwillige Einwilligung, also keine Pflichtunterlage. Wer sie in einer Demo
  -- ablehnt, bekommt dadurch keine „Klärung“ (die gibt es nur bei abgelehnten Pflichtunterlagen).
  update public.onboarding_unterlage set pflicht = false
    where organisation_id = v and id = 'de000000-0000-0000-0000-0000000000b2' and bezeichnung = 'Bildaufnahme' and pflicht;
  -- Die Arbeitszeitaufzeichnung ist gesetzliche Pflicht des Arbeitgebers: Der Mitarbeiter bestätigt, dass er
  -- informiert wurde, er willigt nicht ein. Name und Text entsprechend.
  update public.onboarding_unterlage set bezeichnung = 'Kenntnisnahme Arbeitszeitaufzeichnung'
    where organisation_id = v and id = 'de000000-0000-0000-0000-0000000000b1' and bezeichnung = 'Einverständnis Stundenaufzeichnung';
  update public.onboarding_unterlage set text = 'Ich bestätige, dass ich darüber informiert wurde, wie und wofür meine Arbeitszeit aufgezeichnet wird. Ich erfasse meine Stunden vollständig und wahrheitsgemäß. (Demo-Text)'
    where organisation_id = v and id = 'de000000-0000-0000-0000-0000000000b1'
      and text = 'Ich bestätige, dass ich darüber informiert wurde, wie die Arbeitszeit aufgezeichnet wird, und dass ich meine Stunden vollständig und wahrheitsgemäß erfasse. (Demo-Text)';
end $$;

-- 2) Demo-Firma anlegen (aus 048): Standardname „Muster Gruppe“, Funktionen über die festen Vorlage-IDs
--    statt über Namen wie „Studioleitung“. Signatur, Rechte und die Hülle public.demo_firma_anlegen bleiben.
create or replace function app.demo_firma_anlegen(p_user uuid, p_firma text, p_tage int default 7)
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

  drop table if exists pg_temp.demo_id;
  create temp table demo_id (tabelle text, alt uuid, neu uuid, primary key (tabelle, alt)) on commit drop;

  -- Firma mit den Einstellungen der Vorlage (Rechte, Begriffe, Austrittsarten legen Trigger an)
  insert into public.organisation
  select (jsonb_populate_record(null::public.organisation, to_jsonb(o) || jsonb_build_object(
    'id', org,
    'name', coalesce(nullif(left(trim(p_firma), 80), ''), 'Muster Gruppe'),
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
  -- Funktionen über die festen IDs der Vorlage finden (nicht über den Namen: der darf sich ändern)
  select d.neu into f_service from pg_temp.demo_id d where d.tabelle = 'funktion' and d.alt = 'de000000-0000-0000-0000-0000000000f1';
  select d.neu into f_sl from pg_temp.demo_id d where d.tabelle = 'funktion' and d.alt = 'de000000-0000-0000-0000-0000000000f2';
  select d.neu into f_reinigung from pg_temp.demo_id d where d.tabelle = 'funktion' and d.alt = 'de000000-0000-0000-0000-0000000000f3';
  select d.neu into f_verw from pg_temp.demo_id d where d.tabelle = 'funktion' and d.alt = 'de000000-0000-0000-0000-0000000000f4';
  if coalesce(array_length(standorte, 1), 0) = 0 or f_service is null then
    raise exception 'Die Vorlage für Demo-Firmen ist unvollständig (Standorte oder Funktionen fehlen, supabase/seed_demo.sql einspielen).';
  end if;

  for i in 1 .. array_length(eintritte, 1) loop
    -- Je Filiale eine Leitung (die ersten), zwei Bürokräfte, sonst Service und Reinigung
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

revoke execute on function app.demo_firma_anlegen(uuid, text, int) from public, anon, authenticated;
grant execute on function app.demo_firma_anlegen(uuid, text, int) to service_role;
