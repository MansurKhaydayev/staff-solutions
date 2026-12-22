-- =====================================================================
-- Staff-Solutions - DEMO-Daten (alles erfunden, nur für die Vorführung)
-- Kann gefahrlos erneut ausgeführt werden: löscht zuerst die alte Demo-Firma.
-- ACHTUNG: Diese Firma ist die Vorlage für den Demo-Zugang (Migration 048) und wird an JEDEN
-- Demo-Besucher der Startseite kopiert. Hier dürfen nie echte Firmen, Personen oder Verträge stehen.
-- =====================================================================
begin;

-- Alte Demo-Firma entfernen (falls vorhanden)
delete from public.vorlage        where organisation_id = 'de000000-0000-0000-0000-000000000001';
delete from public.brutto_tabelle where organisation_id = 'de000000-0000-0000-0000-000000000001';
delete from public.funktion       where organisation_id = 'de000000-0000-0000-0000-000000000001';
delete from public.standort       where organisation_id = 'de000000-0000-0000-0000-000000000001';
update public.gesellschaft set holding_id = null where organisation_id = 'de000000-0000-0000-0000-000000000001';
delete from public.gesellschaft   where organisation_id = 'de000000-0000-0000-0000-000000000001';
delete from public.lohnverrechner where organisation_id = 'de000000-0000-0000-0000-000000000001';
delete from public.marke          where organisation_id = 'de000000-0000-0000-0000-000000000001';
delete from public.tarifzone      where organisation_id = 'de000000-0000-0000-0000-000000000001';
delete from public.austrittsart   where organisation_id = 'de000000-0000-0000-0000-000000000001';
delete from public.organisation   where id = 'de000000-0000-0000-0000-000000000001';

insert into public.organisation (id, name, probezeit_monate, befristung_monate,
                                 vollzeit_stunden, geringfuegig_grenze, max_stunden_tag, buero_email)
values ('de000000-0000-0000-0000-000000000001', 'Demo Fitness Gruppe', 1, 3, 40, 551.10, 10, 'personal@demo.invalid');

-- Die Firma bekommt neutrale Rollen (Trigger). Anzeigenamen wie bei einer Fitnesskette:
update public.rollen_recht set bezeichnung = 'Studioleitung'
  where organisation_id = 'de000000-0000-0000-0000-000000000001' and rolle = 'standortleitung';
update public.rollen_recht set bezeichnung = 'Regionalleitung'
  where organisation_id = 'de000000-0000-0000-0000-000000000001' and rolle = 'bereichsleitung';

insert into public.tarifzone (id, organisation_id, name) values
  ('de000000-0000-0000-0000-0000000000a1', 'de000000-0000-0000-0000-000000000001', 'Standard'),
  ('de000000-0000-0000-0000-0000000000a2', 'de000000-0000-0000-0000-000000000001', 'Wien');

insert into public.marke (id, organisation_id, name) values
  ('de000000-0000-0000-0000-0000000000b1', 'de000000-0000-0000-0000-000000000001', 'DemoFit');

insert into public.lohnverrechner (id, organisation_id, name, email) values
  ('de000000-0000-0000-0000-0000000000c1', 'de000000-0000-0000-0000-000000000001', 'Demo Lohnbüro', 'lohn@demo.invalid'),
  ('de000000-0000-0000-0000-0000000000c2', 'de000000-0000-0000-0000-000000000001', 'Demo Lohnbüro Wien', 'lohn-wien@demo.invalid'),
  ('de000000-0000-0000-0000-0000000000c3', 'de000000-0000-0000-0000-000000000001', 'Demo Lohnbüro Holding', 'lohn-holding@demo.invalid');

insert into public.gesellschaft (id, organisation_id, name, strasse, plz, ort, marke_id, lohnverrechner_id, ist_holding) values
  ('de000000-0000-0000-0000-0000000000d1', 'de000000-0000-0000-0000-000000000001', 'DemoFit Holding GmbH',
   'Musterstraße 1', '8010', 'Graz', 'de000000-0000-0000-0000-0000000000b1', 'de000000-0000-0000-0000-0000000000c3', true);
insert into public.gesellschaft (id, organisation_id, name, strasse, plz, ort, marke_id, lohnverrechner_id, holding_id) values
  ('de000000-0000-0000-0000-0000000000d2', 'de000000-0000-0000-0000-000000000001', 'DemoFit Steiermark GmbH',
   'Musterstraße 1', '8010', 'Graz', 'de000000-0000-0000-0000-0000000000b1', 'de000000-0000-0000-0000-0000000000c1',
   'de000000-0000-0000-0000-0000000000d1'),
  ('de000000-0000-0000-0000-0000000000d3', 'de000000-0000-0000-0000-000000000001', 'DemoFit Wien GmbH',
   'Musterstraße 1', '8010', 'Graz', 'de000000-0000-0000-0000-0000000000b1', 'de000000-0000-0000-0000-0000000000c2',
   'de000000-0000-0000-0000-0000000000d1');

insert into public.standort (id, organisation_id, gesellschaft_id, tarifzone_id, name, art, vertragsbezeichnung) values
  ('de000000-0000-0000-0000-0000000000e1', 'de000000-0000-0000-0000-000000000001', 'de000000-0000-0000-0000-0000000000d2',
   'de000000-0000-0000-0000-0000000000a1', 'Leoben', 'standort', 'DemoFit Leoben'),
  ('de000000-0000-0000-0000-0000000000e2', 'de000000-0000-0000-0000-000000000001', 'de000000-0000-0000-0000-0000000000d2',
   'de000000-0000-0000-0000-0000000000a1', 'Bruck an der Mur', 'standort', 'DemoFit Bruck an der Mur'),
  ('de000000-0000-0000-0000-0000000000e3', 'de000000-0000-0000-0000-000000000001', 'de000000-0000-0000-0000-0000000000d3',
   'de000000-0000-0000-0000-0000000000a2', 'Wien Mitte', 'standort', 'DemoFit Wien Mitte'),
  ('de000000-0000-0000-0000-0000000000e4', 'de000000-0000-0000-0000-000000000001', 'de000000-0000-0000-0000-0000000000d1',
   'de000000-0000-0000-0000-0000000000a1', 'Büro Graz', 'zentrale', 'Graz');

-- bereich: wo die Funktion arbeitet; anlegen_durch: wer außer dem Büro sie anlegen darf
insert into public.funktion (id, organisation_id, name, bereich, anlegen_durch, leiterzulage_moeglich) values
  ('de000000-0000-0000-0000-0000000000f1', 'de000000-0000-0000-0000-000000000001', 'Servicekraft',    'standort', '{standortleitung,bereichsleitung}', false),
  ('de000000-0000-0000-0000-0000000000f2', 'de000000-0000-0000-0000-000000000001', 'Studioleitung',   'standort', '{bereichsleitung}',               true),
  ('de000000-0000-0000-0000-0000000000f3', 'de000000-0000-0000-0000-000000000001', 'Reinigungskraft', 'standort', '{standortleitung,bereichsleitung}', false),
  ('de000000-0000-0000-0000-0000000000f4', 'de000000-0000-0000-0000-000000000001', 'Verwaltung',      'zentrale',  '{}',                              false),
  ('de000000-0000-0000-0000-0000000000f5', 'de000000-0000-0000-0000-000000000001', 'Regionalleitung', 'standort', '{}',                              true);

-- Erfundene Netto-Brutto-Werte (KEINE echte Berechnung!), 500 bis 2.500 € in 50-€-Schritten
insert into public.brutto_tabelle (organisation_id, tarifzone_id, netto, brutto, gueltig_ab)
select 'de000000-0000-0000-0000-000000000001', z.id, n,
       round(n * case when z.name = 'Wien' then 1.31 else 1.30 end, 2), date '2026-01-01'
from generate_series(500, 2500, 50) as n
cross join public.tarifzone z
where z.organisation_id = 'de000000-0000-0000-0000-000000000001';

insert into public.vorlage (organisation_id, funktion_id, typ, name, platzhalter) values
  ('de000000-0000-0000-0000-000000000001', 'de000000-0000-0000-0000-0000000000f1', 'dienstvertrag',
   'Arbeiterdienstvertrag Servicekraft (Demo)',
   '["gmbh_name","gmbh_strasse","gmbh_plz_ort","name","strasse","plz_ort","dienstantritt","befristung_ende","arbeitsort","brutto","beschaeftigungsart","wochenstunden","ort_datum_arbeitnehmer","ort_datum_arbeitgeber"]'),
  ('de000000-0000-0000-0000-000000000001', 'de000000-0000-0000-0000-0000000000f2', 'dienstvertrag',
   'Arbeiterdienstvertrag Studioleitung (Demo)',
   '["gmbh_name","gmbh_strasse","gmbh_plz_ort","name","strasse","plz_ort","dienstantritt","befristung_ende","arbeitsort","brutto","beschaeftigungsart","wochenstunden","ort_datum_arbeitnehmer","ort_datum_arbeitgeber"]'),
  ('de000000-0000-0000-0000-000000000001', null, 'einzelvereinbarung', 'Einzelvereinbarung Leiterzulage (Demo)',
   '["gmbh_name","gmbh_strasse","gmbh_plz_ort","name","strasse","plz_ort","dienstantritt","funktion","gueltig_ab","betrag","ort_datum_arbeitnehmer","ort_datum_arbeitgeber"]'),
  ('de000000-0000-0000-0000-000000000001', null, 'einzelvereinbarung', 'Einzelvereinbarung Sonderzahlungen (Demo)',
   '["gmbh_name","gmbh_strasse","gmbh_plz_ort","name","strasse","plz_ort","dienstantritt","gueltig_ab","ort_datum_arbeitnehmer","ort_datum_arbeitgeber"]');

commit;

-- Kontrolle
select 'GmbHs' as was, count(*) from public.gesellschaft where organisation_id = 'de000000-0000-0000-0000-000000000001'
union all select 'Standorte', count(*) from public.standort where organisation_id = 'de000000-0000-0000-0000-000000000001'
union all select 'Brutto-Zeilen', count(*) from public.brutto_tabelle where organisation_id = 'de000000-0000-0000-0000-000000000001'
union all select 'Vorlagen', count(*) from public.vorlage where organisation_id = 'de000000-0000-0000-0000-000000000001';

-- Onboarding-Unterlagen (Demo; die echte Liste pflegt die Firma in den Einstellungen)
insert into public.onboarding_unterlage (id, organisation_id, bezeichnung, reihenfolge, pflicht, gilt_fuer) values
  ('de000000-0000-0000-0000-0000000000b1', 'de000000-0000-0000-0000-000000000001', 'Einverständnis Stundenaufzeichnung', 1, true, 'beide'),
  ('de000000-0000-0000-0000-0000000000b2', 'de000000-0000-0000-0000-000000000001', 'Bildaufnahme', 2, true, 'beide'),
  ('de000000-0000-0000-0000-0000000000b3', 'de000000-0000-0000-0000-000000000001', 'Arbeitsanweisung', 3, true, 'beide'),
  ('de000000-0000-0000-0000-0000000000b4', 'de000000-0000-0000-0000-000000000001', 'Aushändigung Arbeitskleidung', 4, true, 'standort')
on conflict (id) do nothing;

-- Demo-Texte für die Unterschriftsmappe (erfunden; der echte Wortlaut wird vom Lohnverrechner geprüft)
insert into public.textbaustein (organisation_id, schluessel, titel, text, reihenfolge) values
  ('de000000-0000-0000-0000-000000000001', 'entgelt_faelligkeit', 'Fälligkeit des Entgelts', 'Das Entgelt wird monatlich im Nachhinein bis zum 5. des Folgemonats auf das bekanntgegebene Konto überwiesen. (Demo-Text)', 1),
  ('de000000-0000-0000-0000-000000000001', 'arbeitszeit_lage', 'Lage der Arbeitszeit', 'Die Lage der Arbeitszeit richtet sich nach dem Dienstplan des Studios. (Demo-Text)', 2),
  ('de000000-0000-0000-0000-000000000001', 'kuendigung', 'Kündigung', 'Für die Kündigung gelten die gesetzlichen Fristen und Termine. Während der Probezeit kann das Dienstverhältnis von beiden Seiten jederzeit gelöst werden. (Demo-Text)', 3),
  ('de000000-0000-0000-0000-000000000001', 'urlaub', 'Urlaub', 'Der Urlaubsanspruch richtet sich nach dem Urlaubsgesetz und beträgt 5 Wochen pro Arbeitsjahr. (Demo-Text)', 4),
  ('de000000-0000-0000-0000-000000000001', 'mitarbeitervorsorge', 'Mitarbeitervorsorgekasse', 'Demo Vorsorgekasse AG, Beispielgasse 3, 1010 Wien. (Demo-Text)', 5),
  ('de000000-0000-0000-0000-000000000001', 'sozialversicherung', 'Sozialversicherung', 'Österreichische Gesundheitskasse (ÖGK). (Demo-Text)', 6)
on conflict do nothing;
update public.onboarding_unterlage set text = 'Ich bestätige, dass ich darüber informiert wurde, wie die Arbeitszeit aufgezeichnet wird, und dass ich meine Stunden vollständig und wahrheitsgemäß erfasse. (Demo-Text)' where id = 'de000000-0000-0000-0000-0000000000b1' and text = '';
update public.onboarding_unterlage set text = 'Ich bin einverstanden, dass im Rahmen meiner Tätigkeit Fotos und Videos von mir gemacht und für die Darstellung des Studios verwendet werden. Die Einwilligung ist freiwillig und jederzeit für die Zukunft widerrufbar. (Demo-Text)' where id = 'de000000-0000-0000-0000-0000000000b2' and text = '';
update public.onboarding_unterlage set text = 'Ich habe die Arbeitsanweisung erhalten und gelesen (Arbeitskleidung, Namensschild, Verhalten gegenüber Mitgliedern, Videoüberwachung im Studio). (Demo-Text)' where id = 'de000000-0000-0000-0000-0000000000b3' and text = '';
update public.onboarding_unterlage set text = 'Ich bestätige den Erhalt der Arbeitskleidung (2 T-Shirts, 1 Namensschild) und verpflichte mich, sie beim Austritt zurückzugeben. (Demo-Text)' where id = 'de000000-0000-0000-0000-0000000000b4' and text = '';

-- Dienstvertrag (Migration 043): Tätigkeit je Funktion und eine Demo-Vorlage für die ganze Firma.
-- Erfundene Demo-Texte, angelehnt an vorlagen/demo/Dienstvertrag_Servicekraft.docx. Den echten Wortlaut
-- liefert die Firma bzw. ein Jurist. Die Vorlage legt die Datenbank sonst nur über vertragsvorlage_speichern an.
update public.funktion set taetigkeit = case id
    when 'de000000-0000-0000-0000-0000000000f1' then 'Betreuung und Beratung der Mitglieder, Empfang und Check-in, Probetrainings, Verkauf von Mitgliedschaften und Getränken, Sauberkeit auf der Trainingsfläche.'
    when 'de000000-0000-0000-0000-0000000000f2' then 'Leitung des Studios: Dienstplan, Einschulung neuer Mitarbeiter, Mitgliederbetreuung, Kassenführung und Ansprechperson für die Zentrale.'
    when 'de000000-0000-0000-0000-0000000000f3' then 'Reinigung der Trainingsflächen, Geräte, Garderoben und Sanitärräume nach Reinigungsplan.'
    when 'de000000-0000-0000-0000-0000000000f4' then 'Allgemeine Verwaltungsaufgaben in der Zentrale, Ablage, Telefon und E-Mail, Unterstützung des Personalbüros.'
    when 'de000000-0000-0000-0000-0000000000f5' then 'Betreuung mehrerer Studios in der Region, Unterstützung der Studioleitungen, Kontrolle der Standards.'
  end
  where organisation_id = 'de000000-0000-0000-0000-000000000001' and taetigkeit = '';

-- Organigramm (Migration 047): Studioleitung und Regionalleitung erscheinen
update public.funktion set organigramm = case id
    when 'de000000-0000-0000-0000-0000000000f2' then 'standort'
    when 'de000000-0000-0000-0000-0000000000f5' then 'region'
  end
  where organisation_id = 'de000000-0000-0000-0000-000000000001';

insert into public.vertragsvorlage (id, organisation_id, name) values
  ('de000000-0000-0000-0000-000000000071', 'de000000-0000-0000-0000-000000000001', 'Dienstvertrag allgemein (Demo)')
on conflict (id) do nothing;
insert into public.vertragsabschnitt (vorlage_id, organisation_id, reihenfolge, titel, text, bedingung)
select 'de000000-0000-0000-0000-000000000071', 'de000000-0000-0000-0000-000000000001', r, t, x, b from (values
  (1, 'Beginn und Dauer', 'Das Dienstverhältnis zwischen {{arbeitgeber}} und {{anrede}} {{vorname}} {{nachname}} beginnt am {{eintritt}} und wird auf unbestimmte Zeit abgeschlossen. (Demo-Text)', 'unbefristet'),
  (2, 'Beginn und Dauer', 'Das Dienstverhältnis zwischen {{arbeitgeber}} und {{anrede}} {{vorname}} {{nachname}} beginnt am {{eintritt}} und ist bis {{befristet_bis}} befristet. Es endet mit diesem Tag, ohne dass es einer Kündigung bedarf. (Demo-Text)', 'befristet'),
  (3, 'Probezeit', 'Die Probezeit beträgt {{probezeit}}. In dieser Zeit kann das Dienstverhältnis von beiden Seiten jederzeit ohne Angabe von Gründen gelöst werden. (Demo-Text)', 'immer'),
  (4, 'Arbeitsort', 'Der gewöhnliche Arbeitsort ist {{arbeitsort}}. Der Arbeitgeber kann den Arbeitnehmer vorübergehend auch an anderen Standorten einsetzen. (Demo-Text)', 'immer'),
  (5, 'Tätigkeit', 'Der Arbeitnehmer wird als {{funktion}} beschäftigt. Zu den Aufgaben gehören: {{taetigkeit}} (Demo-Text)', 'immer'),
  (6, 'Arbeitszeit', 'Die Beschäftigung erfolgt in {{beschaeftigungsart}} im Ausmaß von {{wochenstunden}} Stunden pro Woche an {{arbeitstage}} Tagen. Die Lage der Arbeitszeit richtet sich nach dem Dienstplan. (Demo-Text)', 'immer'),
  (7, 'Mehrarbeit bei Teilzeit', 'Mehrarbeit über das vereinbarte Ausmaß hinaus wird nur auf Anordnung geleistet und nach den gesetzlichen Bestimmungen abgegolten. (Demo-Text)', 'teilzeit'),
  (8, 'Entgelt', 'Das Entgelt beträgt {{brutto}}. Es wird bis zum 5. des Folgemonats auf das bekanntgegebene Konto überwiesen. (Demo-Text)', 'immer'),
  (9, 'Zulagen', 'Zusätzlich gebühren folgende Zulagen: {{zulagen}}. (Demo-Text)', 'zulage'),
  (10, 'Sonderzahlungen', 'Sonderzahlungen: {{sonderzahlungen}}. (Demo-Text)', 'immer'),
  (11, 'Geringfügige Beschäftigung', 'Das Entgelt liegt unter der Geringfügigkeitsgrenze. Der Arbeitnehmer meldet weitere Beschäftigungen umgehend. (Demo-Text)', 'geringfuegig'),
  (12, 'Urlaub', 'Der Urlaubsanspruch richtet sich nach dem Urlaubsgesetz. (Demo-Text)', 'immer'),
  (13, 'Verschwiegenheit', 'Der Arbeitnehmer behandelt Betriebs- und Geschäftsgeheimnisse sowie Daten der Mitglieder vertraulich, auch nach dem Ende des Dienstverhältnisses. (Demo-Text)', 'immer'),
  (14, 'Schlussbestimmungen', 'Änderungen dieses Vertrags bedürfen der Schriftform. Der Arbeitnehmer hat eine Ausfertigung dieses Vertrags erhalten. (Demo-Text)', 'immer')
) as a(r, t, x, b)
on conflict (vorlage_id, reihenfolge) do nothing;

-- Demo-Firma: Dienstvertrag in der Mappe einschalten (erst nach dem Zusammenführen der Oberfläche,
-- siehe Handbuch; eine ältere App kennt den Schritt sonst nicht)
-- update public.organisation set vertrag_in_mappe = true where id = 'de000000-0000-0000-0000-000000000001';
