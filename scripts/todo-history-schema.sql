-- Planer: seit wann eine Aufgabe offen ist und wann sie erledigt wurde.
--
-- Nur zwei zusätzliche, leere Spalten. Bestehende Zeilen, Werte und Rechte
-- bleiben unverändert, mehrfaches Ausführen schadet nicht. Die App läuft auch
-- ohne diese Spalten, zeigt dann aber "offen seit" nicht an.
--
-- Rückgängig: alter table private.todo_tasks drop column rolled_from, drop column completed_at;

alter table private.todo_tasks add column if not exists rolled_from date;
alter table private.todo_tasks add column if not exists completed_at timestamptz;

notify pgrst, 'reload schema';
