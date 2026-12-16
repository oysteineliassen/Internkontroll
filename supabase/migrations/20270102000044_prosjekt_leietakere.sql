-- =============================================================================
-- Prosjektnummer og leietakere (docs/forslag-prosjektnummer-leietakere.md)
--  1) buildings.project_number: gjeldende prosjektnummer (skrives inn for hånd).
--     buildings.project_history: tidligere numre [{number, from, to}] (nytt prosjekt).
--  2) inspections.project_number: øyeblikksbilde. Settes fra bygget ved opprettelse
--     hvis det er tomt, slik at gamle rapporter beholder gammelt nummer.
--     case_number (saksnr.) beholdes i databasen, men vises ikke lenger.
--  3) tenants: leietakere per bygg. Navnebytte med «ny leietaker i samme lokale»
--     legger det gamle navnet i previous_names [{name, until, by}].
--     Synkes til appen (hele firmaet, som bygg) så de kan legges til/endres uten nett.
--  4) deviations.tenant_id / common_area: avviket gjelder en leietaker eller fellesareal.
--     Ingen av delene = ikke angitt.
-- =============================================================================

-- ---------------------------------------------------------------- 1) bygg
alter table public.buildings add column if not exists project_number text;
alter table public.buildings add column if not exists project_history jsonb not null default '[]'::jsonb;

-- ---------------------------------------------------------------- 2) kontroll
alter table public.inspections add column if not exists project_number text;

create or replace function public.ik_inspection_project_number()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.project_number is null and new.installation_id is not null then
    select nullif(trim(b.project_number), '') into new.project_number
      from public.installations i join public.buildings b on b.id = i.building_id
     where i.id = new.installation_id;
  end if;
  return new;
end;
$$;
drop trigger if exists ik_15_project_number on public.inspections;
create trigger ik_15_project_number before insert on public.inspections
  for each row execute function public.ik_inspection_project_number();

-- Eksisterende kontroller som ikke er fullført får byggets nummer når det settes første gang
-- (gjøres i appen/nettsiden); fullførte rapporter røres aldri.

-- ---------------------------------------------------------------- 3) leietakere
create table if not exists public.tenants (
  id                uuid primary key default gen_random_uuid(),
  org_id            uuid not null references public.organizations(id),
  building_id       uuid not null references public.buildings(id),
  name              text not null,
  area              text,
  contact_name      text,
  contact_email     text,
  contact_phone     text,
  note              text,
  active            boolean not null default true,
  previous_names    jsonb not null default '[]'::jsonb,
  sort_order        int not null default 0,
  created_by        uuid default auth.uid(),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  client_updated_at timestamptz not null default now(),
  updated_by        uuid,
  deleted_at        timestamptz
);
create index if not exists tenants_building_idx on public.tenants (building_id) where deleted_at is null;
create index if not exists tenants_sync_idx on public.tenants (updated_at, id);
create trigger ik_10_before_write before insert or update on public.tenants
  for each row execute function public.ik_before_write();
create trigger ik_05_guard_org before update on public.tenants
  for each row execute function public.ik_guard_org_id();
create trigger ik_07_guard_soft_delete before insert or update on public.tenants
  for each row execute function public.ik_guard_soft_delete();

alter table public.tenants enable row level security;
create policy tenants_select_staff on public.tenants for select to authenticated
  using (org_id = public.auth_org_id() and public.is_staff());
create policy tenants_insert_staff on public.tenants for insert to authenticated
  with check (org_id = public.auth_org_id() and public.is_staff());
create policy tenants_update_staff on public.tenants for update to authenticated
  using (org_id = public.auth_org_id() and public.is_staff())
  with check (org_id = public.auth_org_id() and public.is_staff());
-- Begrenset tilgang (kundeansvarlig o.l.) og utbedrer/forvalter: bare byggene de har tilgang til
create policy tenants_scope on public.tenants as restrictive for all to authenticated
  using (public.ik_unscoped() or building_id in (select public.ik_scope_building_ids()))
  with check (public.ik_unscoped() or building_id in (select public.ik_scope_building_ids()));
create policy tenants_select_scoped on public.tenants for select to authenticated
  using (org_id = public.auth_org_id() and public.auth_role() in ('utbedrer', 'forvalter')
         and building_id in (select public.ik_scope_building_ids()));
grant select, insert, update on public.tenants to authenticated;

-- ---------------------------------------------------------------- 4) avvik
alter table public.deviations add column if not exists tenant_id uuid references public.tenants(id);
alter table public.deviations add column if not exists common_area boolean not null default false;
create index if not exists deviations_tenant_idx on public.deviations (tenant_id) where tenant_id is not null;
