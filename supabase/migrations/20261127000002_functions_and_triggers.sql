-- =============================================================================
-- Hjelpefunksjoner for RLS og forretningsregler i triggere
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Hvem er innlogget bruker?  (security definer: leser profiles uten RLS-rekursjon)
-- -----------------------------------------------------------------------------
create or replace function public.auth_org_id()
returns uuid language sql stable security definer set search_path = public as $$
  select org_id from public.profiles
  where id = auth.uid() and active and deleted_at is null
$$;

create or replace function public.auth_role()
returns text language sql stable security definer set search_path = public as $$
  select role from public.profiles
  where id = auth.uid() and active and deleted_at is null
$$;

create or replace function public.auth_customer_id()
returns uuid language sql stable security definer set search_path = public as $$
  select customer_id from public.profiles
  where id = auth.uid() and active and deleted_at is null and role = 'kunde'
$$;

create or replace function public.is_staff()
returns boolean language sql stable as $$
  select coalesce(public.auth_role() in ('admin', 'tekniker'), false)
$$;

create or replace function public.is_admin()
returns boolean language sql stable as $$
  select coalesce(public.auth_role() = 'admin', false)
$$;

-- -----------------------------------------------------------------------------
-- Ny bruker i auth.users → profil.
-- org_id og rolle kan settes via app_metadata ({"org_id": "...", "role": "admin"})
-- eller etterpå med SQL (se README).
-- -----------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_org  uuid := nullif(new.raw_app_meta_data ->> 'org_id', '')::uuid;
  v_role text := coalesce(nullif(new.raw_app_meta_data ->> 'role', ''), 'tekniker');
begin
  insert into public.profiles (id, org_id, email, full_name, role)
  values (new.id, v_org, new.email,
          coalesce(new.raw_user_meta_data ->> 'full_name', new.email),
          v_role)
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- -----------------------------------------------------------------------------
-- Profiler: bare admin kan endre rolle, org, kundekobling og aktiv-status.
-- -----------------------------------------------------------------------------
create or replace function public.ik_guard_profile()
returns trigger language plpgsql as $$
begin
  if auth.uid() is not null and not public.is_admin() then
    if new.role is distinct from old.role
       or new.org_id is distinct from old.org_id
       or new.customer_id is distinct from old.customer_id
       or new.active is distinct from old.active
       or new.deleted_at is distinct from old.deleted_at then
      raise exception 'Kun admin kan endre rolle/organisasjon/status' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

create trigger ik_06_guard_profile before update on public.profiles
  for each row execute function public.ik_guard_profile();

-- -----------------------------------------------------------------------------
-- Sletting (deleted_at) av kunder, bygg, anlegg og maler: kun admin.
-- RLS kan ikke sammenligne gammel/ny verdi, derfor trigger.
-- -----------------------------------------------------------------------------
create or replace function public.ik_guard_soft_delete()
returns trigger language plpgsql as $$
begin
  if auth.uid() is not null
     and new.deleted_at is not null
     and (tg_op = 'INSERT' or old.deleted_at is null)
     and not public.is_admin() then
    raise exception 'Kun admin kan slette i %', tg_table_name using errcode = '42501';
  end if;
  return new;
end;
$$;

do $$
declare t text;
begin
  foreach t in array array['customers', 'buildings', 'installations',
                           'checklist_templates', 'checklist_items'] loop
    execute format(
      'create trigger ik_07_guard_soft_delete before insert or update on public.%I
         for each row execute function public.ik_guard_soft_delete()', t);
  end loop;
end;
$$;

-- -----------------------------------------------------------------------------
-- Løpenummer på avvik (per organisasjon). Tildeles ved første insert.
-- NB: BEFORE INSERT kjøres også for upsert av eksisterende rader, derfor
-- sjekker vi om raden finnes fra før for å unngå hull i nummerserien.
-- -----------------------------------------------------------------------------
create or replace function public.ik_deviation_number()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if not exists (select 1 from public.deviations where id = new.id) then
      insert into public.org_counters (org_id, name, value)
      values (new.org_id, 'deviation', 1)
      on conflict (org_id, name) do update set value = public.org_counters.value + 1
      returning value into new.number;
    end if;
  else
    new.number := old.number;   -- nummeret kan aldri endres av klient
  end if;
  return new;
end;
$$;

create trigger ik_20_deviation_number before insert or update on public.deviations
  for each row execute function public.ik_deviation_number();

-- -----------------------------------------------------------------------------
-- Årshjul: når en kontroll knyttet til en årshjuloppgave fullføres, skrives
-- neste forfall fram med ÉN periode fra forrige forfall (fast rytme).
-- last_inspection_id hindrer dobbel framskriving om kontrollen gjenåpnes.
-- -----------------------------------------------------------------------------
create or replace function public.ik_advance_schedule()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'fullfort'
     and new.schedule_task_id is not null
     and new.deleted_at is null
     and (tg_op = 'INSERT' or old.status is distinct from 'fullfort') then
    update public.schedule_tasks st
       set next_due = (coalesce(st.next_due, (coalesce(new.completed_at, now()))::date)
                       + make_interval(months => st.interval_months))::date,
           last_done_at = coalesce(new.completed_at, now()),
           last_inspection_id = new.id,
           -- serverendring skal vinne over eldre klientendringer
           client_updated_at = greatest(st.client_updated_at, clock_timestamp())
     where st.id = new.schedule_task_id
       and st.last_inspection_id is distinct from new.id;
  end if;
  return null;
end;
$$;

create trigger ik_30_advance_schedule after insert or update on public.inspections
  for each row execute function public.ik_advance_schedule();
