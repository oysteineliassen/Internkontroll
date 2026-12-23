-- =============================================================================
-- 56: Flytt bygg til en annen kunde, og flytt en enkelt kontroll til en annen kunde eller et annet bygg.
--  1) buildings.customer_history: tidligere kunder [{customer_id, name, to, by}], eldst først.
--  2) inspections.report_customer: kunden rapporten ble laget for. Settes på fullførte kontroller når bygget
--     flyttes, så gamle rapporter beholder gammel kunde. Tomt = kunden bygget har nå.
--  3) ik_move_building / ik_move_inspection: gjør alt samlet. Bare admin.
--  4) Vern mot gamle data fra telefoner: byggets kunde og kontrollens anlegg endres bare av disse funksjonene,
--     og et avvik ligger alltid på samme anlegg som kontrollen det hører til.
-- client_updated_at røres ikke, så det som er ført inn på en telefon, men ikke synket, går ikke tapt.
-- Kan kjøres flere ganger.
-- =============================================================================
alter table public.buildings   add column if not exists customer_history jsonb not null default '[]'::jsonb;
alter table public.inspections add column if not exists report_customer jsonb;

-- ---------------------------------------------------------------- vern
create or replace function public.ik_guard_building_customer()
returns trigger language plpgsql set search_path = public as $$
begin
  if auth.uid() is not null and coalesce(current_setting('ik.flytt', true), '') <> '1' then
    new.customer_id := old.customer_id;
    new.customer_history := old.customer_history;
  end if;
  return new;
end;
$$;
drop trigger if exists ik_06_guard_customer on public.buildings;
create trigger ik_06_guard_customer before update on public.buildings
  for each row execute function public.ik_guard_building_customer();

create or replace function public.ik_guard_inspection_place()
returns trigger language plpgsql set search_path = public as $$
begin
  if auth.uid() is not null and coalesce(current_setting('ik.flytt', true), '') <> '1' then
    new.installation_id := old.installation_id;
    new.report_customer := old.report_customer;
  end if;
  return new;
end;
$$;
drop trigger if exists ik_06_guard_place on public.inspections;
create trigger ik_06_guard_place before update on public.inspections
  for each row execute function public.ik_guard_inspection_place();

create or replace function public.ik_deviation_place()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.inspection_id is not null then
    select k.installation_id into new.installation_id
      from public.inspections k where k.id = new.inspection_id and k.org_id = new.org_id;
    if new.installation_id is null then
      raise exception 'Fant ikke kontrollen avviket hører til' using errcode = '23503';
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists ik_06_place on public.deviations;
create trigger ik_06_place before insert or update on public.deviations
  for each row execute function public.ik_deviation_place();

-- ---------------------------------------------------------------- flytt bygg
create or replace function public.ik_move_building(
  p_building uuid, p_customer uuid, p_from date,
  p_keep_contact boolean default false, p_keep_report_mail boolean default false,
  p_keep_manager boolean default true, p_keep_project boolean default true)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_org uuid := public.auth_org_id();
  b     public.buildings;
  c     public.customers;
begin
  if not public.is_admin() then
    raise exception 'Bare admin kan flytte bygg til en annen kunde' using errcode = '42501';
  end if;
  select * into b from public.buildings where id = p_building and org_id = v_org and deleted_at is null for update;
  if not found then raise exception 'Fant ikke bygget'; end if;
  if not exists (select 1 from public.customers where id = p_customer and org_id = v_org and deleted_at is null) then
    raise exception 'Fant ikke kunden';
  end if;
  if b.customer_id = p_customer then raise exception 'Bygget hører allerede til denne kunden'; end if;
  if p_from is null or p_from > (now() at time zone 'Europe/Oslo')::date then
    raise exception 'Datoen kan ikke være frem i tid';
  end if;
  select * into c from public.customers where id = b.customer_id;

  perform set_config('ik.flytt', '1', true);

  -- Rapporter fra før byttet beholder kunden og kontaktpersonen de ble laget for
  update public.inspections k
     set report_customer = jsonb_build_object(
           'name', c.name, 'org_no', c.org_no, 'invoice_address', c.invoice_address,
           'contact_name', c.contact_name, 'contact_phone', c.contact_phone, 'contact_email', c.contact_email,
           'building_contact_name', b.contact_name, 'building_contact_phone', b.contact_phone, 'building_contact_email', b.contact_email)
    from public.installations i
   where i.id = k.installation_id and i.building_id = b.id and k.org_id = v_org
     and k.status = 'fullfort' and k.report_customer is null
     and (k.completed_at at time zone 'Europe/Oslo')::date < p_from;

  -- Teknikere som har tilgang til bygget i dag, beholder den. Forvaltere hos den gamle kunden mister den.
  insert into public.user_access (org_id, user_id, customer_id, building_id)
  select distinct v_org, a.user_id, p_customer, b.id
    from public.user_access a join public.profiles p on p.id = a.user_id and p.role = 'tekniker'
   where a.org_id = v_org and a.customer_id = b.customer_id and (a.building_id is null or a.building_id = b.id)
     and not exists (select 1 from public.user_access x where x.user_id = a.user_id and x.customer_id = p_customer and x.building_id is null)
  on conflict do nothing;
  delete from public.user_access where org_id = v_org and customer_id = b.customer_id and building_id = b.id;

  update public.buildings set
    customer_id = p_customer,
    customer_history = coalesce(b.customer_history, '[]'::jsonb)
      || jsonb_build_object('customer_id', c.id, 'name', c.name, 'to', p_from, 'by', auth.uid()),
    contact_name  = case when p_keep_contact then contact_name end,
    contact_phone = case when p_keep_contact then contact_phone end,
    contact_email = case when p_keep_contact then contact_email end,
    report_email  = case when p_keep_report_mail then report_email end,
    report_cc     = case when p_keep_report_mail then report_cc end,
    account_manager_id = case when p_keep_manager then account_manager_id end,
    project_number = case when p_keep_project then project_number end,
    project_history = case when p_keep_project or nullif(trim(project_number), '') is null then project_history
      else coalesce(project_history, '[]'::jsonb) || jsonb_build_object(
        'number', trim(project_number), 'from', project_history -> -1 -> 'to', 'to', now(), 'by', auth.uid()) end
  where id = b.id;

  perform set_config('ik.flytt', '', true);
end;
$$;
revoke execute on function public.ik_move_building(uuid, uuid, date, boolean, boolean, boolean, boolean) from public, anon;
grant execute on function public.ik_move_building(uuid, uuid, date, boolean, boolean, boolean, boolean) to authenticated;

-- ---------------------------------------------------------------- flytt kontroll
-- Mål: p_installation, ellers nytt anlegg på p_building, ellers nytt bygg (kopi) hos p_customer.
create or replace function public.ik_move_inspection(
  p_inspection uuid, p_installation uuid default null, p_building uuid default null, p_customer uuid default null,
  p_with_next boolean default true)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_org uuid := public.auth_org_id();
  k     public.inspections;
  i     public.installations;
  b     public.buildings;
  t     public.installations;
  v_new boolean;
  v_ids uuid[];
  r     record;
  v_tenant uuid;
begin
  if not public.is_admin() then
    raise exception 'Bare admin kan flytte kontroller' using errcode = '42501';
  end if;
  select * into k from public.inspections where id = p_inspection and org_id = v_org and deleted_at is null for update;
  if not found then raise exception 'Fant ikke kontrollen'; end if;
  select * into i from public.installations where id = k.installation_id;
  select * into b from public.buildings where id = i.building_id;

  if p_installation is null then
    if p_building is null then
      if not exists (select 1 from public.customers where id = p_customer and org_id = v_org and deleted_at is null) then
        raise exception 'Fant ikke kunden';
      end if;
      p_building := gen_random_uuid();
      insert into public.buildings (id, org_id, customer_id, name, address, postal_code, city, gnr_bnr, lat, lng)
      values (p_building, v_org, p_customer, b.name, b.address, b.postal_code, b.city, b.gnr_bnr, b.lat, b.lng);
      -- Forsidebildet blir med til det nye bygget
      insert into public.attachments
      select (jsonb_populate_record(null::public.attachments, to_jsonb(a) || jsonb_build_object('id', gen_random_uuid(), 'building_id', p_building))).*
        from public.attachments a where a.building_id = b.id and a.kind = 'forside' and a.deleted_at is null
       order by a.created_at desc limit 1;
    elsif not exists (select 1 from public.buildings where id = p_building and org_id = v_org and deleted_at is null) then
      raise exception 'Fant ikke bygget';
    end if;
    p_installation := gen_random_uuid();
    insert into public.installations (id, org_id, building_id, discipline, name, manufacturer, model, serial_no, location, installed_year, description)
    values (p_installation, v_org, p_building, i.discipline, i.name, i.manufacturer, i.model, i.serial_no, i.location, i.installed_year, i.description);
  end if;
  select * into t from public.installations where id = p_installation and org_id = v_org and deleted_at is null;
  if not found then raise exception 'Fant ikke anlegget'; end if;
  if t.id = i.id then raise exception 'Kontrollen ligger allerede på dette anlegget'; end if;
  if t.discipline <> i.discipline then raise exception 'Anlegget må være i samme fag som kontrollen'; end if;
  v_new := t.building_id <> i.building_id;

  perform set_config('ik.flytt', '1', true);
  -- Kontrollen, og eventuelt den neste som er planlagt ut fra den
  select array_agg(x.id) into v_ids from public.inspections x
   where x.org_id = v_org and (x.id = k.id
      or (p_with_next and x.previous_inspection_id = k.id and x.status = 'planlagt' and x.deleted_at is null and x.installation_id = i.id));
  update public.inspections set installation_id = t.id, schedule_task_id = null,
         report_customer = case when v_new then null else report_customer end
   where id = any (v_ids);

  if v_new then
    -- Leietakere: samme navn på det nye bygget, ellers opprettes de der
    for r in select distinct n.* from public.deviations d join public.tenants n on n.id = d.tenant_id where d.inspection_id = any (v_ids) loop
      select x.id into v_tenant from public.tenants x
       where x.building_id = t.building_id and x.deleted_at is null and lower(trim(x.name)) = lower(trim(r.name)) order by x.active desc limit 1;
      if v_tenant is null then
        insert into public.tenants (org_id, building_id, name, area, contact_name, contact_email, contact_phone, note, active, sort_order)
        values (v_org, t.building_id, r.name, r.area, r.contact_name, r.contact_email, r.contact_phone, r.note, r.active, r.sort_order)
        returning id into v_tenant;
      end if;
      update public.deviations set tenant_id = v_tenant where inspection_id = any (v_ids) and tenant_id = r.id;
    end loop;
    -- Ordre der alle avvikene er fra kontrollen, blir med. Ellers tas avvikene ut av ordren.
    update public.work_orders o set building_id = t.building_id
     where o.building_id = i.building_id
       and exists (select 1 from public.deviations d where d.work_order_id = o.id and d.inspection_id = any (v_ids))
       and not exists (select 1 from public.deviations d where d.work_order_id = o.id and d.deleted_at is null and (d.inspection_id is null or d.inspection_id <> all (v_ids)));
    update public.deviations d set work_order_id = null
      from public.work_orders o where o.id = d.work_order_id and o.building_id is distinct from t.building_id and d.inspection_id = any (v_ids);
    -- Tegningen ligger på det gamle bygget; bildene av markeringen blir med avviket
    update public.deviations set plan_marker = null where inspection_id = any (v_ids) and plan_marker is not null;
  end if;
  update public.deviations set installation_id = t.id where inspection_id = any (v_ids);
  perform set_config('ik.flytt', '', true);
  return t.building_id;
end;
$$;
revoke execute on function public.ik_move_inspection(uuid, uuid, uuid, uuid, boolean) from public, anon;
grant execute on function public.ik_move_inspection(uuid, uuid, uuid, uuid, boolean) to authenticated;

select 'Klar' as status,
  (select count(*) from information_schema.columns where table_schema = 'public' and column_name in ('customer_history', 'report_customer')) as nye_kolonner,
  (select count(*) from pg_proc where proname in ('ik_move_building', 'ik_move_inspection')) as nye_funksjoner;
