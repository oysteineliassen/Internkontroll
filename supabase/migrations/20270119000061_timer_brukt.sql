-- =============================================================================
-- 61: Timer brukt på hver kontroll (inkludert rapportering), til årsrapporten per tekniker.
-- Nummer 60 er holdt av til «Sendte rapporter», som ikke er laget ferdig.
-- Endrer ingen kontroller som finnes fra før. Kan kjøres flere ganger.
-- =============================================================================
alter table public.inspections add column if not exists hours_spent numeric(6, 1);

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'inspections_hours_spent_check' and conrelid = 'public.inspections'::regclass) then
    alter table public.inspections add constraint inspections_hours_spent_check check (hours_spent >= 0);
  end if;
end $$;

comment on column public.inspections.hours_spent is 'Timer brukt på kontrollen, inkludert rapportering. Telles på den som står i performed_by.';

select 'Klar' as status, count(*) as kontroller, count(hours_spent) as med_timer from public.inspections where deleted_at is null;
