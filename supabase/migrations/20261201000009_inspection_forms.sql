-- =============================================================================
-- Trinn B: Vedlegg på kontroller (som «Vedlegg» i Norik)
--
--  form_templates   – maler (admin): skjema (felt), tabell (rader) eller sjekkliste (Ja/Nei)
--  inspection_forms – utfylte vedlegg på en kontroll (kopi av malens definisjon + data)
--  deviations.form_id/form_row_id – avvik knyttet til en rad i et tabellvedlegg
--
-- definition (jsonb):
--   fields:    {"fields":  [{"key","label","type":"text|textarea|number|date|select|yesno","options":[...],"unit"}]}
--   table:     {"columns": [samme som fields]}            (rader får alltid status og evt. avvik)
--   checklist: {"items":   [{"key","text"}]}
-- data (jsonb):
--   fields:    {"values": {"<key>": "..."}}
--   table:     {"rows": [{"id","values":{...},"status":"ok|avvik|ia|null"}]}
--   checklist: {"answers": {"<key>": {"answer":"ja|nei|null","comment":"..."}}}
-- =============================================================================

create table public.form_templates (
  id                uuid primary key default gen_random_uuid(),
  org_id            uuid not null references public.organizations(id),
  name              text not null,
  kind              text not null check (kind in ('fields', 'table', 'checklist')),
  disciplines       text[] not null default '{}',   -- tom = alle fag
  auto_add          boolean not null default false, -- legges til automatisk på nye kontroller i faget
  definition        jsonb not null default '{}'::jsonb,
  sort_order        integer not null default 0,
  is_active         boolean not null default true,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  client_updated_at timestamptz not null default now(),
  updated_by        uuid,
  deleted_at        timestamptz
);

create table public.inspection_forms (
  id                uuid primary key default gen_random_uuid(),
  org_id            uuid not null references public.organizations(id),
  inspection_id     uuid not null references public.inspections(id),
  template_id       uuid references public.form_templates(id),
  title             text not null,
  kind              text not null check (kind in ('fields', 'table', 'checklist')),
  definition        jsonb not null default '{}'::jsonb,
  data              jsonb not null default '{}'::jsonb,
  sort_order        integer not null default 0,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  client_updated_at timestamptz not null default now(),
  updated_by        uuid,
  deleted_at        timestamptz
);
create index inspection_forms_insp_idx on public.inspection_forms (inspection_id, sort_order);

alter table public.deviations
  add column if not exists form_id uuid references public.inspection_forms(id),
  add column if not exists form_row_id text;

do $$
declare t text;
begin
  foreach t in array array['form_templates', 'inspection_forms'] loop
    execute format('create trigger ik_10_before_write before insert or update on public.%I for each row execute function public.ik_before_write()', t);
    execute format('create trigger ik_05_guard_org before update on public.%I for each row execute function public.ik_guard_org_id()', t);
    execute format('create index %I on public.%I (updated_at, id)', t || '_sync_idx', t);
    execute format('create index %I on public.%I (org_id)', t || '_org_idx', t);
    execute format('alter table public.%I enable row level security', t);
  end loop;
end;
$$;

drop trigger if exists ik_07_guard_soft_delete on public.form_templates;
create trigger ik_07_guard_soft_delete before insert or update on public.form_templates
  for each row execute function public.ik_guard_soft_delete();

-- Maler: alle i org leser, kun admin skriver (som sjekklistemaler)
create policy form_templates_select_staff on public.form_templates for select to authenticated
  using (org_id = public.auth_org_id() and public.is_staff());
create policy form_templates_insert_admin on public.form_templates for insert to authenticated
  with check (org_id = public.auth_org_id() and public.is_admin());
create policy form_templates_update_admin on public.form_templates for update to authenticated
  using (org_id = public.auth_org_id() and public.is_admin())
  with check (org_id = public.auth_org_id() and public.is_admin());

-- Vedlegg på kontroller: staff leser og skriver
create policy inspection_forms_select_staff on public.inspection_forms for select to authenticated
  using (org_id = public.auth_org_id() and public.is_staff());
create policy inspection_forms_insert_staff on public.inspection_forms for insert to authenticated
  with check (org_id = public.auth_org_id() and public.is_staff());
create policy inspection_forms_update_staff on public.inspection_forms for update to authenticated
  using (org_id = public.auth_org_id() and public.is_staff())
  with check (org_id = public.auth_org_id() and public.is_staff());
