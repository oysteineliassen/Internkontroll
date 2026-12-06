-- =============================================================================
-- Runde 6
-- 1) Avvik: «Lukket» og «Utbedret» slås sammen. Handlingen heter «Lukk avvik» og gir
--    status 'utbedret'. Eksisterende 'lukket' gjøres om; eldre app-versjoner som sender
--    'lukket' oversettes av en trigger.
-- 2) Rollen «kunde» heter nå «forvalter». Nytt felt intern/ekstern (kun informasjon).
-- 3) Tilgang per bruker: admin ser alt. Andre ser kunder/bygg de har fått tilgang til
--    («Tilgang til alle kunder», eller kunde → alle bygg / utvalgte bygg).
--    Håndheves med RESTRICTIVE-policyer på alle datatabeller.
--    Utbedrer ser i tillegg alltid egne ordre (som før).
--    Forvalter: lese, lukke avvik, kommentere og lage ordre innenfor tilgangen.
-- 4) Kundeansvarlig (intern prosjektleder) på kunde og bygg (bygg overstyrer kunde).
-- 5) Koordinater på bygg (fra Kartverkets adressesøk) og logo/hjemmeside på kunde.
-- 6) Mobil-scope: krever innlogging (feiler i stedet for å gi tomt svar), og henter
--    bare åpne avvik på aktive anlegg.
-- =============================================================================

-- ---------------------------------------------------------------- 1) avviksstatus
update public.deviations set status = 'utbedret', client_updated_at = clock_timestamp()
 where status = 'lukket';
update public.deviation_actions set new_status = 'utbedret' where new_status = 'lukket';

create or replace function public.ik_deviation_status_merge()
returns trigger language plpgsql as $$
begin
  if tg_table_name = 'deviations' then
    if new.status = 'lukket' then new.status := 'utbedret'; end if;
  else
    if new.new_status = 'lukket' then new.new_status := 'utbedret'; end if;
  end if;
  return new;
end;
$$;
drop trigger if exists ik_01_status_merge on public.deviations;
create trigger ik_01_status_merge before insert or update on public.deviations
  for each row execute function public.ik_deviation_status_merge();
drop trigger if exists ik_01_status_merge on public.deviation_actions;
create trigger ik_01_status_merge before insert or update on public.deviation_actions
  for each row execute function public.ik_deviation_status_merge();

-- ---------------------------------------------------------------- 2) roller og brukerfelt
alter table public.profiles drop constraint if exists profiles_role_check;
update public.profiles set role = 'forvalter' where role = 'kunde';
alter table public.profiles add constraint profiles_role_check
  check (role in ('admin', 'tekniker', 'utbedrer', 'forvalter'));
alter table public.profiles add column if not exists user_type text not null default 'intern'
  check (user_type in ('intern', 'ekstern'));
alter table public.profiles add column if not exists all_customers boolean not null default false;

create or replace function public.ik_guard_profile()
returns trigger language plpgsql as $$
begin
  if auth.uid() is not null and not public.is_admin() then
    if new.role is distinct from old.role
       or new.org_id is distinct from old.org_id
       or new.customer_id is distinct from old.customer_id
       or new.active is distinct from old.active
       or new.deleted_at is distinct from old.deleted_at
       or new.all_customers is distinct from old.all_customers
       or new.user_type is distinct from old.user_type then
      raise exception 'Kun admin kan endre rolle/organisasjon/status/tilgang' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

create or replace function public.is_forvalter()
returns boolean language sql stable as $$
  select coalesce(public.auth_role() = 'forvalter', false)
$$;

-- Forvalter ser brukernavn (tildele ordre, se hvem som har utført)
drop policy if exists profiles_select_forvalter on public.profiles;
create policy profiles_select_forvalter on public.profiles for select to authenticated
  using (org_id = public.auth_org_id() and public.is_forvalter());

-- ---------------------------------------------------------------- 3) tilgang
create table if not exists public.user_access (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references public.organizations(id),
  user_id     uuid not null references public.profiles(id) on delete cascade,
  customer_id uuid not null references public.customers(id) on delete cascade,
  building_id uuid references public.buildings(id) on delete cascade, -- null = alle kundens bygg
  created_at  timestamptz not null default now(),
  created_by  uuid default auth.uid()
);
create unique index if not exists user_access_uq
  on public.user_access (user_id, customer_id, coalesce(building_id, '00000000-0000-0000-0000-000000000000'::uuid));
create index if not exists user_access_user_idx on public.user_access (user_id);
alter table public.user_access enable row level security;
drop policy if exists user_access_select on public.user_access;
create policy user_access_select on public.user_access for select to authenticated
  using (org_id = public.auth_org_id() and (public.is_admin() or user_id = auth.uid()));
drop policy if exists user_access_write_admin on public.user_access;
create policy user_access_write_admin on public.user_access for all to authenticated
  using (org_id = public.auth_org_id() and public.is_admin())
  with check (org_id = public.auth_org_id() and public.is_admin());
grant select, insert, update, delete on public.user_access to authenticated;

-- Uten begrensning: admin, «alle kunder», og utbedrer (som allerede er avgrenset av egne policyer)
create or replace function public.ik_unscoped()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select role = 'admin' or all_customers or role = 'utbedrer'
                     from public.profiles where id = auth.uid() and active and deleted_at is null), false)
$$;

-- Har brukeren tilgang til alle kunder (admin eller avkrysset)?
create or replace function public.ik_all_customers()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select role = 'admin' or all_customers
                     from public.profiles where id = auth.uid() and active and deleted_at is null), false)
$$;

create or replace function public.ik_scope_building_ids()
returns setof uuid language sql stable security definer set search_path = public as $$
  select b.id from public.buildings b
   where b.org_id = public.auth_org_id() and (
         public.ik_all_customers()
      or exists (select 1 from public.user_access a
                  where a.user_id = auth.uid() and a.customer_id = b.customer_id
                    and (a.building_id is null or a.building_id = b.id)))
$$;

create or replace function public.ik_scope_customer_ids()
returns setof uuid language sql stable security definer set search_path = public as $$
  select c.id from public.customers c
   where c.org_id = public.auth_org_id() and (
         public.ik_all_customers()
      or exists (select 1 from public.user_access a where a.user_id = auth.uid() and a.customer_id = c.id))
$$;

create or replace function public.ik_scope_installation_ids()
returns setof uuid language sql stable security definer set search_path = public as $$
  select i.id from public.installations i where i.building_id in (select public.ik_scope_building_ids())
$$;

create or replace function public.ik_scope_inspection_ids()
returns setof uuid language sql stable security definer set search_path = public as $$
  select k.id from public.inspections k where k.installation_id in (select public.ik_scope_installation_ids())
$$;

create or replace function public.ik_scope_deviation_ids()
returns setof uuid language sql stable security definer set search_path = public as $$
  select d.id from public.deviations d where d.installation_id in (select public.ik_scope_installation_ids())
$$;

create or replace function public.ik_attachment_in_scope(
  p_building uuid, p_installation uuid, p_inspection uuid, p_result uuid,
  p_deviation uuid, p_action uuid, p_form uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(
       p_building     in (select public.ik_scope_building_ids())
    or p_installation in (select public.ik_scope_installation_ids())
    or p_inspection   in (select public.ik_scope_inspection_ids())
    or p_deviation    in (select public.ik_scope_deviation_ids())
    or exists (select 1 from public.inspection_results r where r.id = p_result
                 and r.inspection_id in (select public.ik_scope_inspection_ids()))
    or exists (select 1 from public.deviation_actions x where x.id = p_action
                 and x.deviation_id in (select public.ik_scope_deviation_ids()))
    or exists (select 1 from public.inspection_forms f where f.id = p_form
                 and f.inspection_id in (select public.ik_scope_inspection_ids())), false)
$$;

-- Begrensende policyer (gjelder i tillegg til de eksisterende)
do $$
declare
  r record;
begin
  for r in select * from (values
    ('customers',               'id in (select public.ik_scope_customer_ids())'),
    ('buildings',               'id in (select public.ik_scope_building_ids())'),
    ('installations',           'building_id in (select public.ik_scope_building_ids())'),
    ('schedule_tasks',          'installation_id in (select public.ik_scope_installation_ids())'),
    ('asset_items',             'installation_id in (select public.ik_scope_installation_ids())'),
    ('inspections',             'installation_id in (select public.ik_scope_installation_ids())'),
    ('inspection_results',      'inspection_id in (select public.ik_scope_inspection_ids())'),
    ('inspection_measurements', 'inspection_id in (select public.ik_scope_inspection_ids())'),
    ('inspection_forms',        'inspection_id in (select public.ik_scope_inspection_ids())'),
    ('deviations',              'installation_id in (select public.ik_scope_installation_ids())'),
    ('deviation_actions',       'deviation_id in (select public.ik_scope_deviation_ids())'),
    ('attachments',             'public.ik_attachment_in_scope(building_id, installation_id, inspection_id, inspection_result_id, deviation_id, deviation_action_id, inspection_form_id)'),
    ('work_orders',             '(building_id in (select public.ik_scope_building_ids()) or assignee_id = auth.uid() or created_by = auth.uid())')
  ) v(tbl, cond) loop
    execute format('drop policy if exists %I on public.%I', r.tbl || '_scope', r.tbl);
    execute format(
      'create policy %I on public.%I as restrictive for all to authenticated using (public.ik_unscoped() or %s) with check (public.ik_unscoped() or %s)',
      r.tbl || '_scope', r.tbl, r.cond, r.cond);
    -- Utbedrer og forvalter: lese alt innenfor tilgangen
    execute format('drop policy if exists %I on public.%I', r.tbl || '_select_scoped', r.tbl);
    execute format(
      'create policy %I on public.%I for select to authenticated using (org_id = public.auth_org_id() and public.auth_role() in (''utbedrer'', ''forvalter'') and %s)',
      r.tbl || '_select_scoped', r.tbl, r.cond);
  end loop;
end;
$$;

-- Forvalter: lukke avvik, kommentere (handlinger + bilder) og lage/endre ordre
drop policy if exists deviations_update_forvalter on public.deviations;
create policy deviations_update_forvalter on public.deviations for update to authenticated
  using (org_id = public.auth_org_id() and public.is_forvalter())
  with check (org_id = public.auth_org_id() and public.is_forvalter());
drop policy if exists deviation_actions_insert_forvalter on public.deviation_actions;
create policy deviation_actions_insert_forvalter on public.deviation_actions for insert to authenticated
  with check (org_id = public.auth_org_id() and public.is_forvalter());
drop policy if exists deviation_actions_update_forvalter on public.deviation_actions;
create policy deviation_actions_update_forvalter on public.deviation_actions for update to authenticated
  using (org_id = public.auth_org_id() and public.is_forvalter())
  with check (org_id = public.auth_org_id() and public.is_forvalter());
drop policy if exists attachments_insert_forvalter on public.attachments;
create policy attachments_insert_forvalter on public.attachments for insert to authenticated
  with check (org_id = public.auth_org_id() and public.is_forvalter() and deviation_action_id is not null);
drop policy if exists work_orders_insert_forvalter on public.work_orders;
create policy work_orders_insert_forvalter on public.work_orders for insert to authenticated
  with check (org_id = public.auth_org_id() and public.is_forvalter());
drop policy if exists work_orders_update_forvalter on public.work_orders;
create policy work_orders_update_forvalter on public.work_orders for update to authenticated
  using (org_id = public.auth_org_id() and public.is_forvalter())
  with check (org_id = public.auth_org_id() and public.is_forvalter());

-- Ordrevakten: forvalter kan endre hele ordren (ikke bare lukke)
create or replace function public.ik_guard_work_order()
returns trigger language plpgsql as $$
begin
  if auth.uid() is not null and not public.is_staff() and not public.is_forvalter() then
    new := jsonb_populate_record(
      new,
      to_jsonb(old) - array['status', 'closed_at', 'closed_by', 'closing_comment',
                            'client_updated_at', 'updated_at', 'updated_by']
    );
  end if;
  if new.status = 'lukket' and old.status is distinct from 'lukket' then
    new.closed_at := coalesce(new.closed_at, now());
    new.closed_by := coalesce(new.closed_by, auth.uid());
  elsif new.status = 'apen' then
    new.closed_at := null;
    new.closed_by := null;
  end if;
  return new;
end;
$$;

-- Filer i storage: avgrenset til vedlegg innenfor tilgangen
create or replace function public.ik_storage_path_in_scope(p_name text)
returns boolean language sql stable security definer set search_path = public as $$
  select public.ik_unscoped() or (storage.foldername(p_name))[2] = 'logos' or exists (
    select 1 from public.attachments a
     where a.storage_path = p_name and a.deleted_at is null
       and public.ik_attachment_in_scope(a.building_id, a.installation_id, a.inspection_id,
             a.inspection_result_id, a.deviation_id, a.deviation_action_id, a.inspection_form_id))
$$;

drop policy if exists attachments_storage_select_staff on storage.objects;
create policy attachments_storage_select_staff on storage.objects
  for select to authenticated
  using (bucket_id = 'attachments'
         and (storage.foldername(name))[1] = public.auth_org_id()::text
         and public.is_staff() and public.ik_storage_path_in_scope(name));
drop policy if exists attachments_storage_select_scoped on storage.objects;
create policy attachments_storage_select_scoped on storage.objects
  for select to authenticated
  using (bucket_id = 'attachments'
         and (storage.foldername(name))[1] = public.auth_org_id()::text
         and public.auth_role() in ('utbedrer', 'forvalter')
         and ((storage.foldername(name))[2] = 'logos' or exists (select 1 from public.attachments a
                      where a.storage_path = name and a.deleted_at is null
                        and public.ik_attachment_in_scope(a.building_id, a.installation_id, a.inspection_id,
                              a.inspection_result_id, a.deviation_id, a.deviation_action_id, a.inspection_form_id))));
drop policy if exists attachments_storage_insert_forvalter on storage.objects;
create policy attachments_storage_insert_forvalter on storage.objects
  for insert to authenticated
  with check (bucket_id = 'attachments'
              and (storage.foldername(name))[1] = public.auth_org_id()::text
              and public.is_forvalter());

-- ---------------------------------------------------------------- 4) kundeansvarlig
alter table public.customers add column if not exists account_manager_id uuid references public.profiles(id);
alter table public.buildings add column if not exists account_manager_id uuid references public.profiles(id);

-- ---------------------------------------------------------------- 5) kart og logo
alter table public.buildings add column if not exists lat double precision;
alter table public.buildings add column if not exists lng double precision;
alter table public.customers add column if not exists website text;
alter table public.customers add column if not exists logo_path text;

-- ---------------------------------------------------------------- 6) mobil-scope
create or replace function public.ik_mobile_scope()
returns jsonb language plpgsql stable security invoker set search_path = public as $$
declare
  v jsonb;
begin
  if auth.uid() is null then
    raise exception 'Ikke innlogget' using errcode = '28000';
  end if;
  with me as (select auth.uid() as uid),
  insp as (
    select k.id, k.installation_id, k.status
      from public.inspections k, me
     where k.deleted_at is null
       and me.uid in (k.performed_by, k.responsible_id, k.observer_id)
       and (k.status <> 'fullfort' or k.completed_at >= now() - interval '30 days')
  ),
  active_inst as (select distinct installation_id from insp where status <> 'fullfort'),
  ref as (
    select distinct on (k.installation_id) k.id
      from public.inspections k join active_inst a on a.installation_id = k.installation_id
     where k.deleted_at is null and k.status = 'fullfort' and k.id not in (select id from insp)
     order by k.installation_id, k.completed_at desc nulls last
  ),
  ord as (
    select o.id, o.building_id from public.work_orders o, me
     where o.deleted_at is null and o.assignee_id = me.uid and o.status = 'apen'
  ),
  dev as (
    select d.id, d.installation_id from public.deviations d, me
     where d.deleted_at is null and (
           (d.status = 'apen' and d.installation_id in (select installation_id from active_inst))
        or d.inspection_id in (select id from insp)
        or (d.status = 'apen' and d.created_by = me.uid)
        or d.work_order_id in (select id from ord))
  ),
  bld as (
    select i.building_id as id from public.installations i
     where i.id in (select installation_id from insp union select installation_id from dev)
    union select building_id from ord where building_id is not null
  )
  select jsonb_build_object(
    'inspections', coalesce((select jsonb_agg(id) from insp), '[]'::jsonb),
    'reference',   coalesce((select jsonb_agg(id) from ref), '[]'::jsonb),
    'deviations',  coalesce((select jsonb_agg(id) from dev), '[]'::jsonb),
    'orders',      coalesce((select jsonb_agg(id) from ord), '[]'::jsonb),
    'buildings',   coalesce((select jsonb_agg(distinct id) from bld where id is not null), '[]'::jsonb))
  into v;
  return v;
end;
$$;
revoke execute on function public.ik_mobile_scope() from public, anon;
grant execute on function public.ik_mobile_scope() to authenticated;
