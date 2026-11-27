-- =============================================================================
-- Row Level Security
--
--  * Alle data filtreres på org_id = auth_org_id().
--  * admin:    les/skriv alt i egen org.
--  * tekniker: les alt; opprett/endre kunder, bygg, anlegg, kontroller, avvik,
--              vedlegg, årshjul og faglister. Kun lese maler. Ikke slette
--              kunder/bygg/anlegg/maler (håndheves av trigger på deleted_at).
--  * kunde:    ingen tilgang ennå – se kommenterte policyer nederst.
--  * Ingen DELETE-policyer: hard delete er ikke tillatt fra klienter
--    (sletting = deleted_at, slik at slettinger synkes).
-- =============================================================================

alter table public.organizations       enable row level security;
alter table public.org_counters        enable row level security;  -- ingen policyer = ingen tilgang
alter table public.profiles            enable row level security;
alter table public.customers           enable row level security;
alter table public.buildings           enable row level security;
alter table public.installations       enable row level security;
alter table public.checklist_templates enable row level security;
alter table public.checklist_items     enable row level security;
alter table public.schedule_tasks      enable row level security;
alter table public.inspections         enable row level security;
alter table public.inspection_results  enable row level security;
alter table public.deviations          enable row level security;
alter table public.deviation_actions   enable row level security;
alter table public.asset_items         enable row level security;
alter table public.attachments         enable row level security;

-- -----------------------------------------------------------------------------
-- Organisasjon
-- -----------------------------------------------------------------------------
create policy organizations_select on public.organizations
  for select to authenticated
  using (id = public.auth_org_id());

create policy organizations_update_admin on public.organizations
  for update to authenticated
  using (id = public.auth_org_id() and public.is_admin())
  with check (id = public.auth_org_id() and public.is_admin());

-- -----------------------------------------------------------------------------
-- Profiler
-- -----------------------------------------------------------------------------
create policy profiles_select_staff on public.profiles
  for select to authenticated
  using ((org_id = public.auth_org_id() and public.is_staff()) or id = auth.uid());

create policy profiles_update_self_or_admin on public.profiles
  for update to authenticated
  using (id = auth.uid() or (org_id = public.auth_org_id() and public.is_admin()))
  with check (id = auth.uid() or (org_id = public.auth_org_id() and public.is_admin()));
-- Innsetting skjer via trigger på auth.users (security definer).

-- -----------------------------------------------------------------------------
-- Standardtabeller: staff les + skriv
-- -----------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array[
    'customers', 'buildings', 'installations', 'schedule_tasks',
    'inspections', 'inspection_results', 'deviations', 'deviation_actions',
    'asset_items', 'attachments'
  ] loop
    execute format($f$
      create policy %1$I on public.%2$I for select to authenticated
        using (org_id = public.auth_org_id() and public.is_staff())
    $f$, t || '_select_staff', t);
    execute format($f$
      create policy %1$I on public.%2$I for insert to authenticated
        with check (org_id = public.auth_org_id() and public.is_staff())
    $f$, t || '_insert_staff', t);
    execute format($f$
      create policy %1$I on public.%2$I for update to authenticated
        using (org_id = public.auth_org_id() and public.is_staff())
        with check (org_id = public.auth_org_id() and public.is_staff())
    $f$, t || '_update_staff', t);
  end loop;
end;
$$;

-- -----------------------------------------------------------------------------
-- Maler: staff les, kun admin skriv
-- -----------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['checklist_templates', 'checklist_items'] loop
    execute format($f$
      create policy %1$I on public.%2$I for select to authenticated
        using (org_id = public.auth_org_id() and public.is_staff())
    $f$, t || '_select_staff', t);
    execute format($f$
      create policy %1$I on public.%2$I for insert to authenticated
        with check (org_id = public.auth_org_id() and public.is_admin())
    $f$, t || '_insert_admin', t);
    execute format($f$
      create policy %1$I on public.%2$I for update to authenticated
        using (org_id = public.auth_org_id() and public.is_admin())
        with check (org_id = public.auth_org_id() and public.is_admin())
    $f$, t || '_update_admin', t);
  end loop;
end;
$$;

-- -----------------------------------------------------------------------------
-- KUNDEPORTAL (forberedt, IKKE aktivert).
-- Når kundeportalen bygges, aktiveres policyer av denne typen. De gir kun
-- lesetilgang til egne bygg/anlegg, fullførte kontroller og avvik:
--
-- create policy buildings_select_customer on public.buildings
--   for select to authenticated
--   using (public.auth_role() = 'kunde'
--          and org_id = public.auth_org_id()
--          and customer_id = public.auth_customer_id()
--          and deleted_at is null);
--
-- create policy installations_select_customer on public.installations
--   for select to authenticated
--   using (public.auth_role() = 'kunde'
--          and org_id = public.auth_org_id()
--          and exists (select 1 from public.buildings b
--                      where b.id = building_id
--                        and b.customer_id = public.auth_customer_id()));
--
-- create policy inspections_select_customer on public.inspections
--   for select to authenticated
--   using (public.auth_role() = 'kunde' and status = 'fullfort'
--          and exists (select 1 from public.installations i
--                      join public.buildings b on b.id = i.building_id
--                      where i.id = installation_id
--                        and b.customer_id = public.auth_customer_id()));
-- (tilsvarende for deviations, inspection_results og attachments)
-- -----------------------------------------------------------------------------
