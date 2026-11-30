-- =============================================================================
-- Målinger, «ikke kontrollert», ordre og brukernivået «utbedrer».
--
--  * inspection_measurements: flere målinger per sjekkpunkt (som i Norik):
--    element, type, enhet, resultat og min/maks.
--  * inspection_results.result kan være 'ik' (ikke kontrollert).
--  * deviations.created_by: hvem som registrerte avviket («mine» i Tiltak).
--  * work_orders: admin/tekniker merker avvik og oppretter en ordre med en
--    utførende. Den utførende ser ordren i appen og lukker avvik/ordre med kommentar.
--  * Rollen 'utbedrer' ser KUN egne ordre med tilhørende avvik, bilder og
--    kunde/bygg/anlegg (navn og adresse). Kan registrere utbedring og lukke.
-- =============================================================================

-- ---------------------------------------------------------------- roller
alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check
  check (role in ('admin', 'tekniker', 'utbedrer', 'kunde'));

-- ---------------------------------------------------------------- ikke kontrollert
alter table public.inspection_results drop constraint if exists inspection_results_result_check;
alter table public.inspection_results add constraint inspection_results_result_check
  check (result in ('ok', 'avvik', 'ia', 'ik'));

-- ---------------------------------------------------------------- målinger
create table if not exists public.inspection_measurements (
  id                   uuid primary key default gen_random_uuid(),
  org_id               uuid not null references public.organizations(id),
  inspection_id        uuid not null references public.inspections(id),
  inspection_result_id uuid references public.inspection_results(id),
  element              text,
  type                 text,          -- f.eks. Spenning, Isolasjonsmotstand
  unit                 text,          -- f.eks. V, MΩ
  result               text,          -- tekst, så «> 999» og «OK» også kan skrives
  min_result           text,
  max_result           text,
  sort_order           integer not null default 0,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  client_updated_at    timestamptz not null default now(),
  updated_by           uuid,
  deleted_at           timestamptz
);
create index if not exists inspection_measurements_insp_idx on public.inspection_measurements (inspection_id, sort_order);

-- ---------------------------------------------------------------- ordre
create table if not exists public.work_orders (
  id                 uuid primary key default gen_random_uuid(),
  org_id             uuid not null references public.organizations(id),
  number             bigint,                       -- løpenummer per org (settes av server)
  building_id        uuid references public.buildings(id),
  title              text not null,
  description        text,
  assignee_id        uuid references public.profiles(id),
  due_date           date,
  status             text not null default 'apen' check (status in ('apen', 'lukket')),
  closed_at          timestamptz,
  closed_by          uuid references public.profiles(id),
  closing_comment    text,
  created_by         uuid references public.profiles(id),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  client_updated_at  timestamptz not null default now(),
  updated_by         uuid,
  deleted_at         timestamptz
);
create index if not exists work_orders_assignee_idx on public.work_orders (assignee_id) where deleted_at is null;
create unique index if not exists work_orders_number_uq on public.work_orders (org_id, number) where number is not null;

alter table public.deviations
  add column if not exists work_order_id uuid references public.work_orders(id),
  add column if not exists created_by    uuid references public.profiles(id);
create index if not exists deviations_work_order_idx on public.deviations (work_order_id) where work_order_id is not null;
update public.deviations set created_by = updated_by where created_by is null and updated_by is not null
  and exists (select 1 from public.profiles p where p.id = deviations.updated_by);

-- Felles triggere (LWW, tidsstempler, org-vakt, synkindekser, RLS på)
do $$
declare t text;
begin
  foreach t in array array['inspection_measurements', 'work_orders'] loop
    execute format('drop trigger if exists ik_10_before_write on public.%I', t);
    execute format('create trigger ik_10_before_write before insert or update on public.%I for each row execute function public.ik_before_write()', t);
    execute format('drop trigger if exists ik_05_guard_org on public.%I', t);
    execute format('create trigger ik_05_guard_org before update on public.%I for each row execute function public.ik_guard_org_id()', t);
    execute format('create index if not exists %I on public.%I (updated_at, id)', t || '_sync_idx', t);
    execute format('create index if not exists %I on public.%I (org_id)', t || '_org_idx', t);
    execute format('alter table public.%I enable row level security', t);
  end loop;
end;
$$;

drop trigger if exists ik_20_work_order_number on public.work_orders;
create trigger ik_20_work_order_number before insert or update on public.work_orders
  for each row execute function public.ik_assign_number('work_order');

-- created_by settes av serveren ved innsetting (klienten kan ikke late som noen andre)
create or replace function public.ik_set_created_by()
returns trigger language plpgsql as $$
begin
  if auth.uid() is not null then
    new.created_by := auth.uid();
  end if;
  return new;
end;
$$;
drop trigger if exists ik_12_created_by on public.deviations;
create trigger ik_12_created_by before insert on public.deviations
  for each row execute function public.ik_set_created_by();
drop trigger if exists ik_12_created_by on public.work_orders;
create trigger ik_12_created_by before insert on public.work_orders
  for each row execute function public.ik_set_created_by();

-- ---------------------------------------------------------------- hjelpefunksjoner
create or replace function public.is_utbedrer()
returns boolean language sql stable as $$
  select coalesce(public.auth_role() = 'utbedrer', false)
$$;

-- Avvik i ordre der innlogget bruker er utførende (security definer: unngår RLS-løkker)
create or replace function public.ik_my_order_deviation_ids()
returns setof uuid language sql stable security definer set search_path = public as $$
  select d.id from public.deviations d
  join public.work_orders w on w.id = d.work_order_id
  where w.assignee_id = auth.uid() and w.deleted_at is null and d.deleted_at is null
    and w.org_id = public.auth_org_id()
$$;

create or replace function public.ik_my_order_installation_ids()
returns setof uuid language sql stable security definer set search_path = public as $$
  select distinct d.installation_id from public.deviations d
  where d.id in (select public.ik_my_order_deviation_ids())
$$;

create or replace function public.ik_my_order_building_ids()
returns setof uuid language sql stable security definer set search_path = public as $$
  select distinct i.building_id from public.installations i
  where i.id in (select public.ik_my_order_installation_ids())
  union
  select w.building_id from public.work_orders w
  where w.assignee_id = auth.uid() and w.deleted_at is null and w.building_id is not null
$$;

create or replace function public.ik_my_order_customer_ids()
returns setof uuid language sql stable security definer set search_path = public as $$
  select distinct b.customer_id from public.buildings b
  where b.id in (select public.ik_my_order_building_ids())
$$;

create or replace function public.ik_my_order_action_ids()
returns setof uuid language sql stable security definer set search_path = public as $$
  select a.id from public.deviation_actions a
  where a.deviation_id in (select public.ik_my_order_deviation_ids())
$$;

-- ---------------------------------------------------------------- RLS: målinger (staff)
drop policy if exists inspection_measurements_select_staff on public.inspection_measurements;
create policy inspection_measurements_select_staff on public.inspection_measurements for select to authenticated
  using (org_id = public.auth_org_id() and public.is_staff());
drop policy if exists inspection_measurements_insert_staff on public.inspection_measurements;
create policy inspection_measurements_insert_staff on public.inspection_measurements for insert to authenticated
  with check (org_id = public.auth_org_id() and public.is_staff());
drop policy if exists inspection_measurements_update_staff on public.inspection_measurements;
create policy inspection_measurements_update_staff on public.inspection_measurements for update to authenticated
  using (org_id = public.auth_org_id() and public.is_staff())
  with check (org_id = public.auth_org_id() and public.is_staff());

-- ---------------------------------------------------------------- RLS: ordre
drop policy if exists work_orders_select on public.work_orders;
create policy work_orders_select on public.work_orders for select to authenticated
  using (org_id = public.auth_org_id() and (public.is_staff() or assignee_id = auth.uid()));
drop policy if exists work_orders_insert_staff on public.work_orders;
create policy work_orders_insert_staff on public.work_orders for insert to authenticated
  with check (org_id = public.auth_org_id() and public.is_staff());
drop policy if exists work_orders_update on public.work_orders;
create policy work_orders_update on public.work_orders for update to authenticated
  using (org_id = public.auth_org_id() and (public.is_staff() or assignee_id = auth.uid()))
  with check (org_id = public.auth_org_id() and (public.is_staff() or assignee_id = auth.uid()));

-- Utførende som ikke er admin/tekniker kan bare lukke/gjenåpne ordren med kommentar.
create or replace function public.ik_guard_work_order()
returns trigger language plpgsql as $$
begin
  if auth.uid() is not null and not public.is_staff() then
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
drop trigger if exists ik_15_guard_work_order on public.work_orders;
create trigger ik_15_guard_work_order before update on public.work_orders
  for each row execute function public.ik_guard_work_order();

-- ---------------------------------------------------------------- RLS: utbedrer
drop policy if exists deviations_select_utbedrer on public.deviations;
create policy deviations_select_utbedrer on public.deviations for select to authenticated
  using (public.is_utbedrer() and id in (select public.ik_my_order_deviation_ids()));
drop policy if exists deviations_update_utbedrer on public.deviations;
create policy deviations_update_utbedrer on public.deviations for update to authenticated
  using (public.is_utbedrer() and id in (select public.ik_my_order_deviation_ids()))
  with check (public.is_utbedrer() and org_id = public.auth_org_id());

drop policy if exists deviation_actions_select_utbedrer on public.deviation_actions;
create policy deviation_actions_select_utbedrer on public.deviation_actions for select to authenticated
  using (public.is_utbedrer() and deviation_id in (select public.ik_my_order_deviation_ids()));
drop policy if exists deviation_actions_insert_utbedrer on public.deviation_actions;
create policy deviation_actions_insert_utbedrer on public.deviation_actions for insert to authenticated
  with check (public.is_utbedrer() and org_id = public.auth_org_id()
              and deviation_id in (select public.ik_my_order_deviation_ids()));
drop policy if exists deviation_actions_update_utbedrer on public.deviation_actions;
create policy deviation_actions_update_utbedrer on public.deviation_actions for update to authenticated
  using (public.is_utbedrer() and deviation_id in (select public.ik_my_order_deviation_ids()))
  with check (public.is_utbedrer() and org_id = public.auth_org_id());

drop policy if exists attachments_select_utbedrer on public.attachments;
create policy attachments_select_utbedrer on public.attachments for select to authenticated
  using (public.is_utbedrer() and (
    deviation_id in (select public.ik_my_order_deviation_ids())
    or deviation_action_id in (select public.ik_my_order_action_ids())));
drop policy if exists attachments_insert_utbedrer on public.attachments;
create policy attachments_insert_utbedrer on public.attachments for insert to authenticated
  with check (public.is_utbedrer() and org_id = public.auth_org_id()
              and deviation_action_id in (select public.ik_my_order_action_ids()));
drop policy if exists attachments_update_utbedrer on public.attachments;
create policy attachments_update_utbedrer on public.attachments for update to authenticated
  using (public.is_utbedrer() and deviation_action_id in (select public.ik_my_order_action_ids()))
  with check (public.is_utbedrer() and org_id = public.auth_org_id());

drop policy if exists installations_select_utbedrer on public.installations;
create policy installations_select_utbedrer on public.installations for select to authenticated
  using (public.is_utbedrer() and id in (select public.ik_my_order_installation_ids()));
drop policy if exists buildings_select_utbedrer on public.buildings;
create policy buildings_select_utbedrer on public.buildings for select to authenticated
  using (public.is_utbedrer() and id in (select public.ik_my_order_building_ids()));
drop policy if exists customers_select_utbedrer on public.customers;
create policy customers_select_utbedrer on public.customers for select to authenticated
  using (public.is_utbedrer() and id in (select public.ik_my_order_customer_ids()));

-- Bilder i storage for utbedrer.
-- Appen laster opp filen FØR handlingen (deviation_actions) er synket. Derfor tillates
-- mappen til en handling som ikke finnes ennå, eller en handling i egne ordre.
create or replace function public.ik_action_exists(p_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.deviation_actions where id = p_id)
$$;

create or replace function public.ik_utbedrer_action_folder(p_name text)
returns boolean language plpgsql stable as $$
declare
  v_parts text[] := storage.foldername(p_name);
  v_id uuid;
begin
  if not public.is_utbedrer() or v_parts[1] is distinct from public.auth_org_id()::text
     or v_parts[2] is distinct from 'deviation_actions' then
    return false;
  end if;
  begin
    v_id := v_parts[3]::uuid;
  exception when others then
    return false;
  end;
  return not public.ik_action_exists(v_id) or v_id in (select public.ik_my_order_action_ids());
end;
$$;

drop policy if exists attachments_storage_select_utbedrer on storage.objects;
create policy attachments_storage_select_utbedrer on storage.objects for select to authenticated
  using (bucket_id = 'attachments' and public.is_utbedrer()
         and (name in (select a.storage_path from public.attachments a) or public.ik_utbedrer_action_folder(name)));
drop policy if exists attachments_storage_insert_utbedrer on storage.objects;
create policy attachments_storage_insert_utbedrer on storage.objects for insert to authenticated
  with check (bucket_id = 'attachments' and public.ik_utbedrer_action_folder(name));
drop policy if exists attachments_storage_update_utbedrer on storage.objects;
create policy attachments_storage_update_utbedrer on storage.objects for update to authenticated
  using (bucket_id = 'attachments' and public.ik_utbedrer_action_folder(name))
  with check (bucket_id = 'attachments' and public.ik_utbedrer_action_folder(name));

-- Utbedrer kan bare endre status på avvik (samme regel som fra mobilappene)
create or replace function public.ik_deviation_lock_from_app()
returns trigger language plpgsql as $$
begin
  if public.ik_request_client() in ('android', 'ios') or public.is_utbedrer() then
    new := jsonb_populate_record(
      new,
      to_jsonb(old) - array['status', 'closed_at', 'closed_by',
                            'client_updated_at', 'updated_at', 'updated_by']
    );
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------- synk for utbedrer
-- Appen henter bare rader med nyere updated_at enn forrige synk. Når et avvik havner i
-- en ordre (eller ordren får ny utførende), blir avviket, bildene og kunde/bygg/anlegg
-- synlige for utførende uten at de er endret. «Berør» dem, så de hentes ved neste synk.
create or replace function public.ik_touch_order_rows(p_order uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.deviations set client_updated_at = client_updated_at where work_order_id = p_order;
  update public.deviation_actions set client_updated_at = client_updated_at
    where deviation_id in (select id from public.deviations where work_order_id = p_order);
  update public.attachments set client_updated_at = client_updated_at
    where deviation_id in (select id from public.deviations where work_order_id = p_order)
       or deviation_action_id in (select a.id from public.deviation_actions a
                                  join public.deviations d on d.id = a.deviation_id where d.work_order_id = p_order);
  update public.installations set client_updated_at = client_updated_at
    where id in (select installation_id from public.deviations where work_order_id = p_order);
  update public.buildings set client_updated_at = client_updated_at
    where id in (select i.building_id from public.installations i
                 join public.deviations d on d.installation_id = i.id where d.work_order_id = p_order)
       or id = (select building_id from public.work_orders where id = p_order);
  update public.customers set client_updated_at = client_updated_at
    where id in (select b.customer_id from public.buildings b
                 where b.id in (select i.building_id from public.installations i
                                join public.deviations d on d.installation_id = i.id where d.work_order_id = p_order)
                    or b.id = (select building_id from public.work_orders where id = p_order));
end;
$$;

create or replace function public.ik_after_work_order_change()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' or new.assignee_id is distinct from old.assignee_id then
    perform public.ik_touch_order_rows(new.id);
  end if;
  return null;
end;
$$;
drop trigger if exists ik_90_touch_order_rows on public.work_orders;
create trigger ik_90_touch_order_rows after insert or update on public.work_orders
  for each row execute function public.ik_after_work_order_change();

create or replace function public.ik_after_deviation_order_change()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.work_order_id is not null and (tg_op = 'INSERT' or new.work_order_id is distinct from old.work_order_id) then
    -- Avviket selv har allerede ny updated_at; berør bilder og kunde/bygg/anlegg
    update public.attachments set client_updated_at = client_updated_at
      where deviation_id = new.id
         or deviation_action_id in (select id from public.deviation_actions where deviation_id = new.id);
    update public.deviation_actions set client_updated_at = client_updated_at where deviation_id = new.id;
    update public.installations set client_updated_at = client_updated_at where id = new.installation_id;
    update public.buildings set client_updated_at = client_updated_at
      where id = (select building_id from public.installations where id = new.installation_id);
    update public.customers set client_updated_at = client_updated_at
      where id = (select b.customer_id from public.buildings b
                  join public.installations i on i.building_id = b.id where i.id = new.installation_id);
  end if;
  return null;
end;
$$;
drop trigger if exists ik_90_touch_order_rows on public.deviations;
create trigger ik_90_touch_order_rows after insert or update of work_order_id on public.deviations
  for each row execute function public.ik_after_deviation_order_change();
