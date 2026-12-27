-- =============================================================================
-- Klargjøring før stor import. Endrer ingen data og ikke hvem som ser hva.
--  1. Funksjonene i databasen kan ikke lenger kalles uten innlogging, og de
--     interne kan ikke kalles direkte av innloggede brukere.
--  2. Tilgang til bilder og dokumenter slås opp raskere. Før ble hele tilgangen
--     regnet ut på nytt for hvert bilde. Med noen tusen bilder ville lister og
--     synk stoppe (over 8 sekunder) for brukere som bare har noen kunder.
--  3. Hvem brukeren er, slås opp én gang per spørring i stedet for én gang per rad.
--  4. Indekser på koblinger som manglet det.
-- Kan kjøres flere ganger.
-- =============================================================================

-- 1. Funksjoner ----------------------------------------------------------------
do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as fn, p.prorettype = 'trigger'::regtype as is_trigger,
           has_function_privilege('authenticated', p.oid, 'execute') as staff
      from pg_proc p
     where p.pronamespace = 'public'::regnamespace and p.prokind = 'f'
       and pg_get_userbyid(p.proowner) = current_user
       and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
  loop
    -- Triggere kjøres av databasen selv og trenger ingen rettighet
    if f.is_trigger then
      execute format('revoke execute on function %s from public, anon, authenticated', f.fn);
    else
      -- Beholder tilgangen for innloggede der de har den i dag (brukes i tilgangsreglene)
      if f.staff then execute format('grant execute on function %s to authenticated, service_role', f.fn); end if;
      execute format('revoke execute on function %s from public, anon', f.fn);
    end if;
  end loop;
end $$;

-- Kalles bare fra triggeren på ordre. Endrer rader, så den skal ikke kunne kalles direkte.
revoke execute on function public.ik_touch_order_rows(uuid) from public, anon, authenticated;

-- 2. Tilgang til bilder og dokumenter -------------------------------------------
create or replace function public.ik_scope_result_ids()
returns setof uuid language sql stable security definer set search_path = public as $$
  select r.id from public.inspection_results r where r.inspection_id in (select public.ik_scope_inspection_ids())
$$;
create or replace function public.ik_scope_action_ids()
returns setof uuid language sql stable security definer set search_path = public as $$
  select x.id from public.deviation_actions x where x.deviation_id in (select public.ik_scope_deviation_ids())
$$;
create or replace function public.ik_scope_form_ids()
returns setof uuid language sql stable security definer set search_path = public as $$
  select f.id from public.inspection_forms f where f.inspection_id in (select public.ik_scope_inspection_ids())
$$;
-- Kunder der brukeren har hele kunden eller minst ett bygg
create or replace function public.ik_scope_document_customer_ids()
returns setof uuid language sql stable security definer set search_path = public as $$
  select public.ik_scope_customer_ids()
  union
  select b.customer_id from public.buildings b where b.id in (select public.ik_scope_building_ids())
$$;

-- Én rad (nye rader og filer i lagringen): følger koblingen opp til bygget i stedet for å liste alt brukeren ser
create or replace function public.ik_attachment_in_scope(
  p_building uuid, p_installation uuid, p_inspection uuid, p_result uuid, p_deviation uuid, p_action uuid, p_form uuid)
returns boolean language sql stable security definer set search_path = public as $$
  with insp as (
    select p_inspection as id where p_inspection is not null
    union all select r.inspection_id from public.inspection_results r where r.id = p_result
    union all select f.inspection_id from public.inspection_forms f where f.id = p_form
  ), dev as (
    select p_deviation as id where p_deviation is not null
    union all select x.deviation_id from public.deviation_actions x where x.id = p_action
  ), inst as (
    select p_installation as id where p_installation is not null
    union all select k.installation_id from public.inspections k join insp on insp.id = k.id
    union all select d.installation_id from public.deviations d join dev on dev.id = d.id
  ), bld as (
    select p_building as id where p_building is not null
    union all select i.building_id from public.installations i join inst on inst.id = i.id
  )
  select exists (
    select 1 from public.buildings b join bld on bld.id = b.id
     where b.org_id = public.auth_org_id() and (
           public.ik_all_customers()
        or exists (select 1 from public.user_access a
                    where a.user_id = auth.uid() and a.customer_id = b.customer_id
                      and (a.building_id is null or a.building_id = b.id))))
$$;

create or replace function public.ik_attachment_in_scope(
  p_building uuid, p_installation uuid, p_inspection uuid, p_result uuid, p_deviation uuid, p_action uuid, p_form uuid,
  p_customer uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.ik_attachment_in_scope(p_building, p_installation, p_inspection, p_result, p_deviation, p_action, p_form)
      or (p_customer is not null and p_customer in (select public.ik_scope_document_customer_ids()))
$$;

revoke execute on function public.ik_scope_result_ids(), public.ik_scope_action_ids(), public.ik_scope_form_ids(),
  public.ik_scope_document_customer_ids() from public, anon;
grant execute on function public.ik_scope_result_ids(), public.ik_scope_action_ids(), public.ik_scope_form_ids(),
  public.ik_scope_document_customer_ids() to authenticated, service_role;

-- Lister: listene over hva brukeren ser, hentes én gang per spørring
do $$
declare
  v_scope text := $q$(
       (building_id is not null and building_id in (select public.ik_scope_building_ids()))
    or (installation_id is not null and installation_id in (select public.ik_scope_installation_ids()))
    or (inspection_id is not null and inspection_id in (select public.ik_scope_inspection_ids()))
    or (deviation_id is not null and deviation_id in (select public.ik_scope_deviation_ids()))
    or (inspection_result_id is not null and inspection_result_id in (select public.ik_scope_result_ids()))
    or (deviation_action_id is not null and deviation_action_id in (select public.ik_scope_action_ids()))
    or (inspection_form_id is not null and inspection_form_id in (select public.ik_scope_form_ids()))
    or (customer_id is not null and customer_id in (select public.ik_scope_document_customer_ids())))$q$;
begin
  execute 'alter policy attachments_scope on public.attachments using ((select public.ik_unscoped()) or ' || v_scope || ')';
  execute 'alter policy attachments_select_scoped on public.attachments using (org_id = (select public.auth_org_id())
    and (select public.auth_role()) in (''utbedrer'', ''forvalter'') and ' || v_scope || ')';
end $$;

-- 3. Slå opp brukeren én gang per spørring ---------------------------------------
-- auth_org_id() → (select auth_org_id()). Samme svar, men databasen regner det bare ut én gang.
do $$
declare
  p record;
  v_path text := current_setting('search_path');
  v_re text := '(?<!SELECT |[\w.])((?:auth\.uid|auth_org_id|auth_role|is_staff|is_admin|is_forvalter|is_utbedrer|ik_unscoped)\(\))';
  v_q text; v_c text;
begin
  perform set_config('search_path', 'public', true);
  for p in select tablename, policyname, qual, with_check from pg_policies where schemaname = 'public' loop
    v_q := regexp_replace(p.qual, v_re, '(select \1)', 'g');
    v_c := regexp_replace(p.with_check, v_re, '(select \1)', 'g');
    if v_q is distinct from p.qual or v_c is distinct from p.with_check then
      execute format('alter policy %I on public.%I', p.policyname, p.tablename)
        || coalesce(' using (' || v_q || ')', '') || coalesce(' with check (' || v_c || ')', '');
    end if;
  end loop;
  perform set_config('search_path', v_path, true);
end $$;

-- 4. Indekser ---------------------------------------------------------------------
create index if not exists deviations_inspection_idx on public.deviations (inspection_id) where inspection_id is not null;
create index if not exists deviations_result_idx on public.deviations (inspection_result_id) where inspection_result_id is not null;
create index if not exists deviations_form_idx on public.deviations (form_id) where form_id is not null;
create index if not exists inspection_measurements_result_idx on public.inspection_measurements (inspection_result_id) where inspection_result_id is not null;
create index if not exists inspections_schedule_idx on public.inspections (schedule_task_id) where schedule_task_id is not null;
create index if not exists work_orders_building_idx on public.work_orders (building_id) where building_id is not null;
create index if not exists user_access_customer_idx on public.user_access (customer_id);
-- Filer i lagringen finnes igjen på stien
create index if not exists attachments_path_idx on public.attachments (storage_path);

-- Svaret skal være «Klar» og 0 åpne funksjoner
select 'Klar' as status,
  (select count(*) from pg_proc p where p.pronamespace = 'public'::regnamespace
     and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
     and has_function_privilege('anon', p.oid, 'execute')) as funksjoner_apne_uten_innlogging;
