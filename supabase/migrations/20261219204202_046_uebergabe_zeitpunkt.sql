-- Übergabe-Wahl: genauer Zeitpunkt je Zeile, damit bei zwei Wahlen kurz hintereinander die letzte gilt
alter table public.unterlagen_uebergabe alter column erfasst_am set default clock_timestamp();
