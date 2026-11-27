-- =============================================================================
-- Internkontroll – kjerneskjema (trinn 1)
--
-- Konvensjoner:
--  * Alle synkbare tabeller har: id (uuid, generert på klient), org_id,
--    created_at, updated_at (settes ALLTID av server), client_updated_at
--    (enhetens endringstid, brukes til last-write-wins), updated_by, deleted_at.
--  * Ingen hard delete fra klienter – bruk deleted_at (tombstone).
--  * Fag (discipline) og statuser er text + CHECK (enklere å utvide enn enum).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Felles triggerfunksjon: tidsstempler + last-write-wins
-- -----------------------------------------------------------------------------
create or replace function public.ik_before_write()
returns trigger
language plpgsql
as $$
declare
  v_now timestamptz := clock_timestamp();
begin
  -- Klokkeskjevhet: en enhet med klokke langt fram i tid skal ikke "vinne" for alltid.
  if new.client_updated_at is null or new.client_updated_at > v_now + interval '5 minutes' then
    new.client_updated_at := v_now;
  end if;

  if tg_op = 'UPDATE' then
    -- LAST-WRITE-WINS: en eldre endring enn den lagrede forkastes stille.
    -- Raden returneres da ikke i upsert-svaret, og klienten logger konflikten.
    if new.client_updated_at < old.client_updated_at then
      return null;
    end if;
    new.created_at := old.created_at;
  else
    if new.created_at is null or new.created_at > v_now + interval '5 minutes' then
      new.created_at := v_now;
    end if;
  end if;

  new.updated_at := v_now;
  new.updated_by := coalesce(auth.uid(), new.updated_by);
  return new;
end;
$$;

comment on function public.ik_before_write() is
  'Setter updated_at/updated_by og håndhever last-write-wins på client_updated_at.';

-- org_id kan ikke flyttes mellom organisasjoner av vanlige brukere.
create or replace function public.ik_guard_org_id()
returns trigger
language plpgsql
as $$
begin
  if auth.uid() is not null and new.org_id is distinct from old.org_id then
    raise exception 'org_id kan ikke endres' using errcode = '42501';
  end if;
  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- Organisasjoner og brukere
-- -----------------------------------------------------------------------------
create table public.organizations (
  id                uuid primary key default gen_random_uuid(),
  name              text not null,
  org_no            text,
  address           text,
  phone             text,
  email             text,
  logo_path         text,           -- sti i storage, brukes av rapport (senere)
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  client_updated_at timestamptz not null default now(),
  updated_by        uuid,
  deleted_at        timestamptz
);

-- Tellere som ikke skal synkes (f.eks. løpenummer for avvik).
create table public.org_counters (
  org_id uuid   not null references public.organizations(id),
  name   text   not null,
  value  bigint not null default 0,
  primary key (org_id, name)
);

create table public.profiles (
  id                uuid primary key references auth.users(id) on delete cascade,
  org_id            uuid references public.organizations(id),
  full_name         text,
  email             text,
  phone             text,
  role              text not null default 'tekniker'
                    check (role in ('admin', 'tekniker', 'kunde')),
  customer_id       uuid,            -- kun for rolle 'kunde' (kundeportal, senere)
  active            boolean not null default true,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  client_updated_at timestamptz not null default now(),
  updated_by        uuid,
  deleted_at        timestamptz
);

-- -----------------------------------------------------------------------------
-- Kunde → Bygg → Anlegg
-- -----------------------------------------------------------------------------
create table public.customers (
  id                uuid primary key default gen_random_uuid(),
  org_id            uuid not null references public.organizations(id),
  name              text not null,
  org_no            text,
  contact_name      text,
  contact_email     text,
  contact_phone     text,
  invoice_address   text,
  notes             text,
  external_ref      text,            -- id fra Norik-eksport e.l. (gjentakbar import)
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  client_updated_at timestamptz not null default now(),
  updated_by        uuid,
  deleted_at        timestamptz
);

alter table public.profiles
  add constraint profiles_customer_fk foreign key (customer_id) references public.customers(id);

create table public.buildings (
  id                uuid primary key default gen_random_uuid(),
  org_id            uuid not null references public.organizations(id),
  customer_id       uuid not null references public.customers(id),
  name              text not null,
  address           text,
  postal_code       text,
  city              text,
  gnr_bnr           text,
  notes             text,
  external_ref      text,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  client_updated_at timestamptz not null default now(),
  updated_by        uuid,
  deleted_at        timestamptz
);

create table public.installations (
  id                uuid primary key default gen_random_uuid(),
  org_id            uuid not null references public.organizations(id),
  building_id       uuid not null references public.buildings(id),
  discipline        text not null
                    check (discipline in ('elektro', 'brannalarm', 'nodlys', 'innbrudd', 'adgang', 'termografi')),
  name              text not null,   -- f.eks. "Brannalarm, AutroSafe"
  manufacturer      text,
  model             text,
  serial_no         text,
  location          text,
  installed_year    integer,
  description       text,
  external_ref      text,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  client_updated_at timestamptz not null default now(),
  updated_by        uuid,
  deleted_at        timestamptz
);

-- -----------------------------------------------------------------------------
-- Sjekklistemaler
-- -----------------------------------------------------------------------------
create table public.checklist_templates (
  id                uuid primary key default gen_random_uuid(),
  org_id            uuid not null references public.organizations(id),
  discipline        text not null
                    check (discipline in ('elektro', 'brannalarm', 'nodlys', 'innbrudd', 'adgang', 'termografi')),
  name              text not null,
  description       text,
  version           integer not null default 1,
  is_active         boolean not null default true,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  client_updated_at timestamptz not null default now(),
  updated_by        uuid,
  deleted_at        timestamptz
);

create table public.checklist_items (
  id                        uuid primary key default gen_random_uuid(),
  org_id                    uuid not null references public.organizations(id),
  template_id               uuid not null references public.checklist_templates(id),
  sort_order                integer not null default 0,
  section                   text,
  text                      text not null,
  regulation_ref            text,
  guidance                  text,
  default_deviation_title   text,
  default_deviation_action  text,
  default_severity          smallint check (default_severity between 1 and 3),
  measurement_type          text not null default 'none'
                            check (measurement_type in ('none', 'number', 'text')),
  measurement_unit          text,
  limit_min                 numeric,
  limit_max                 numeric,
  created_at                timestamptz not null default now(),
  updated_at                timestamptz not null default now(),
  client_updated_at         timestamptz not null default now(),
  updated_by                uuid,
  deleted_at                timestamptz
);

-- -----------------------------------------------------------------------------
-- Årshjul
-- -----------------------------------------------------------------------------
create table public.schedule_tasks (
  id                  uuid primary key default gen_random_uuid(),
  org_id              uuid not null references public.organizations(id),
  installation_id     uuid not null references public.installations(id),
  template_id         uuid references public.checklist_templates(id),
  title               text not null,
  description         text,
  interval_months     integer not null check (interval_months > 0),
  next_due            date,
  last_done_at        timestamptz,
  last_inspection_id  uuid,          -- hindrer dobbel framskriving
  assigned_to         uuid references public.profiles(id),
  active              boolean not null default true,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  client_updated_at   timestamptz not null default now(),
  updated_by          uuid,
  deleted_at          timestamptz
);

-- -----------------------------------------------------------------------------
-- Kontroller
-- -----------------------------------------------------------------------------
create table public.inspections (
  id                uuid primary key default gen_random_uuid(),
  org_id            uuid not null references public.organizations(id),
  installation_id   uuid not null references public.installations(id),
  template_id       uuid references public.checklist_templates(id),
  schedule_task_id  uuid references public.schedule_tasks(id),
  title             text,
  performed_by      uuid references public.profiles(id),
  started_at        timestamptz not null default now(),
  completed_at      timestamptz,
  status            text not null default 'utkast' check (status in ('utkast', 'fullfort')),
  summary           text,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  client_updated_at timestamptz not null default now(),
  updated_by        uuid,
  deleted_at        timestamptz
);

create table public.inspection_results (
  id                uuid primary key default gen_random_uuid(),
  org_id            uuid not null references public.organizations(id),
  inspection_id     uuid not null references public.inspections(id),
  checklist_item_id uuid references public.checklist_items(id),
  -- Øyeblikksbilde av sjekkpunktet da kontrollen ble startet
  sort_order        integer not null default 0,
  section           text,
  item_text         text not null,
  regulation_ref    text,
  measurement_type  text not null default 'none' check (measurement_type in ('none', 'number', 'text')),
  measurement_unit  text,
  limit_min         numeric,
  limit_max         numeric,
  -- Svar
  result            text check (result in ('ok', 'avvik', 'ia')),  -- null = ubesvart
  measured_value    numeric,
  measured_text     text,
  comment           text,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  client_updated_at timestamptz not null default now(),
  updated_by        uuid,
  deleted_at        timestamptz,
  unique (inspection_id, checklist_item_id)
);

-- -----------------------------------------------------------------------------
-- Avvik
-- -----------------------------------------------------------------------------
create table public.deviations (
  id                     uuid primary key default gen_random_uuid(),
  org_id                 uuid not null references public.organizations(id),
  installation_id        uuid not null references public.installations(id),
  inspection_id          uuid references public.inspections(id),
  inspection_result_id   uuid references public.inspection_results(id),
  number                 bigint,      -- løpenummer per org, settes av server
  title                  text not null,
  description            text,
  action_text            text,        -- foreslått tiltak
  location               text,
  severity               smallint not null default 2 check (severity between 1 and 3), -- 3 = mest alvorlig
  cost_estimate          numeric(12, 2),
  responsible_profile_id uuid references public.profiles(id),
  responsible_text       text,
  due_date               date,
  status                 text not null default 'apen' check (status in ('apen', 'utbedret', 'lukket')),
  closed_at              timestamptz,
  closed_by              uuid references public.profiles(id),
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now(),
  client_updated_at      timestamptz not null default now(),
  updated_by             uuid,
  deleted_at             timestamptz
);

comment on column public.deviations.severity is '1 = lav, 2 = middels, 3 = høy (mest alvorlig)';

create table public.deviation_actions (
  id                uuid primary key default gen_random_uuid(),
  org_id            uuid not null references public.organizations(id),
  deviation_id      uuid not null references public.deviations(id),
  performed_by      uuid references public.profiles(id),
  performed_at      timestamptz not null default now(),
  comment           text,
  new_status        text check (new_status in ('apen', 'utbedret', 'lukket')),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  client_updated_at timestamptz not null default now(),
  updated_by        uuid,
  deleted_at        timestamptz
);

-- -----------------------------------------------------------------------------
-- Fagspesifikke lister (nødlys, detektorer, dører, termografipunkter …)
-- -----------------------------------------------------------------------------
create table public.asset_items (
  id                uuid primary key default gen_random_uuid(),
  org_id            uuid not null references public.organizations(id),
  installation_id   uuid not null references public.installations(id),
  kind              text not null,   -- 'nodlys' | 'detektor' | 'dor' | 'termopunkt' | …
  sort_order        integer not null default 0,
  label             text,            -- Nr / adresse / dørnavn
  data              jsonb not null default '{}'::jsonb,
  status            text,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  client_updated_at timestamptz not null default now(),
  updated_by        uuid,
  deleted_at        timestamptz
);

-- -----------------------------------------------------------------------------
-- Vedlegg – én eier per rad (eksplisitte FK-er gir referanseintegritet)
-- -----------------------------------------------------------------------------
create table public.attachments (
  id                    uuid primary key default gen_random_uuid(),
  org_id                uuid not null references public.organizations(id),
  inspection_id         uuid references public.inspections(id),
  inspection_result_id  uuid references public.inspection_results(id),
  deviation_id          uuid references public.deviations(id),
  deviation_action_id   uuid references public.deviation_actions(id),
  installation_id       uuid references public.installations(id),
  asset_item_id         uuid references public.asset_items(id),
  kind                  text not null default 'foto' check (kind in ('foto', 'ir', 'dokument')),
  storage_path          text not null,  -- {org_id}/{tabell}/{eier_id}/{id}.{ext}
  mime_type             text not null default 'image/jpeg',
  width                 integer,
  height                integer,
  size_bytes            bigint,
  caption               text,
  taken_at              timestamptz,
  sort_order            integer not null default 0,
  pair_id               uuid,           -- kobler IR-bilde og foto (termografi)
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  client_updated_at     timestamptz not null default now(),
  updated_by            uuid,
  deleted_at            timestamptz,
  constraint attachments_one_owner check (
    num_nonnulls(inspection_id, inspection_result_id, deviation_id,
                 deviation_action_id, installation_id, asset_item_id) = 1
  )
);

-- -----------------------------------------------------------------------------
-- Triggere og indekser for alle synkbare tabeller
-- -----------------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array[
    'organizations', 'profiles', 'customers', 'buildings', 'installations',
    'checklist_templates', 'checklist_items', 'schedule_tasks', 'inspections',
    'inspection_results', 'deviations', 'deviation_actions', 'asset_items', 'attachments'
  ] loop
    execute format(
      'create trigger ik_10_before_write before insert or update on public.%I
         for each row execute function public.ik_before_write()', t);
    execute format('create index %I on public.%I (updated_at, id)', t || '_sync_idx', t);
    if t not in ('organizations') then
      execute format(
        'create trigger ik_05_guard_org before update on public.%I
           for each row execute function public.ik_guard_org_id()', t);
      execute format('create index %I on public.%I (org_id)', t || '_org_idx', t);
    end if;
  end loop;
end;
$$;

-- FK-indekser
create index buildings_customer_idx         on public.buildings (customer_id);
create index installations_building_idx     on public.installations (building_id);
create index checklist_items_template_idx   on public.checklist_items (template_id, sort_order);
create index schedule_tasks_inst_idx        on public.schedule_tasks (installation_id);
create index schedule_tasks_due_idx         on public.schedule_tasks (org_id, next_due) where deleted_at is null and active;
create index inspections_inst_idx           on public.inspections (installation_id);
create index inspection_results_insp_idx    on public.inspection_results (inspection_id, sort_order);
create index deviations_inst_idx            on public.deviations (installation_id);
create index deviations_open_idx            on public.deviations (org_id, status) where deleted_at is null;
create index deviation_actions_dev_idx      on public.deviation_actions (deviation_id);
create index asset_items_inst_idx           on public.asset_items (installation_id, kind, sort_order);
create index attachments_result_idx         on public.attachments (inspection_result_id) where inspection_result_id is not null;
create index attachments_deviation_idx      on public.attachments (deviation_id) where deviation_id is not null;
create index attachments_action_idx         on public.attachments (deviation_action_id) where deviation_action_id is not null;
create index attachments_inspection_idx     on public.attachments (inspection_id) where inspection_id is not null;
create index attachments_installation_idx   on public.attachments (installation_id) where installation_id is not null;
create index attachments_asset_idx          on public.attachments (asset_item_id) where asset_item_id is not null;
create unique index deviations_number_uq    on public.deviations (org_id, number) where number is not null;
create index customers_ext_idx              on public.customers (org_id, external_ref) where external_ref is not null;
create index buildings_ext_idx              on public.buildings (org_id, external_ref) where external_ref is not null;
create index installations_ext_idx          on public.installations (org_id, external_ref) where external_ref is not null;
