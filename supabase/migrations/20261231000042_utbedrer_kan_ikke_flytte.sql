-- =============================================================================
-- Utbedrer (ekstern) kan bare oppdatere status/lukking på egne avvik og ordre.
-- Før: RLS sjekket bare at raden var i egen org, så en utbedrer kunne via API-et
-- flytte et avvik til et annet anlegg eller en ordre til et annet bygg
-- (ingen datalekkasje, men feil data hos kontoret). Appen endrer aldri disse feltene.
-- =============================================================================

-- Én funksjon per tabell: PL/pgSQL kan ikke slå opp felt som ikke finnes i NEW.
create or replace function public.ik_guard_utbedrer_deviation()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if public.auth_role() = 'utbedrer' and (
       new.installation_id is distinct from old.installation_id
    or new.inspection_id is distinct from old.inspection_id
    or new.inspection_result_id is distinct from old.inspection_result_id
    or new.work_order_id is distinct from old.work_order_id
    or new.kind is distinct from old.kind
    or new.number is distinct from old.number) then
    raise exception 'Utbedrer kan ikke flytte avvik eller endre hvilken ordre/kontroll det hører til' using errcode = '42501';
  end if;
  return new;
end $$;

create or replace function public.ik_guard_utbedrer_order()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if public.auth_role() = 'utbedrer' and (
       new.building_id is distinct from old.building_id
    or new.assignee_id is distinct from old.assignee_id
    or new.number is distinct from old.number) then
    raise exception 'Utbedrer kan ikke flytte ordre eller endre hvem den er tildelt' using errcode = '42501';
  end if;
  return new;
end $$;

create or replace function public.ik_guard_utbedrer_action()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if public.auth_role() = 'utbedrer' and new.deviation_id is distinct from old.deviation_id then
    raise exception 'Utbedrer kan ikke flytte utbedringer til et annet avvik' using errcode = '42501';
  end if;
  return new;
end $$;

drop trigger if exists ik_07_guard_utbedrer on public.deviations;
create trigger ik_07_guard_utbedrer before update on public.deviations
  for each row execute function public.ik_guard_utbedrer_deviation();
drop trigger if exists ik_07_guard_utbedrer on public.work_orders;
create trigger ik_07_guard_utbedrer before update on public.work_orders
  for each row execute function public.ik_guard_utbedrer_order();
drop trigger if exists ik_07_guard_utbedrer on public.deviation_actions;
create trigger ik_07_guard_utbedrer before update on public.deviation_actions
  for each row execute function public.ik_guard_utbedrer_action();
