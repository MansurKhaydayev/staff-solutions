-- Demo-Zugang (Migration 048): eigene Demo-Firma anlegen, nach Ablauf gesperrt, dann gelöscht
begin;
do $$
declare
  besucher uuid := gen_random_uuid();
  fremd uuid := testhilfe.benutzer('hr');
  org uuid; liste uuid[]; n int; m int; ende timestamptz;
  waise uuid := gen_random_uuid(); fremd_waise uuid := gen_random_uuid(); ende_text text;
begin
  insert into auth.users (id, email, aud, role, raw_app_meta_data) values (besucher, 'demo-' || left(besucher::text, 8) || '@test.invalid', 'authenticated', 'authenticated', '{"demo": true}');

  -- Nur der Dienst-Schlüssel darf Demos anlegen
  perform testhilfe.als(fremd);
  perform testhilfe.erwarte_fehler(format('select public.demo_firma_anlegen(%L, ''X'')', besucher), 'permission denied');
  perform testhilfe.erwarte_fehler('select public.demo_platz_reservieren(''ip'')', 'permission denied');
  perform testhilfe.zurueck();

  -- Höchstzahl je Anschluss: 3 pro Tag; ohne bekannte Adresse zählt nur die Gesamtgrenze
  perform testhilfe.als_dienst();
  perform public.demo_platz_reservieren('ip-test');
  perform public.demo_platz_reservieren('ip-test');
  perform public.demo_platz_reservieren('ip-test');
  perform testhilfe.erwarte_fehler('select public.demo_platz_reservieren(''ip-test'')', 'mehrere Demos');
  perform public.demo_platz_reservieren(null);
  perform public.demo_platz_reservieren(null);
  perform public.demo_platz_reservieren(null);
  perform public.demo_platz_reservieren(null);
  select a.organisation_id, a.angemeldet into org, liste from public.demo_firma_anlegen(besucher, 'Muster Studios') a;
  perform testhilfe.zurueck();

  perform testhilfe.pruefe((select name from public.organisation where id = org) = 'Muster Studios', 'Firmenname übernommen');
  perform testhilfe.pruefe((select demo_bis from public.organisation where id = org) between now() + interval '6 days 23 hours' and now() + interval '7 days 1 hour', 'Demo gilt 7 Tage');
  perform testhilfe.pruefe((select rolle from public.profil where user_id = besucher) = 'admin', 'Besucher ist Admin');
  perform testhilfe.pruefe((select count(*) from public.standort where organisation_id = org) = 4, 'Studios kopiert');
  perform testhilfe.pruefe((select count(*) from public.gesellschaft where organisation_id = org and holding_id is not null) = 2, 'Holding-Verweise kopiert');
  perform testhilfe.pruefe(not exists (select 1 from public.standort s join public.gesellschaft g on g.id = s.gesellschaft_id
    where s.organisation_id = org and g.organisation_id <> org), 'Studios zeigen auf eigene GmbHs');
  perform testhilfe.pruefe((select count(*) from public.vertragsabschnitt where organisation_id = org) = 14, 'Dienstvertrag kopiert');
  perform testhilfe.pruefe((select count(*) from public.brutto_tabelle where organisation_id = org) > 0, 'Brutto-Tabelle kopiert');
  perform testhilfe.pruefe((select bezeichnung from public.rollen_recht where organisation_id = org and rolle = 'standortleitung') = 'Studioleitung', 'Anzeigenamen der Rollen');
  select count(*) into n from public.dienstverhaeltnis where organisation_id = org;
  perform testhilfe.pruefe(n = 30, format('30 erfundene Mitarbeiter (%s)', n));
  perform testhilfe.pruefe((select count(*) from public.dienstverhaeltnis where organisation_id = org and austritt is not null) = 7, 'einige ausgetreten');
  perform testhilfe.pruefe((select count(*) from public.dienstverhaeltnis where organisation_id = org and eintritt > current_date) = 3, 'drei kommen noch');
  perform testhilfe.pruefe((select count(*) from public.vertragsstand where organisation_id = org) = 30, 'Vertragsstand je Dienstverhältnis');
  perform testhilfe.pruefe(array_length(liste, 1) = 26, 'angemeldet: alle außer den neuesten');

  -- Als Besucher: sieht die eigene Demo, nicht die Vorlage
  perform testhilfe.als(besucher);
  perform testhilfe.pruefe(app.organisation_id() = org, 'Besucher arbeitet in seiner Demo');
  select count(*) into m from public.mitarbeiter_verzeichnis();
  perform testhilfe.pruefe(m = 30, format('Verzeichnis zeigt 30 (%s)', m));
  perform testhilfe.pruefe(public.mein_demo_ende() > now(), 'Demo-Ende sichtbar');
  -- Lücke geschlossen: der Demo-Admin kann sein Ablaufdatum nicht verschieben oder löschen
  perform testhilfe.erwarte_fehler(format('update public.organisation set demo_bis = null where id = %L', org), 'nicht geändert');
  perform testhilfe.erwarte_fehler(format('update public.organisation set demo_bis = now() + interval ''1 year'' where id = %L', org), 'nicht geändert');
  update public.organisation set name = 'Neuer Name' where id = org;  -- andere Firmendaten bleiben änderbar
  perform testhilfe.pruefe((select name from public.organisation where id = org) = 'Neuer Name', 'Firmenname änderbar');
  perform testhilfe.zurueck();
  perform testhilfe.als(fremd);
  perform testhilfe.pruefe(public.mein_demo_ende() is null, 'echte Firma: keine Demo');
  perform testhilfe.pruefe(not exists (select 1 from public.mitarbeiter where organisation_id = org), 'andere Firma sieht die Demo nicht');
  perform testhilfe.zurueck();

  -- Zweite Demo für denselben Zugang geht nicht
  perform testhilfe.als_dienst();
  perform testhilfe.erwarte_fehler(format('select public.demo_firma_anlegen(%L, ''X'')', besucher), 'schon zu einer Firma');
  perform testhilfe.zurueck();

  -- Anmeldebestätigungen eintragen
  perform testhilfe.als_dienst();
  perform public.demo_anmeldungen_eintragen(org, liste, 'demo.pdf', repeat('a', 64), 1234);
  perform testhilfe.zurueck();
  perform testhilfe.als(besucher);
  perform testhilfe.pruefe((select count(*) from public.mitarbeiter_verzeichnis() v where v.angemeldet) = 26, 'als angemeldet gezählt');
  perform testhilfe.zurueck();

  -- Echte Firma lässt sich nicht als Demo löschen
  perform testhilfe.erwarte_fehler('select app.demo_loeschen(''de000000-0000-0000-0000-000000000001'')', 'keine Demo-Firma');

  -- Ablauf: Zugriff gesperrt, steht in der Liste zum Löschen
  update public.organisation set demo_bis = now() - interval '1 minute' where id = org;
  perform testhilfe.als(besucher);
  perform testhilfe.pruefe(app.organisation_id() is null, 'abgelaufen: keine Firma mehr');
  perform testhilfe.pruefe(not exists (select 1 from public.mitarbeiter), 'abgelaufen: keine Daten');
  perform testhilfe.pruefe(public.mein_demo_ende() < now(), 'abgelaufen: Ende bleibt lesbar');
  -- Die Schnittstelle lehnt jede Anfrage ab (auch Funktionen, die die Firma direkt aus profil lesen) …
  perform set_config('request.path', '/rpc/mitarbeiter_verzeichnis', true);
  perform testhilfe.erwarte_fehler('select public.demo_sperre()', 'Deine Demo ist abgelaufen');
  perform set_config('request.path', 'mitarbeiter', true);
  perform testhilfe.erwarte_fehler('select public.demo_sperre()', 'Deine Demo ist abgelaufen');
  -- PostgREST braucht in DETAIL „status“ und „headers“, sonst wird aus dem 403 ein 500
  begin
    perform public.demo_sperre();
  exception when others then
    get stacked diagnostics ende_text = pg_exception_detail;
  end;
  perform testhilfe.pruefe(coalesce((ende_text::jsonb ->> 'status') = '403' and (ende_text::jsonb ? 'headers'), false), 'Sperre antwortet mit 403');
  -- … außer der Frage nach dem Ende, damit die Anmeldung es erklären kann
  perform set_config('request.path', '/rpc/mein_demo_ende', true);
  perform public.demo_sperre();
  perform set_config('request.path', '', true);
  perform testhilfe.zurueck();
  perform testhilfe.als_dienst();
  perform testhilfe.pruefe(exists (select 1 from public.demo_abgelaufen() a where a.organisation_id = org and besucher = any (a.benutzer)), 'in der Löschliste');
  perform testhilfe.pruefe((select demo_loeschversuch from public.organisation where id = org) is not null, 'Löschversuch vermerkt');
  perform public.demo_loeschen(org);
  perform testhilfe.zurueck();
  perform testhilfe.pruefe(not exists (select 1 from public.organisation where id = org), 'Firma gelöscht');
  perform testhilfe.pruefe(not exists (select 1 from public.mitarbeiter where organisation_id = org), 'Mitarbeiter gelöscht');
  perform testhilfe.pruefe(not exists (select 1 from public.audit_log where organisation_id = org), 'Protokoll gelöscht');
  perform testhilfe.pruefe(not exists (select 1 from public.profil where user_id = besucher), 'Profil gelöscht');
  perform testhilfe.pruefe(not exists (select 1 from auth.users where id = besucher), 'Zugang gelöscht');
  perform testhilfe.pruefe(exists (select 1 from auth.users where id = fremd), 'fremder Zugang bleibt');
  perform testhilfe.pruefe(exists (select 1 from public.organisation where id = 'de000000-0000-0000-0000-000000000001'), 'Vorlage bleibt');


  -- Sperre gilt nicht für laufende Demos und echte Firmen
  perform testhilfe.als(fremd);
  perform set_config('request.path', 'mitarbeiter', true);
  perform public.demo_sperre();
  perform testhilfe.zurueck();
  perform testhilfe.pruefe(exists (select 1 from pg_db_role_setting s join pg_roles r on r.oid = s.setrole
    where r.rolname = 'authenticator' and 'pgrst.db_pre_request=public.demo_sperre' = any (s.setconfig)), 'Sperre an der Schnittstelle eingerichtet');

  -- Reste: Demo-Zugang ohne Firma (älter als 1 Tag) wird gelöscht, andere Zugänge bleiben
  -- fremd_waise hat das Merkmal nur in user_metadata (das kann jeder selbst setzen): zählt nicht
  insert into auth.users (id, email, aud, role, raw_app_meta_data, raw_user_meta_data, created_at) values
    (waise, 'waise-' || left(waise::text, 8) || '@test.invalid', 'authenticated', 'authenticated', '{"demo": true}', '{}', now() - interval '2 days'),
    (fremd_waise, 'echt-' || left(fremd_waise::text, 8) || '@test.invalid', 'authenticated', 'authenticated', '{}', '{"demo": true}', now() - interval '2 days');
  insert into app.demo_anfrage (ip_hash, angelegt_am) values ('alt', now() - interval '3 days');
  perform app.demo_reste_loeschen();
  perform testhilfe.pruefe(not exists (select 1 from auth.users where id = waise), 'Demo-Zugang ohne Firma gelöscht');
  perform testhilfe.pruefe(exists (select 1 from auth.users where id = fremd_waise), 'anderer Zugang ohne Firma bleibt');
  perform testhilfe.pruefe(not exists (select 1 from app.demo_anfrage where ip_hash = 'alt'), 'alte Prüfwerte gelöscht');
  perform testhilfe.pruefe(exists (select 1 from app.demo_anfrage where ip_hash = 'ip-test'), 'neue Prüfwerte bleiben');
  perform testhilfe.pruefe((select count(*) from cron.job where jobname in ('demo-aufraeumen', 'demo-reste-loeschen') and schedule like '% * * * *') = 2, 'Zeitpläne stündlich angelegt');

  -- 049: Wert für das Aufräumen liegt im Vault, nur die Datenbank kennt ihn
  perform testhilfe.pruefe(exists (select 1 from vault.secrets where name = 'demo_aufraeumen'), 'Aufräum-Wert im Vault angelegt');
  perform testhilfe.pruefe(app.demo_aufraeumen_erlaubt((select decrypted_secret from vault.decrypted_secrets where name = 'demo_aufraeumen')), 'richtiger Aufräum-Wert erlaubt');
  perform testhilfe.pruefe(not app.demo_aufraeumen_erlaubt('falsch') and not app.demo_aufraeumen_erlaubt('') and not coalesce(app.demo_aufraeumen_erlaubt(null), false), 'falscher oder leerer Wert abgelehnt');
  perform testhilfe.pruefe(not has_function_privilege('anon', 'public.demo_aufraeumen_erlaubt(text)', 'execute') and not has_function_privilege('authenticated', 'public.demo_aufraeumen_erlaubt(text)', 'execute'), 'Prüfung nur für den Dienst');

  raise notice 'Demo-Zugang: alle Prüfungen bestanden';
end $$;
rollback;
