-- =============================================================================
-- Forvalter skal lese, lukke avvik, kommentere og lage ordre – ikke mer.
-- Før: tilgangsreglene (migrasjon 28) slapp gjennom alle felt, så en forvalter
-- kunne endre tittel og grad på avvik og slette avvik og ordre hos egne kunder.
--  * Avvik:       bare status/lukking og hvilken ordre avviket ligger i.
--  * Utbedringer: bare egne kommentarer kan rettes. Ingen kan slettes eller flyttes.
--  * Ordre:       kan endres og lukkes som før, men ikke slettes.
-- Andre felt beholder verdien de hadde (samme måte som for utbedrer), så en synk
-- fra telefonen ikke stopper opp.
-- =============================================================================

-- Ikke security definer: ordren slås opp med forvalterens egen tilgang.
create or replace function public.ik_guard_forvalter()
returns trigger language plpgsql set search_path = public as $$
declare
  v_keep text[] := array['client_updated_at', 'updated_at', 'updated_by'];
begin
  if auth.uid() is null or not public.is_forvalter() then return new; end if;

  if tg_table_name = 'deviations' then
    if new.work_order_id is not null and new.work_order_id is distinct from old.work_order_id
       and not exists (select 1 from public.work_orders o where o.id = new.work_order_id) then
      raise exception 'Du har ikke tilgang til ordren' using errcode = '42501';
    end if;
    return jsonb_populate_record(new, to_jsonb(old) - (v_keep || array['status', 'closed_at', 'closed_by', 'work_order_id']));
  elsif tg_table_name = 'deviation_actions' then
    if old.performed_by is not distinct from auth.uid() then v_keep := v_keep || 'comment'::text; end if;
    return jsonb_populate_record(new, to_jsonb(old) - v_keep);
  end if;

  new.deleted_at := old.deleted_at; -- work_orders
  return new;
end $$;

revoke all on function public.ik_guard_forvalter() from public;

drop trigger if exists ik_08_guard_forvalter on public.deviations;
create trigger ik_08_guard_forvalter before update on public.deviations
  for each row execute function public.ik_guard_forvalter();
drop trigger if exists ik_08_guard_forvalter on public.deviation_actions;
create trigger ik_08_guard_forvalter before update on public.deviation_actions
  for each row execute function public.ik_guard_forvalter();
drop trigger if exists ik_08_guard_forvalter on public.work_orders;
create trigger ik_08_guard_forvalter before update on public.work_orders
  for each row execute function public.ik_guard_forvalter();
