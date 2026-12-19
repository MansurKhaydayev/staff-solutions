-- Dienstvertrag-Inhalt: Bedingungen, fortlaufende Nummern, Platzhalter ersetzt, fehlende Werte,
-- ausgeblendete Abschnitte blockieren nicht, Tätigkeit im Dienstzettel (Migration 044)
begin;
do $$
declare
  org uuid := 'de000000-0000-0000-0000-000000000001';
  f1 uuid := 'de000000-0000-0000-0000-0000000000f1';
  e1 uuid := 'de000000-0000-0000-0000-0000000000e1';
  hr uuid := testhilfe.benutzer('hr');
  dv uuid; v uuid; i jsonb; titel text[]; alles text;
begin
  dv := testhilfe.mitarbeiter_anlegen(hr, e1, f1);  -- Teilzeit 20 h, 1000 € netto, unbefristet, mit Adresse
  update public.funktion set taetigkeit = 'Mitglieder betreuen' where id = f1;
  update public.dienstverhaeltnis set befristet_bis = eintritt + 90 where id = dv;

  perform testhilfe.als(hr);
  v := public.vertragsvorlage_speichern(null, 'Test Servicekraft', f1, null, '[
    {"titel":"Beginn","text":"{{vorname}} {{nachname}} beginnt am {{eintritt}}."},
    {"titel":"Unbefristet","text":"auf unbestimmte Zeit","bedingung":"unbefristet"},
    {"titel":"Befristung","text":"bis {{befristet_bis}}","bedingung":"befristet"},
    {"titel":"Teilzeit","text":"{{wochenstunden}} Stunden an {{arbeitstage}} Tagen","bedingung":"teilzeit"},
    {"titel":"Geringfügig","text":"unter der Grenze","bedingung":"geringfuegig"},
    {"titel":"Zulagen","text":"{{zulagen}}","bedingung":"zulage"},
    {"titel":"Person","text":"{{anrede}}, {{adresse}}. Aufgaben: {{ taetigkeit }}. Entgelt: {{brutto}}."}]');
  perform testhilfe.zurueck();
  perform testhilfe.pruefe(app.vertragsvorlage_fuer(dv) = v, 'Funktions-Vorlage gilt');

  -- Befristet, Teilzeit
  i := app.dienstvertrag_inhalt(dv);
  select array_agg(x ->> 'titel') into titel from jsonb_array_elements(i -> 'abschnitte') x;
  perform testhilfe.pruefe(titel = array['§ 1 Beginn', '§ 2 Befristung', '§ 3 Teilzeit', '§ 4 Person'],
    'befristet + Teilzeit: passende Abschnitte, lückenlos nummeriert: ' || array_to_string(titel, ' | '));
  perform testhilfe.pruefe(i ->> 'art' = 'dienstvertrag' and i ->> 'titel' = 'DIENSTVERTRAG' and (i ->> 'vorlage_id')::uuid = v, 'Kopfdaten');
  alles := i::text;
  perform testhilfe.pruefe(position('{{' in alles) = 0, 'kein Platzhalter bleibt stehen');
  perform testhilfe.pruefe((i -> 'abschnitte' -> 0 ->> 'text') = 'Test Person beginnt am ' || to_char(current_date, 'DD.MM.YYYY') || '.',
    'Platzhalter ersetzt');
  perform testhilfe.pruefe((i -> 'abschnitte' -> 2 ->> 'text') = '20 Stunden an 5 Tagen', 'Stunden und Tage');
  perform testhilfe.pruefe(position('Aufgaben: Mitglieder betreuen.' in (i -> 'abschnitte' -> 3 ->> 'text')) > 0, 'Tätigkeit mit Leerzeichen im Platzhalter');
  perform testhilfe.pruefe(position('Frau, Testgasse 1, 8010 Graz' in (i -> 'abschnitte' -> 3 ->> 'text')) > 0, 'Anrede und Adresse');
  perform testhilfe.pruefe(position('Entgelt: ' || (select x ->> 1 from jsonb_array_elements(app.dienstzettel_inhalt(dv) -> 'felder') x
    where x ->> 0 = 'Entgelt') || '.' in (i -> 'abschnitte' -> 3 ->> 'text')) > 0, 'Entgelt wie im Dienstzettel');
  perform testhilfe.pruefe(jsonb_array_length(i -> 'fehlend') = 0, 'nichts fehlt');
  perform testhilfe.pruefe(jsonb_array_length(i -> 'unterschrift_zeilen') = 2 and jsonb_array_length(i -> 'felder') = 2,
    'zwei Unterschriften, Arbeitgeber und Arbeitnehmer');

  -- Unbefristet: anderer Abschnitt; {{befristet_bis}} im ausgeblendeten Abschnitt blockiert nicht
  update public.dienstverhaeltnis set befristet_bis = null where id = dv;
  i := app.dienstvertrag_inhalt(dv);
  select array_agg(x ->> 'titel') into titel from jsonb_array_elements(i -> 'abschnitte') x;
  perform testhilfe.pruefe(titel = array['§ 1 Beginn', '§ 2 Unbefristet', '§ 3 Teilzeit', '§ 4 Person'], 'unbefristet');
  perform testhilfe.pruefe(not (i -> 'fehlend') ? 'befristet_bis', 'ausgeblendeter Platzhalter fehlt nicht');

  -- Zulage eingetragen: Abschnitt erscheint
  insert into public.zulage (organisation_id, dienstverhaeltnis_id, art, netto, gueltig_ab)
  values (org, dv, 'Leiterzulage', 100, (select eintritt from public.dienstverhaeltnis where id = dv));
  i := app.dienstvertrag_inhalt(dv);
  perform testhilfe.pruefe(exists (select 1 from jsonb_array_elements(i -> 'abschnitte') x
    where x ->> 'titel' = '§ 4 Zulagen' and x ->> 'text' = 'Leiterzulage € 100,00 netto monatlich'), 'Zulage-Abschnitt mit Betrag');

  -- Adresse fehlt: steht in fehlend
  update public.mitarbeiter set strasse = null where id = (select mitarbeiter_id from public.dienstverhaeltnis where id = dv);
  i := app.dienstvertrag_inhalt(dv);
  perform testhilfe.pruefe(i -> 'fehlend' = '["adresse"]'::jsonb, 'Adresse fehlt: ' || (i -> 'fehlend')::text);
  perform testhilfe.pruefe(app.vertrag_platzhalter_bezeichnung('adresse') = 'Adresse', 'lesbarer Name');

  -- Sonderzeichen im Wert bleiben, wie sie sind
  update public.funktion set taetigkeit = 'A\1 & B $1' where id = f1;
  i := app.dienstvertrag_inhalt(dv);
  perform testhilfe.pruefe(position('Aufgaben: A\1 & B $1.' in (i -> 'abschnitte' -> 4 ->> 'text')) > 0, 'Sonderzeichen unverändert');

  -- Leere Tätigkeit fehlt
  update public.funktion set taetigkeit = '' where id = f1;
  i := app.dienstvertrag_inhalt(dv);
  perform testhilfe.pruefe((i -> 'fehlend') ? 'taetigkeit', 'leere Tätigkeit fehlt');

  -- Dienstzettel zeigt die Tätigkeit
  update public.funktion set taetigkeit = 'Mitglieder betreuen' where id = f1;
  perform testhilfe.pruefe(exists (select 1 from jsonb_array_elements(app.dienstzettel_inhalt(dv) -> 'felder') x
    where x ->> 0 = 'Tätigkeit' and x ->> 1 = 'Servicekraft – Mitglieder betreuen'), 'Dienstzettel: Funktion – Tätigkeit');
  update public.funktion set taetigkeit = '' where id = f1;
  perform testhilfe.pruefe(exists (select 1 from jsonb_array_elements(app.dienstzettel_inhalt(dv) -> 'felder') x
    where x ->> 0 = 'Tätigkeit' and x ->> 1 = 'Servicekraft'), 'Dienstzettel ohne Beschreibung wie bisher');

  -- Keine Vorlage: kein Inhalt
  perform testhilfe.als(hr);
  perform public.vertragsvorlage_aktiv_setzen(v, false);
  perform public.vertragsvorlage_aktiv_setzen(id, false) from public.vertragsvorlage
    where organisation_id = org and aktiv and ersetzt_durch is null;
  perform testhilfe.zurueck();
  perform testhilfe.pruefe(app.dienstvertrag_inhalt(dv) is null, 'ohne Vorlage kein Vertrag');

  -- Nicht direkt aus der App aufrufbar (enthält das Entgelt)
  perform testhilfe.als(hr);
  perform testhilfe.erwarte_fehler(format('select app.dienstvertrag_inhalt(%L)', dv), 'permission denied');
  perform testhilfe.erwarte_fehler(format('select app.vertrag_werte(%L)', dv), 'permission denied');
  perform testhilfe.zurueck();

  raise notice 'alle Tests bestanden';
end $$;
rollback;
