-- =============================================================================
-- Trinn A (rapport som i Norik):
--  * Avvik: kategori (avvik/observasjon/anbefaling) og valgfri grad (null = «Annet»)
--  * Kontroller: kontrollnummer, planlegging fra nettsiden (status «planlagt»)
--    og opplysninger til rapporten (formål, konklusjon, tilstand …)
--  * Vedlegg: forsidebilde per bygg
-- =============================================================================

-- ---------------------------------------------------------------- avvik
alter table public.deviations
  add column if not exists kind text not null default 'avvik'
    check (kind in ('avvik', 'observasjon', 'anbefaling'));
alter table public.deviations alter column severity drop not null;
alter table public.deviations alter column severity drop default;
comment on column public.deviations.kind is 'avvik | observasjon | anbefaling';
comment on column public.deviations.severity is
  '3 = haster, 2 = må utbedres, 1 = bør utbedres, null = annet (ikke gradert). Brukes bare når kind = avvik';

-- ---------------------------------------------------------------- løpenummer (felles)
-- Generalisert fra ik_deviation_number: tellerens navn kommer fra triggerargumentet.
create or replace function public.ik_assign_number()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_exists boolean;
begin
  if tg_op = 'INSERT' then
    execute format('select exists (select 1 from public.%I where id = $1)', tg_table_name) into v_exists using new.id;
    if not v_exists then
      insert into public.org_counters (org_id, name, value)
      values (new.org_id, tg_argv[0], 1)
      on conflict (org_id, name) do update set value = public.org_counters.value + 1
      returning value into new.number;
    end if;
  else
    new.number := old.number;
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------- kontroller
alter table public.inspections
  add column if not exists number         bigint,
  add column if not exists planned_year   integer,
  add column if not exists planned_month  integer check (planned_month between 1 and 12),
  add column if not exists planned_date   date,
  add column if not exists responsible_id uuid references public.profiles(id),
  add column if not exists observer_id    uuid references public.profiles(id),
  add column if not exists hour_estimate  numeric(6, 1),
  add column if not exists is_self_check  boolean not null default false,
  add column if not exists comment        text,   -- intern kommentar / beskjed til tekniker
  add column if not exists declaration    text,   -- kontrollerklæring
  add column if not exists purpose        text,   -- formål/hensikt
  add column if not exists conclusion     text,   -- konklusjon
  add column if not exists condition      text,   -- tilstand
  add column if not exists regulation_level text; -- referansenivå forskrift/norm

alter table public.inspections drop constraint if exists inspections_status_check;
alter table public.inspections add constraint inspections_status_check
  check (status in ('planlagt', 'utkast', 'fullfort'));
alter table public.inspections alter column started_at drop not null;

drop trigger if exists ik_20_inspection_number on public.inspections;
create trigger ik_20_inspection_number before insert or update on public.inspections
  for each row execute function public.ik_assign_number('inspection');
create unique index if not exists inspections_number_uq on public.inspections (org_id, number) where number is not null;

-- Nummerér eksisterende kontroller i rekkefølge
do $$
declare r record;
begin
  for r in select id, org_id from public.inspections where number is null order by created_at loop
    insert into public.org_counters (org_id, name, value) values (r.org_id, 'inspection', 1)
    on conflict (org_id, name) do update set value = public.org_counters.value + 1;
    update public.inspections i set number = (select value from public.org_counters c where c.org_id = r.org_id and c.name = 'inspection')
     where i.id = r.id;
  end loop;
end;
$$;

-- ---------------------------------------------------------------- forsidebilde per bygg
alter table public.attachments add column if not exists building_id uuid references public.buildings(id);
alter table public.attachments drop constraint if exists attachments_kind_check;
alter table public.attachments add constraint attachments_kind_check check (kind in ('foto', 'ir', 'dokument', 'forside'));
alter table public.attachments drop constraint if exists attachments_one_owner;
alter table public.attachments add constraint attachments_one_owner check (
  num_nonnulls(inspection_id, inspection_result_id, deviation_id, deviation_action_id,
               installation_id, asset_item_id, building_id) = 1
);
create index if not exists attachments_building_idx on public.attachments (building_id) where building_id is not null;
