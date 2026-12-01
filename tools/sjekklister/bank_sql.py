# Lager migrasjon 16 (sjekkpunktbank + nye fag) fra sjekkpunktbank_v2.json.
import json, os
HERE = os.path.dirname(os.path.abspath(__file__))
D = json.load(open(os.path.join(HERE, 'sjekkpunktbank_v2.json')))
OUT = os.path.join(HERE, '..', '..', 'supabase', 'migrations', '20261207000016_checkpoint_bank.sql')
def q(v):
    if v is None or v == '': return 'null'
    if isinstance(v, (int, float)): return str(v)
    return "'" + str(v).replace("'", "''") + "'"
ST = {'Kandidat til godkjenning': 'kandidat', 'Må verifiseres': 'verifiseres'}
rows = []
for i, it in enumerate(D['items']):
    rows.append('      (' + ', '.join(q(x) for x in [
        it['code'], it['fag'], it['modul'], (i + 1) * 10, it['text'], it.get('gjelder'), it['guidance'], it.get('kriterium'), it['ref'],
        it['dev'], it['action'], it['sev'], it['mt'], it['unit'], it['min'], it['max'], it['keywords'], it['origin'], it.get('kilde'),
        ST[it['status']]]) + ')')
OLD = "'elektro', 'brannalarm', 'nodlys', 'innbrudd', 'adgang', 'termografi'"
NEW = OLD + ", 'elbillading', 'solcelle', 'reservekraft', 'dorautomatikk', 'kamera', 'porttelefon', 'automasjon', 'nettverk'"
sql = f"""-- =============================================================================
-- Sjekkpunktbank: felles, søkbar database med sjekkpunkter på tvers av fag.
--  * Nye fag på anlegg og maler (elbillading, solceller, UPS, dørautomatikk,
--    kamera, porttelefon, SD/automasjon, nettverk/AV).
--  * checkpoint_bank: punktene. Bare admin oppretter, endrer og godkjenner.
--    Tekniker kan foreslå nye punkter (status «forslag»), som bare admin og
--    forslagsstiller ser til de er behandlet.
--  * inspection_results.bank_item_id / added_from: punkt lagt til på en kontroll
--    fra banken eller en annen mal. Teksten kopieres og låses på kontrollen.
--  * 214 punkter (utkast v2) legges inn for alle organisasjoner med status
--    «kandidat» eller «verifiseres» – må godkjennes av fagansvarlig.
-- Generert av tools/sjekklister/bank_sql.py fra sjekkpunktbank_v2.json.
-- =============================================================================

alter table public.installations drop constraint if exists installations_discipline_check;
alter table public.installations add constraint installations_discipline_check check (discipline in ({NEW}));
alter table public.checklist_templates drop constraint if exists checklist_templates_discipline_check;
alter table public.checklist_templates add constraint checklist_templates_discipline_check check (discipline in ({NEW}));

create table public.checkpoint_bank (
  id                        uuid primary key default gen_random_uuid(),
  org_id                    uuid not null references public.organizations(id),
  code                      text,                 -- stabil ID, f.eks. BS-01 (null for forslag)
  fag                       text not null check (fag in ({NEW}, 'felles', 'internkontroll')),
  area                      text,                 -- underområde
  sort_order                integer not null default 0,
  text                      text not null,
  applies_when              text,
  guidance                  text,                 -- metode / hva som skal registreres
  criterion                 text,                 -- akseptkriterium / hva det vurderes mot
  regulation_ref            text,
  default_deviation_title   text,
  default_deviation_action  text,
  default_severity          smallint check (default_severity between 1 and 3),
  measurement_type          text not null default 'none' check (measurement_type in ('none', 'number', 'text')),
  measurement_unit          text,
  limit_min                 numeric,
  limit_max                 numeric,
  keywords                  text,
  origin                    text check (origin in ('N', 'B')),
  source                    text,
  status                    text not null default 'forslag'
                            check (status in ('forslag', 'kandidat', 'verifiseres', 'godkjent', 'utgatt')),
  proposed_by               uuid references public.profiles(id),
  proposal_note             text,
  version                   integer not null default 1,
  created_at                timestamptz not null default now(),
  updated_at                timestamptz not null default now(),
  client_updated_at         timestamptz not null default now(),
  updated_by                uuid,
  deleted_at                timestamptz
);
create unique index checkpoint_bank_code_uq on public.checkpoint_bank (org_id, code) where code is not null and deleted_at is null;
create index checkpoint_bank_sync_idx on public.checkpoint_bank (updated_at, id);
create trigger ik_10_before_write before insert or update on public.checkpoint_bank
  for each row execute function public.ik_before_write();
create trigger ik_05_guard_org before update on public.checkpoint_bank
  for each row execute function public.ik_guard_org_id();
create trigger ik_07_guard_soft_delete before insert or update on public.checkpoint_bank
  for each row execute function public.ik_guard_soft_delete();

alter table public.checkpoint_bank enable row level security;
-- Les: staff ser alt unntatt andres forslag (admin ser alt)
create policy checkpoint_bank_select on public.checkpoint_bank for select to authenticated
  using (org_id = public.auth_org_id() and public.is_staff()
         and (status <> 'forslag' or proposed_by = auth.uid() or public.is_admin()));
-- Skriv: admin alt; tekniker bare egne forslag (og bare mens de er forslag)
create policy checkpoint_bank_insert on public.checkpoint_bank for insert to authenticated
  with check (org_id = public.auth_org_id()
              and (public.is_admin() or (public.is_staff() and status = 'forslag' and proposed_by = auth.uid())));
create policy checkpoint_bank_update on public.checkpoint_bank for update to authenticated
  using (org_id = public.auth_org_id()
         and (public.is_admin() or (public.is_staff() and status = 'forslag' and proposed_by = auth.uid())))
  with check (org_id = public.auth_org_id()
              and (public.is_admin() or (public.is_staff() and status = 'forslag' and proposed_by = auth.uid())));

-- Punkt lagt til på en kontroll fra banken eller en annen mal
alter table public.inspection_results add column bank_item_id uuid references public.checkpoint_bank(id);
alter table public.inspection_results add column added_from text;

create or replace function public.seed_checkpoint_bank(p_org uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  insert into public.checkpoint_bank (org_id, code, fag, area, sort_order, text, applies_when, guidance, criterion, regulation_ref,
    default_deviation_title, default_deviation_action, default_severity, measurement_type, measurement_unit, limit_min, limit_max,
    keywords, origin, source, status)
  select p_org, v.code, v.fag, v.area, v.sort_order, v.text, v.applies_when, v.guidance, v.criterion, v.regulation_ref,
    v.default_deviation_title, v.default_deviation_action, v.default_severity::smallint, v.measurement_type, v.measurement_unit,
    v.limit_min::numeric, v.limit_max::numeric, v.keywords, v.origin, v.source, v.status
  from (values
{',\n'.join(rows)}
  ) as v(code, fag, area, sort_order, text, applies_when, guidance, criterion, regulation_ref, default_deviation_title,
         default_deviation_action, default_severity, measurement_type, measurement_unit, limit_min, limit_max, keywords, origin, source, status)
  where not exists (select 1 from public.checkpoint_bank b where b.org_id = p_org and b.code = v.code);
end;
$$;
revoke execute on function public.seed_checkpoint_bank(uuid) from public, anon, authenticated;

select public.seed_checkpoint_bank(id) from public.organizations;

create or replace function public.ik_seed_bank_new_org()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public.seed_checkpoint_bank(new.id);
  return null;
end;
$$;
create trigger ik_42_seed_bank after insert on public.organizations
  for each row execute function public.ik_seed_bank_new_org();
"""
open(OUT, 'w').write(sql)
print(len(rows), 'punkter →', os.path.relpath(OUT))
