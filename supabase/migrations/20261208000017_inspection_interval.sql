-- =============================================================================
-- Intervall på kontroller: når en kontroll med intervall (måneder) fullføres,
-- planlegges neste kontroll automatisk (status «planlagt»), med samme anlegg,
-- mal, tittel og personer. Den må startes manuelt i appen før den blir «pågår».
--
--  - Neste kontrollmåned = planlagt måned (eller fullført-måned) + intervall,
--    så rytmen holdes selv om kontrollen ble utført litt sent.
--  - Sjekkpunkter hentes fra malen, vedlegg kopieres fra den fullførte kontrollen
--    (verdier beholdes, status/svar nullstilles – som ved planlegging fra nettsiden).
--  - previous_inspection_id hindrer dobbel planlegging. Slettes den planlagte,
--    lages den ikke på nytt.
--  - Settes intervall på en kontroll som allerede er fullført, planlegges neste da.
-- =============================================================================

alter table public.inspections
  add column if not exists interval_months        integer check (interval_months between 1 and 120),
  add column if not exists previous_inspection_id uuid references public.inspections(id);

create unique index if not exists inspections_previous_uq
  on public.inspections (previous_inspection_id) where previous_inspection_id is not null;

create or replace function public.ik_plan_next_inspection()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_base date;
  v_next date;
  v_id   uuid := gen_random_uuid();
begin
  if new.status <> 'fullfort' or new.interval_months is null or new.deleted_at is not null then
    return null;
  end if;
  if exists (select 1 from public.inspections where previous_inspection_id = new.id) then
    return null;
  end if;

  v_base := coalesce(
    case when new.planned_year is not null then make_date(new.planned_year, coalesce(new.planned_month, 1), 1) end,
    date_trunc('month', coalesce(new.completed_at, now()))::date);
  v_next := (v_base + make_interval(months => new.interval_months))::date;

  insert into public.inspections (
    id, org_id, installation_id, template_id, schedule_task_id, title, status, started_at,
    planned_year, planned_month, performed_by, responsible_id, observer_id, hour_estimate,
    is_self_check, declaration, purpose, regulation_level, interval_months, previous_inspection_id, updated_by)
  values (
    v_id, new.org_id, new.installation_id, new.template_id, new.schedule_task_id, new.title, 'planlagt', null,
    extract(year from v_next)::int, extract(month from v_next)::int, new.performed_by, new.responsible_id,
    new.observer_id, new.hour_estimate, new.is_self_check, new.declaration, new.purpose, new.regulation_level,
    new.interval_months, new.id, new.updated_by);

  -- Sjekkpunkter fra malen (øyeblikksbilde, som ved planlegging fra nettsiden)
  if new.template_id is not null then
    insert into public.inspection_results (
      org_id, inspection_id, checklist_item_id, sort_order, section, item_text, regulation_ref,
      measurement_type, measurement_unit, limit_min, limit_max)
    select new.org_id, v_id, it.id, it.sort_order, it.section, it.text, it.regulation_ref,
           it.measurement_type, it.measurement_unit, it.limit_min, it.limit_max
      from public.checklist_items it
     where it.template_id = new.template_id and it.deleted_at is null
     order by it.sort_order;
  end if;

  -- Vedlegg fra den fullførte kontrollen: verdier beholdes, status/svar nullstilles
  insert into public.inspection_forms (org_id, inspection_id, template_id, title, kind, definition, data, sort_order)
  select new.org_id, v_id, f.template_id, f.title, f.kind, f.definition,
         case f.kind
           when 'fields' then jsonb_build_object('values', coalesce(f.data->'values', '{}'::jsonb))
           when 'table' then jsonb_build_object('rows', coalesce((
             select jsonb_agg(jsonb_build_object('id', gen_random_uuid()::text, 'values', coalesce(r->'values', '{}'::jsonb), 'status', null))
               from jsonb_array_elements(coalesce(f.data->'rows', '[]'::jsonb)) r), '[]'::jsonb))
           else jsonb_build_object('answers', '{}'::jsonb)
         end,
         f.sort_order
    from public.inspection_forms f
   where f.inspection_id = new.id and f.deleted_at is null;

  return null;
end;
$$;

drop trigger if exists ik_40_plan_next_inspection on public.inspections;
create trigger ik_40_plan_next_inspection after insert or update on public.inspections
  for each row execute function public.ik_plan_next_inspection();
