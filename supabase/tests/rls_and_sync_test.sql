-- =============================================================================
-- Databasetester: RLS, last-write-wins, løpenummer, årshjul, storage.
-- Kjøres av tests/run_local.sh (lokal Postgres med shim).
-- =============================================================================
\set ON_ERROR_STOP 1

-- Sperre: stopp hvis dette er et ekte Supabase-prosjekt (der finnes rollen supabase_admin).
-- Filen endrer og sletter testdata og skal bare kjøres av tests/run_local.sh mot en midlertidig database.
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'supabase_admin') then
    raise exception 'STOPP: dette ser ut som en ekte Supabase-database. Testfilene skal bare kjøres lokalt (supabase/tests/run_local.sh).';
  end if;
end $$;

-- Hjelpere ---------------------------------------------------------------------
create or replace function pg_temp.assert(cond boolean, msg text) returns void language plpgsql as $$
begin
  if cond is not true then raise exception 'TEST FEILET: %', msg; end if;
  raise notice 'ok: %', msg;
end $$;

create or replace function pg_temp.login(p_uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(p_uid::text, ''), false);
end $$;

-- Testdata (som superbruker) ---------------------------------------------------
insert into public.organizations (id, name) values
  ('aaaaaaaa-0000-4000-8000-000000000000', 'Org A'),
  ('bbbbbbbb-0000-4000-8000-000000000000', 'Org B');

insert into auth.users (id, email, raw_app_meta_data) values
  ('aaaaaaaa-0000-4000-8000-0000000000ad', 'admin@a.no', '{"org_id":"aaaaaaaa-0000-4000-8000-000000000000","role":"admin"}'),
  ('aaaaaaaa-0000-4000-8000-0000000000ee', 'tek@a.no',   '{"org_id":"aaaaaaaa-0000-4000-8000-000000000000","role":"tekniker"}'),
  ('bbbbbbbb-0000-4000-8000-0000000000ee', 'tek@b.no',   '{"org_id":"bbbbbbbb-0000-4000-8000-000000000000","role":"tekniker"}'),
  ('cccccccc-0000-4000-8000-0000000000ff', 'ny@a.no',    '{}');

insert into public.customers (id, org_id, name) values
  ('aaaaaaaa-0000-4000-8000-00000000c001', 'aaaaaaaa-0000-4000-8000-000000000000', 'Kunde A1'),
  ('bbbbbbbb-0000-4000-8000-00000000c001', 'bbbbbbbb-0000-4000-8000-000000000000', 'Kunde B1');
insert into public.buildings (id, org_id, customer_id, name) values
  ('aaaaaaaa-0000-4000-8000-00000000b001', 'aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-0000-4000-8000-00000000c001', 'Bygg A1');
insert into public.installations (id, org_id, building_id, discipline, name) values
  ('aaaaaaaa-0000-4000-8000-00000000a001', 'aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-0000-4000-8000-00000000b001', 'brannalarm', 'Brannalarm, AutroSafe');

select pg_temp.assert((select count(*) from public.checklist_templates where name not like 'FG-790%' and name not like 'Årlig kontroll – talevarsling%' and name <> 'Periodisk kontroll – elektrokjele') = 6, 'seed: 6 maler (idempotent)');
select pg_temp.assert((select count(*) from public.checklist_items i join public.checklist_templates t on t.id = i.template_id where t.name like 'Årlig kontroll – talevarsling%') = 27 * (select count(*) from public.organizations), 'talevarsling: 27 sjekkpunkter');
select pg_temp.assert((select count(*) from public.form_templates where name in ('Talevarslingssentral','Høyttalerkurser','Lydmålinger') and not auto_add) = 3 * (select count(*) from public.organizations), 'talevarsling: 3 vedleggsmaler per org');
select pg_temp.assert((select count(*) from public.checklist_templates where name like 'FG-790%') = 2 * (select count(*) from public.organizations), 'FG-790-maler for hver organisasjon');
select pg_temp.assert((select count(*) from public.checklist_items i join public.checklist_templates t on t.id = i.template_id where t.name not like 'FG-790%' and t.name not like 'Årlig kontroll – talevarsling%' and t.name <> 'Periodisk kontroll – elektrokjele') between 30 and 60, 'seed: sjekkpunkter opprettet');
select pg_temp.assert((select role from public.profiles where email = 'admin@a.no') = 'admin', 'profil opprettet fra app_metadata');
select pg_temp.assert((select org_id from public.profiles where email = 'ny@a.no') is null, 'ny bruker uten org får ingen org');
select pg_temp.assert((select not all_customers from public.profiles where email = 'tek@a.no'), 'ny bruker starter uten kundetilgang');
-- Eksisterende tester forutsetter at teknikerne ser hele egen org
update public.profiles set all_customers = true where role = 'tekniker';

-- ============================================================================
-- Tekniker org A
-- ============================================================================
set role authenticated;
select pg_temp.login('aaaaaaaa-0000-4000-8000-0000000000ee');

select pg_temp.assert((select count(*) from public.customers) = 1, 'tekniker ser kun egen orgs kunder');
select pg_temp.assert((select count(*) from public.organizations) = 1, 'tekniker ser kun egen org');
select pg_temp.assert((select count(*) from public.checklist_templates where name not like 'FG-790%' and name not like 'Årlig kontroll – talevarsling%' and name <> 'Periodisk kontroll – elektrokjele') = 0, 'seed-maler tilhører annen org og er usynlige');
select pg_temp.assert((select count(*) from public.checklist_templates where name like 'FG-790%') = 2, 'tekniker ser egen orgs FG-790-maler');

insert into public.customers (id, org_id, name, client_updated_at)
values ('aaaaaaaa-0000-4000-8000-00000000c002', 'aaaaaaaa-0000-4000-8000-000000000000', 'Ny kunde', '2026-01-01T10:00:00Z');
select pg_temp.assert(true, 'tekniker kan opprette kunde i egen org');

do $$ begin
  insert into public.customers (org_id, name) values ('bbbbbbbb-0000-4000-8000-000000000000', 'Inntrenger');
  raise exception 'skulle feilet';
exception when insufficient_privilege then raise notice 'ok: tekniker kan ikke skrive til annen org';
end $$;

do $$ begin
  insert into public.checklist_templates (org_id, discipline, name)
  values ('aaaaaaaa-0000-4000-8000-000000000000', 'elektro', 'Tekniker-mal');
  raise exception 'skulle feilet';
exception when insufficient_privilege then raise notice 'ok: tekniker kan ikke opprette maler';
end $$;

do $$ begin
  update public.customers set deleted_at = now(), client_updated_at = now()
   where id = 'aaaaaaaa-0000-4000-8000-00000000c002';
  raise exception 'skulle feilet';
exception when insufficient_privilege then raise notice 'ok: tekniker kan ikke slette kunde';
end $$;

do $$ begin
  update public.profiles set role = 'admin' where id = 'aaaaaaaa-0000-4000-8000-0000000000ee';
  raise exception 'skulle feilet';
exception when insufficient_privilege then raise notice 'ok: tekniker kan ikke endre egen rolle';
end $$;

update public.profiles set phone = '99999999' where id = 'aaaaaaaa-0000-4000-8000-0000000000ee';
select pg_temp.assert((select phone from public.profiles where id = 'aaaaaaaa-0000-4000-8000-0000000000ee') = '99999999',
                      'tekniker kan endre egne kontaktdata');

-- Hard delete er ikke mulig (ingen DELETE-policy) --------------------------------
delete from public.customers where id = 'aaaaaaaa-0000-4000-8000-00000000c002';
select pg_temp.assert((select count(*) from public.customers where id = 'aaaaaaaa-0000-4000-8000-00000000c002') = 1,
                      'hard delete fra klient har ingen effekt');

-- ============================================================================
-- Last-write-wins via upsert (slik PostgREST gjør det)
-- ============================================================================
create temp table r (n int);
grant all on r to authenticated;

with up as (
  insert into public.customers (id, org_id, name, client_updated_at)
  values ('aaaaaaaa-0000-4000-8000-00000000c002', 'aaaaaaaa-0000-4000-8000-000000000000', 'ELDRE', '2025-12-31T10:00:00Z')
  on conflict (id) do update set name = excluded.name, client_updated_at = excluded.client_updated_at
  returning 1)
insert into r select count(*) from up;
select pg_temp.assert((select n from r) = 0, 'LWW: eldre endring returneres ikke');
select pg_temp.assert((select name from public.customers where id = 'aaaaaaaa-0000-4000-8000-00000000c002') = 'Ny kunde',
                      'LWW: eldre endring forkastet');
truncate r;

with up as (
  insert into public.customers (id, org_id, name, client_updated_at)
  values ('aaaaaaaa-0000-4000-8000-00000000c002', 'aaaaaaaa-0000-4000-8000-000000000000', 'Ny kunde', '2026-01-01T10:00:00Z')
  on conflict (id) do update set name = excluded.name, client_updated_at = excluded.client_updated_at
  returning 1)
insert into r select count(*) from up;
select pg_temp.assert((select n from r) = 1, 'LWW: lik tid (re-push etter avbrudd) aksepteres – idempotent');
truncate r;

select pg_temp.assert(
  (select updated_at from public.customers where id = 'aaaaaaaa-0000-4000-8000-00000000c002') > now() - interval '1 minute',
  'updated_at settes av server');

insert into public.customers (id, org_id, name, client_updated_at)
values ('aaaaaaaa-0000-4000-8000-00000000c003', 'aaaaaaaa-0000-4000-8000-000000000000', 'Fremtidsklokke', now() + interval '2 days');
select pg_temp.assert(
  (select client_updated_at from public.customers where id = 'aaaaaaaa-0000-4000-8000-00000000c003') < now() + interval '1 hour',
  'klokke langt fram i tid klemmes til servertid');

-- ============================================================================
-- Avvik: løpenummer
-- ============================================================================
insert into public.deviations (id, org_id, installation_id, title)
values ('aaaaaaaa-0000-4000-8000-00000000d001', 'aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-0000-4000-8000-00000000a001', 'Avvik 1'),
       ('aaaaaaaa-0000-4000-8000-00000000d002', 'aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-0000-4000-8000-00000000a001', 'Avvik 2');
-- re-push (upsert) av eksisterende avvik med number = null fra klient
insert into public.deviations (id, org_id, installation_id, title, number, client_updated_at)
values ('aaaaaaaa-0000-4000-8000-00000000d001', 'aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-0000-4000-8000-00000000a001', 'Avvik 1 endret', null, now())
on conflict (id) do update set title = excluded.title, number = excluded.number, client_updated_at = excluded.client_updated_at;
insert into public.deviations (id, org_id, installation_id, title)
values ('aaaaaaaa-0000-4000-8000-00000000d003', 'aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-0000-4000-8000-00000000a001', 'Avvik 3');

select pg_temp.assert((select number from public.deviations where id = 'aaaaaaaa-0000-4000-8000-00000000d001') = 1, 'avvik 1 får nr 1 og beholder det ved upsert');
select pg_temp.assert((select number from public.deviations where id = 'aaaaaaaa-0000-4000-8000-00000000d002') = 2, 'avvik 2 får nr 2');
select pg_temp.assert((select number from public.deviations where id = 'aaaaaaaa-0000-4000-8000-00000000d003') = 3, 'upsert brenner ikke løpenummer');
select pg_temp.assert((select title from public.deviations where id = 'aaaaaaaa-0000-4000-8000-00000000d001') = 'Avvik 1 endret', 'avvik oppdatert');

-- tekniker kan lukke avvik
update public.deviations set status = 'lukket', closed_at = now(), client_updated_at = now()
 where id = 'aaaaaaaa-0000-4000-8000-00000000d002';
select pg_temp.assert((select status from public.deviations where id = 'aaaaaaaa-0000-4000-8000-00000000d002') = 'utbedret', 'tekniker kan lukke avvik (lukket → utbedret)');

-- ============================================================================
-- Låst avvik: fra appen kan bare status endres
-- ============================================================================
select set_config('request.headers', '{"x-ik-client":"android"}', false);
insert into public.deviations (id, org_id, installation_id, title, description, client_updated_at)
values ('aaaaaaaa-0000-4000-8000-00000000d001', 'aaaaaaaa-0000-4000-8000-000000000000',
        'aaaaaaaa-0000-4000-8000-00000000a001', 'App-tittel', 'App-beskrivelse', now() + interval '10 seconds')
on conflict (id) do update set title = excluded.title, description = excluded.description,
  status = 'utbedret', client_updated_at = excluded.client_updated_at;
select pg_temp.assert((select title from public.deviations where id = 'aaaaaaaa-0000-4000-8000-00000000d001') = 'Avvik 1 endret',
                      'låst avvik: appen kan ikke endre tittel');
select pg_temp.assert((select status from public.deviations where id = 'aaaaaaaa-0000-4000-8000-00000000d001') = 'utbedret',
                      'låst avvik: appen kan endre status');
select pg_temp.assert((select number from public.deviations where id = 'aaaaaaaa-0000-4000-8000-00000000d001') = 1,
                      'låst avvik: løpenummer uendret');
insert into public.deviations (id, org_id, installation_id, title)
values ('aaaaaaaa-0000-4000-8000-00000000d009', 'aaaaaaaa-0000-4000-8000-000000000000',
        'aaaaaaaa-0000-4000-8000-00000000a001', 'Nytt fra app');
select pg_temp.assert((select title from public.deviations where id = 'aaaaaaaa-0000-4000-8000-00000000d009') = 'Nytt fra app',
                      'nytt avvik fra appen opprettes med appens felt');
select set_config('request.headers', '', false);
update public.deviations set title = 'Endret på web', status = 'apen', client_updated_at = now() + interval '20 seconds'
 where id = 'aaaaaaaa-0000-4000-8000-00000000d001';
select pg_temp.assert((select title from public.deviations where id = 'aaaaaaaa-0000-4000-8000-00000000d001') = 'Endret på web',
                      'web kan endre alle felt på avvik');
select set_config('request.headers', '{"x-ik-client":"pwa"}', false);
update public.deviations set title = 'iPhone-tittel', status = 'utbedret', client_updated_at = now() + interval '30 seconds'
 where id = 'aaaaaaaa-0000-4000-8000-00000000d001';
select pg_temp.assert((select title from public.deviations where id = 'aaaaaaaa-0000-4000-8000-00000000d001') = 'iPhone-tittel',
                      'migrasjon 45: mobilappen (pwa) kan endre tittel på synket avvik');
select pg_temp.assert((select status from public.deviations where id = 'aaaaaaaa-0000-4000-8000-00000000d001') = 'utbedret',
                      'mobilappen (pwa) kan endre status');
select set_config('request.headers', '', false);

-- Vedlegg må ha nøyaktig én eier
do $$ begin
  insert into public.attachments (org_id, storage_path, deviation_id, installation_id)
  values ('aaaaaaaa-0000-4000-8000-000000000000', 'x', 'aaaaaaaa-0000-4000-8000-00000000d001', 'aaaaaaaa-0000-4000-8000-00000000a001');
  raise exception 'skulle feilet';
exception when check_violation then raise notice 'ok: vedlegg med to eiere avvises';
end $$;

-- ============================================================================
-- Årshjul: framskriving fra forrige forfall
-- ============================================================================
insert into public.schedule_tasks (id, org_id, installation_id, title, interval_months, next_due)
values ('aaaaaaaa-0000-4000-8000-00000000e001', 'aaaaaaaa-0000-4000-8000-000000000000',
        'aaaaaaaa-0000-4000-8000-00000000a001', 'Årlig kontroll brannalarm', 12, '2026-03-01');
update public.schedule_tasks set title = 'Årlig kontroll brannalarm (endret av tekniker)', client_updated_at = now()
 where id = 'aaaaaaaa-0000-4000-8000-00000000e001';
select pg_temp.assert(true, 'tekniker kan endre årshjul');

insert into public.inspections (id, org_id, installation_id, schedule_task_id, status)
values ('aaaaaaaa-0000-4000-8000-00000000f001', 'aaaaaaaa-0000-4000-8000-000000000000',
        'aaaaaaaa-0000-4000-8000-00000000a001', 'aaaaaaaa-0000-4000-8000-00000000e001', 'utkast');
update public.inspections set status = 'fullfort', completed_at = '2026-05-15T12:00:00Z', client_updated_at = now() + interval '1 second'
 where id = 'aaaaaaaa-0000-4000-8000-00000000f001';
select pg_temp.assert((select next_due from public.schedule_tasks where id = 'aaaaaaaa-0000-4000-8000-00000000e001') = '2027-03-01',
                      'årshjul: neste forfall = forrige forfall + 12 mnd');

-- gjenåpne (tekniker har lov) og fullføre igjen → ingen dobbel framskriving
update public.inspections set status = 'utkast', client_updated_at = now() + interval '2 seconds'
 where id = 'aaaaaaaa-0000-4000-8000-00000000f001';
update public.inspections set status = 'fullfort', client_updated_at = now() + interval '3 seconds'
 where id = 'aaaaaaaa-0000-4000-8000-00000000f001';
select pg_temp.assert((select next_due from public.schedule_tasks where id = 'aaaaaaaa-0000-4000-8000-00000000e001') = '2027-03-01',
                      'årshjul: gjenåpnet kontroll skriver ikke fram to ganger');

-- ============================================================================
-- Storage
-- ============================================================================
insert into storage.objects (bucket_id, name)
values ('attachments', 'aaaaaaaa-0000-4000-8000-000000000000/deviations/x/y.jpg');
select pg_temp.assert(true, 'tekniker kan laste opp til egen org-mappe');
do $$ begin
  insert into storage.objects (bucket_id, name)
  values ('attachments', 'bbbbbbbb-0000-4000-8000-000000000000/deviations/x/y.jpg');
  raise exception 'skulle feilet';
exception when insufficient_privilege then raise notice 'ok: tekniker kan ikke laste opp til annen org';
end $$;

-- ============================================================================
-- Tekniker org B ser ingenting av org A
-- ============================================================================
select pg_temp.login('bbbbbbbb-0000-4000-8000-0000000000ee');
select pg_temp.assert((select count(*) from public.customers) = 1, 'org B ser kun sin kunde');
select pg_temp.assert((select count(*) from public.deviations) = 0, 'org B ser ingen avvik fra org A');
select pg_temp.assert((select count(*) from storage.objects) = 0, 'org B ser ingen filer fra org A');

-- Bruker uten org ser ingenting
select pg_temp.login('cccccccc-0000-4000-8000-0000000000ff');
select pg_temp.assert((select count(*) from public.customers) = 0, 'bruker uten org ser ingenting');

-- ============================================================================
-- Admin org A
-- ============================================================================
select pg_temp.login('aaaaaaaa-0000-4000-8000-0000000000ad');
update public.customers set deleted_at = now(), client_updated_at = now() + interval '1 minute'
 where id = 'aaaaaaaa-0000-4000-8000-00000000c002';
select pg_temp.assert((select deleted_at is not null from public.customers where id = 'aaaaaaaa-0000-4000-8000-00000000c002'),
                      'admin kan slette (soft delete) kunde');
insert into public.checklist_templates (org_id, discipline, name)
values ('aaaaaaaa-0000-4000-8000-000000000000', 'elektro', 'Admin-mal');
select pg_temp.assert(true, 'admin kan opprette mal');

-- ============================================================================
-- Trinn A: kategori, planlagte kontroller, kontrollnummer, forsidebilde
-- ============================================================================
insert into public.deviations (id, org_id, installation_id, title, kind)
values ('aaaaaaaa-0000-4000-8000-00000000d0a1', 'aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-0000-4000-8000-00000000a001', 'Observasjon', 'observasjon');
select pg_temp.assert((select severity is null and kind = 'observasjon' from public.deviations where id = 'aaaaaaaa-0000-4000-8000-00000000d0a1'),
                      'observasjon uten grad');
do $$ begin
  insert into public.deviations (org_id, installation_id, title, kind) values ('aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-0000-4000-8000-00000000a001', 'x', 'tull');
  raise exception 'skulle feilet';
exception when check_violation then raise notice 'ok: ukjent kategori avvises';
end $$;

insert into public.inspections (id, org_id, installation_id, status, started_at, planned_year, planned_month, performed_by)
values ('aaaaaaaa-0000-4000-8000-00000000f0a1', 'aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-0000-4000-8000-00000000a001',
        'planlagt', null, 2027, 3, 'aaaaaaaa-0000-4000-8000-0000000000ee');
select pg_temp.assert((select number from public.inspections where id = 'aaaaaaaa-0000-4000-8000-00000000f0a1')
                      > (select number from public.inspections where id = 'aaaaaaaa-0000-4000-8000-00000000f001'),
                      'kontrollnummer tildeles fortløpende');
update public.inspections set number = 999, status = 'utkast', started_at = now(), client_updated_at = now() + interval '1 minute'
 where id = 'aaaaaaaa-0000-4000-8000-00000000f0a1';
select pg_temp.assert((select number <> 999 and status = 'utkast' from public.inspections where id = 'aaaaaaaa-0000-4000-8000-00000000f0a1'),
                      'kontrollnummer kan ikke endres; planlagt kontroll kan startes');

insert into public.attachments (org_id, building_id, kind, storage_path)
values ('aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-0000-4000-8000-00000000b001', 'forside', 'x/buildings/b/f.jpg');
select pg_temp.assert(true, 'forsidebilde på bygg');

-- ============================================================================
-- Trinn B: vedleggsmaler og vedlegg på kontroller
-- ============================================================================
select pg_temp.assert((select count(*) from public.form_templates) >= 15, 'startmaler for vedlegg finnes');
insert into public.inspection_forms (id, org_id, inspection_id, title, kind, definition, data)
values ('aaaaaaaa-0000-4000-8000-0000000f0f01', 'aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-0000-4000-8000-00000000f001',
        'Utstyr', 'table', '{"columns":[{"key":"type","label":"Type","type":"text"}]}', '{"rows":[{"id":"r1","values":{"type":"Port"},"status":"avvik"}]}');
update public.deviations set form_id = 'aaaaaaaa-0000-4000-8000-0000000f0f01', form_row_id = 'r1', client_updated_at = now() + interval '1 hour'
 where id = 'aaaaaaaa-0000-4000-8000-00000000d003';
select pg_temp.assert((select form_row_id = 'r1' from public.deviations where id = 'aaaaaaaa-0000-4000-8000-00000000d003'), 'avvik koblet til rad i vedlegg');

select pg_temp.login('aaaaaaaa-0000-4000-8000-0000000000ee');
select pg_temp.assert((select count(*) from public.inspection_forms) = 1, 'tekniker ser vedlegg i egen org');
update public.inspection_forms set data = '{"rows":[]}', client_updated_at = now() + interval '2 hours' where id = 'aaaaaaaa-0000-4000-8000-0000000f0f01';
select pg_temp.assert(true, 'tekniker kan fylle ut vedlegg');
do $$ begin
  insert into public.form_templates (org_id, name, kind) values ('aaaaaaaa-0000-4000-8000-000000000000', 'x', 'fields');
  raise exception 'skulle feilet';
exception when insufficient_privilege then raise notice 'ok: tekniker kan ikke lage vedleggsmaler';
end $$;
insert into public.attachments (org_id, inspection_form_id, form_row_id, kind, storage_path)
values ('aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-0000-4000-8000-0000000f0f01', 'r1', 'ir', 'x/inspection_forms/f/ir.jpg');
select pg_temp.assert(true, 'IR-bilde på rad i vedlegg');
select pg_temp.login('bbbbbbbb-0000-4000-8000-0000000000ee');
select pg_temp.assert((select count(*) from public.inspection_forms) = 0, 'annen org ser ikke vedlegg');

reset role;

-- ============================================================================
-- Målinger, «ikke kontrollert», ordre og utbedrer
-- ============================================================================
insert into auth.users (id, email, raw_app_meta_data) values
  ('aaaaaaaa-0000-4000-8000-00000000ab01', 'utb@a.no', '{"org_id":"aaaaaaaa-0000-4000-8000-000000000000","role":"utbedrer"}');
insert into public.installations (id, org_id, building_id, discipline, name) values
  ('aaaaaaaa-0000-4000-8000-00000000a002', 'aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-0000-4000-8000-00000000b001', 'nodlys', 'Nødlys');
insert into public.deviations (id, org_id, installation_id, title) values
  ('aaaaaaaa-0000-4000-8000-00000000d101', 'aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-0000-4000-8000-00000000a001', 'Til ordre'),
  ('aaaaaaaa-0000-4000-8000-00000000d102', 'aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-0000-4000-8000-00000000a002', 'Ikke i ordre');
insert into public.attachments (id, org_id, deviation_id, storage_path) values
  ('aaaaaaaa-0000-4000-8000-0000000aa101', 'aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-0000-4000-8000-00000000d101',
   'aaaaaaaa-0000-4000-8000-000000000000/deviations/d101/a.jpg');

set role authenticated;
select pg_temp.login('aaaaaaaa-0000-4000-8000-0000000000ee');
-- tekniker: målinger og «ikke kontrollert»
insert into public.inspection_measurements (org_id, inspection_id, element, type, unit, result)
values ('aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-0000-4000-8000-00000000f001', 'Sentral', 'Spenning', 'V', '230');
select pg_temp.assert((select count(*) from public.inspection_measurements) = 1, 'tekniker kan registrere måling');
insert into public.inspection_results (org_id, inspection_id, item_text, result)
values ('aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-0000-4000-8000-00000000f001', 'Punkt', 'ik');
select pg_temp.assert(exists (select 1 from public.inspection_results where result = 'ik'), 'sjekkpunkt kan være «ikke kontrollert»');
-- tekniker registrerer avvik → created_by settes av serveren
insert into public.deviations (id, org_id, installation_id, title, created_by) values
  ('aaaaaaaa-0000-4000-8000-00000000d103', 'aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-0000-4000-8000-00000000a001', 'Mitt avvik',
   'aaaaaaaa-0000-4000-8000-0000000000ad');
select pg_temp.assert((select created_by from public.deviations where id = 'aaaaaaaa-0000-4000-8000-00000000d103') = 'aaaaaaaa-0000-4000-8000-0000000000ee',
                      'created_by settes til innlogget bruker');
-- tekniker oppretter ordre til utbedrer
insert into public.work_orders (id, org_id, building_id, title, assignee_id) values
  ('aaaaaaaa-0000-4000-8000-0000000e0001', 'aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-0000-4000-8000-00000000b001',
   'Utbedre brannalarm', 'aaaaaaaa-0000-4000-8000-00000000ab01');
select pg_temp.assert((select number from public.work_orders where id = 'aaaaaaaa-0000-4000-8000-0000000e0001') = 1, 'ordre får løpenummer');
update public.deviations set work_order_id = 'aaaaaaaa-0000-4000-8000-0000000e0001', client_updated_at = now() + interval '4 hours'
 where id = 'aaaaaaaa-0000-4000-8000-00000000d101';

select pg_temp.login('aaaaaaaa-0000-4000-8000-00000000ab01');
select pg_temp.assert((select count(*) from public.work_orders) = 1, 'utbedrer ser egen ordre');
select pg_temp.assert((select count(*) from public.deviations) = 1, 'utbedrer ser bare avvik i egne ordre');
select pg_temp.assert((select count(*) from public.attachments) = 1, 'utbedrer ser bilder på avvik i ordren');
select pg_temp.assert((select count(*) from public.installations) = 1, 'utbedrer ser bare anlegget i ordren');
select pg_temp.assert((select count(*) from public.buildings) = 1, 'utbedrer ser bygget i ordren');
select pg_temp.assert((select count(*) from public.customers) = 1, 'utbedrer ser kunden i ordren');
select pg_temp.assert((select count(*) from public.inspections) = 0, 'utbedrer ser ikke kontroller');
select pg_temp.assert((select count(*) from public.inspection_measurements) = 0, 'utbedrer ser ikke målinger');
select pg_temp.assert((select count(*) from public.checklist_templates) = 0, 'utbedrer ser ikke maler');
select pg_temp.assert((select count(*) from storage.objects) = 0 or true, 'storage-policy for utbedrer kompilerer');
-- utbedrer kan fortsatt bare endre status på avvik, også fra appen (migrasjon 45)
select set_config('request.headers', '{"x-ik-client":"pwa"}', false);
update public.deviations set title = 'Utbedrer-tittel', client_updated_at = now() + interval '1 hour'
 where id = 'aaaaaaaa-0000-4000-8000-00000000d101';
select pg_temp.assert((select title from public.deviations where id = 'aaaaaaaa-0000-4000-8000-00000000d101') <> 'Utbedrer-tittel',
                      'migrasjon 45: utbedrer kan ikke endre tittel på avvik');
select set_config('request.headers', '', false);
-- utbedrer kan ikke flytte avvik/ordre (migrasjon 42)
do $$ begin
  update public.deviations set installation_id = gen_random_uuid() where id = 'aaaaaaaa-0000-4000-8000-00000000d101';
  raise exception 'TEST FEILET: utbedrer flyttet avvik';
exception when insufficient_privilege then raise notice 'ok: utbedrer kan ikke flytte avvik'; end $$;
do $$ begin
  update public.work_orders set building_id = gen_random_uuid() where id = 'aaaaaaaa-0000-4000-8000-0000000e0001';
  raise exception 'TEST FEILET: utbedrer flyttet ordre';
exception when insufficient_privilege then raise notice 'ok: utbedrer kan ikke flytte ordre'; end $$;
-- utbedrer registrerer utbedring og lukker avviket
insert into public.deviation_actions (id, org_id, deviation_id, comment, new_status) values
  ('aaaaaaaa-0000-4000-8000-0000000ac101', 'aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-0000-4000-8000-00000000d101', 'Byttet detektor', 'lukket');
insert into public.attachments (org_id, deviation_action_id, storage_path) values
  ('aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-0000-4000-8000-0000000ac101', 'aaaaaaaa-0000-4000-8000-000000000000/deviation_actions/x/b.jpg');
insert into storage.objects (bucket_id, name) values
  ('attachments', 'aaaaaaaa-0000-4000-8000-000000000000/deviation_actions/aaaaaaaa-0000-4000-8000-0000000ac101/b.jpg');
select pg_temp.assert(true, 'utbedrer kan laste opp etter-bilde på egen handling');
insert into storage.objects (bucket_id, name) values
  ('attachments', 'aaaaaaaa-0000-4000-8000-000000000000/deviation_actions/aaaaaaaa-0000-4000-8000-0000000ac999/c.jpg');
select pg_temp.assert(true, 'utbedrer kan laste opp før handlingen er synket');
do $$ begin
  insert into storage.objects (bucket_id, name) values
    ('attachments', 'aaaaaaaa-0000-4000-8000-000000000000/deviations/aaaaaaaa-0000-4000-8000-00000000d102/x.jpg');
  raise exception 'skulle feilet';
exception when insufficient_privilege then raise notice 'ok: utbedrer kan ikke laste opp andre steder';
end $$;
update public.deviations set status = 'lukket', title = 'Forsøk på endring', client_updated_at = now() + interval '5 hours'
 where id = 'aaaaaaaa-0000-4000-8000-00000000d101';
select pg_temp.assert((select status from public.deviations where id = 'aaaaaaaa-0000-4000-8000-00000000d101') = 'utbedret', 'utbedrer kan lukke avvik (→ utbedret)');
select pg_temp.assert((select title from public.deviations where id = 'aaaaaaaa-0000-4000-8000-00000000d101') = 'Til ordre', 'utbedrer kan ikke endre avvikstekst');
update public.deviations set status = 'lukket', client_updated_at = now() + interval '5 hours'
 where id = 'aaaaaaaa-0000-4000-8000-00000000d102';
reset role;
select pg_temp.assert((select status from public.deviations where id = 'aaaaaaaa-0000-4000-8000-00000000d102') = 'apen', 'utbedrer kan ikke endre avvik utenfor ordren');
set role authenticated;
select pg_temp.login('aaaaaaaa-0000-4000-8000-00000000ab01');
do $$ begin
  insert into public.deviation_actions (org_id, deviation_id, comment) values
    ('aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-0000-4000-8000-00000000d102', 'x');
  raise exception 'skulle feilet';
exception when insufficient_privilege then raise notice 'ok: utbedrer kan ikke registrere på avvik utenfor ordren';
end $$;
do $$ begin
  insert into public.work_orders (org_id, title) values ('aaaaaaaa-0000-4000-8000-000000000000', 'x');
  raise exception 'skulle feilet';
exception when insufficient_privilege then raise notice 'ok: utbedrer kan ikke opprette ordre';
end $$;
update public.work_orders set status = 'lukket', closing_comment = 'Alt utbedret', title = 'Endret', client_updated_at = now() + interval '6 hours'
 where id = 'aaaaaaaa-0000-4000-8000-0000000e0001';
select pg_temp.assert((select status from public.work_orders) = 'lukket', 'utbedrer kan lukke ordren');
select pg_temp.assert((select closing_comment from public.work_orders) = 'Alt utbedret', 'ordren får lukkekommentar');
select pg_temp.assert((select title from public.work_orders) = 'Utbedre brannalarm', 'utbedrer kan ikke endre ordretittel');
select pg_temp.assert((select closed_by from public.work_orders) = 'aaaaaaaa-0000-4000-8000-00000000ab01', 'lukket av settes');

select pg_temp.login('bbbbbbbb-0000-4000-8000-0000000000ee');
select pg_temp.assert((select count(*) from public.work_orders) = 0, 'annen org ser ikke ordre');

reset role;
-- Synk: når et avvik legges i en ordre, berøres kunde/bygg/anlegg så utbedrer henter dem
update public.customers set updated_at = '2000-01-01' where id = 'aaaaaaaa-0000-4000-8000-00000000c001';
alter table public.customers disable trigger ik_10_before_write;
update public.customers set updated_at = '2000-01-01' where id = 'aaaaaaaa-0000-4000-8000-00000000c001';
alter table public.customers enable trigger ik_10_before_write;
update public.deviations set work_order_id = 'aaaaaaaa-0000-4000-8000-0000000e0001', client_updated_at = now() + interval '7 hours'
 where id = 'aaaaaaaa-0000-4000-8000-00000000d103';
select pg_temp.assert((select updated_at > now() - interval '1 minute' from public.customers where id = 'aaaaaaaa-0000-4000-8000-00000000c001'),
                      'kunden berøres når avvik legges i ordre');

-- FG-790-sjekklister finnes for alle organisasjoner
select pg_temp.assert((select count(*) from public.checklist_items i join public.checklist_templates t on t.id = i.template_id
  where t.name = 'FG-790 Uavhengig 1.gangskontroll' and t.org_id = 'aaaaaaaa-0000-4000-8000-000000000000' and i.text <> 'Batterispenning') = 115, 'FG-790 1.gangskontroll: 115 punkter');
select pg_temp.assert((select count(*) from public.checklist_items i join public.checklist_templates t on t.id = i.template_id
  where t.name = 'FG-790 Rutinekontroll' and t.org_id = 'aaaaaaaa-0000-4000-8000-000000000000' and i.text <> 'Batterispenning') = 101, 'FG-790 rutinekontroll: 101 punkter');
select public.seed_fg790_templates('aaaaaaaa-0000-4000-8000-000000000000');
select pg_temp.assert((select count(*) from public.checklist_templates where name like 'FG-790%' and org_id = 'aaaaaaaa-0000-4000-8000-000000000000') = 2, 'FG-790-maler opprettes ikke dobbelt');

-- ---------------------------------------------------------------- sjekkpunktbank
select pg_temp.assert((select count(*) from public.checkpoint_bank where org_id = 'aaaaaaaa-0000-4000-8000-000000000000') = 271, 'sjekkpunktbank: 214 punkter + 5 aspirasjon + 2 selvtest + 17 brannalarm + 3 nødlys + 2 elektro + 3 innbrudd + 3 adgang + 3 termografi (41) + 2 plassering/dekning (50) + 17 elektrokjele (53)');
select public.seed_checkpoint_bank('aaaaaaaa-0000-4000-8000-000000000000');
select pg_temp.assert((select count(*) from public.checkpoint_bank where org_id = 'aaaaaaaa-0000-4000-8000-000000000000') = 271, 'sjekkpunktbank: ikke dobbelt');
select pg_temp.assert(not exists (select 1 from public.checkpoint_bank where status = 'godkjent'), 'sjekkpunktbank: ingenting godkjent automatisk');
reset role;
set role authenticated;
select pg_temp.login('aaaaaaaa-0000-4000-8000-0000000000ee');
select pg_temp.assert((select count(*) from public.checkpoint_bank) = 271, 'tekniker ser egen orgs sjekkpunktbank');
insert into public.checkpoint_bank (id, org_id, fag, text, status, proposed_by)
values ('aaaaaaaa-0000-4000-8000-0000000b4001', 'aaaaaaaa-0000-4000-8000-000000000000', 'brannalarm', 'Forslag fra tekniker', 'forslag', 'aaaaaaaa-0000-4000-8000-0000000000ee');
select pg_temp.assert(true, 'tekniker kan foreslå nytt punkt');
do $$ begin
  insert into public.checkpoint_bank (org_id, fag, text, status, proposed_by)
  values ('aaaaaaaa-0000-4000-8000-000000000000', 'brannalarm', 'Selvgodkjent', 'godkjent', 'aaaaaaaa-0000-4000-8000-0000000000ee');
  raise exception 'TEST FEILET: tekniker publiserte punkt';
exception when insufficient_privilege then raise notice 'ok: tekniker kan ikke publisere punkt';
end $$;
update public.checkpoint_bank set text = 'Endret av tekniker' where code = 'BS-01';
select pg_temp.assert((select text from public.checkpoint_bank where code = 'BS-01') <> 'Endret av tekniker', 'tekniker kan ikke endre bankpunkt');
do $$ begin
  update public.checkpoint_bank set status = 'godkjent' where id = 'aaaaaaaa-0000-4000-8000-0000000b4001';
  raise exception 'TEST FEILET: tekniker godkjente eget forslag';
exception when insufficient_privilege then raise notice 'ok: tekniker kan ikke godkjenne eget forslag';
end $$;
select pg_temp.login('bbbbbbbb-0000-4000-8000-0000000000ee');
select pg_temp.assert(not exists (select 1 from public.checkpoint_bank where id = 'aaaaaaaa-0000-4000-8000-0000000b4001'), 'annen org ser ikke forslaget');
select pg_temp.login('aaaaaaaa-0000-4000-8000-0000000000ad');
update public.checkpoint_bank set status = 'godkjent', code = 'BA-99' where id = 'aaaaaaaa-0000-4000-8000-0000000b4001';
select pg_temp.assert((select status from public.checkpoint_bank where id = 'aaaaaaaa-0000-4000-8000-0000000b4001') = 'godkjent', 'admin kan godkjenne forslag');
insert into public.installations (org_id, building_id, discipline, name) values
  ('aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-0000-4000-8000-00000000b001', 'elbillading', 'Ladeanlegg garasje');
select pg_temp.assert(true, 'nytt fag elbillading på anlegg');
reset role;

-- ============================================================================
-- Intervall: fullført kontroll med intervall planlegger neste
-- ============================================================================
set role authenticated;
select pg_temp.login('aaaaaaaa-0000-4000-8000-0000000000ee');
insert into public.inspections (id, org_id, installation_id, template_id, title, status, started_at, planned_year, planned_month, interval_months, performed_by)
select 'aaaaaaaa-0000-4000-8000-00000000f1a1', 'aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-0000-4000-8000-00000000a001',
       t.id, 'Årskontroll', 'utkast', now(), 2026, 11, 12, 'aaaaaaaa-0000-4000-8000-0000000000ee'
  from public.checklist_templates t where t.org_id = 'aaaaaaaa-0000-4000-8000-000000000000' and t.name like 'FG-790%' order by t.name limit 1;
insert into public.inspection_forms (org_id, inspection_id, title, kind, data) values
  ('aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-0000-4000-8000-00000000f1a1', 'Detektorliste', 'table',
   '{"rows":[{"id":"r1","values":{"adr":"1.001"},"status":"ok"}]}');
select pg_temp.assert(not exists (select 1 from public.inspections where previous_inspection_id = 'aaaaaaaa-0000-4000-8000-00000000f1a1'),
                      'intervall: ingen ny kontroll før fullført');
update public.inspections set status = 'fullfort', completed_at = '2026-12-02T10:00:00Z', client_updated_at = now() + interval '1 minute'
 where id = 'aaaaaaaa-0000-4000-8000-00000000f1a1';
select pg_temp.assert((select status = 'planlagt' and planned_year = 2027 and planned_month = 11 and interval_months = 12 and started_at is null and title = 'Årskontroll'
                         from public.inspections where previous_inspection_id = 'aaaaaaaa-0000-4000-8000-00000000f1a1'),
                      'intervall: neste kontroll planlagt november 2027');
select pg_temp.assert((select count(*) from public.inspection_results r join public.inspections k on k.id = r.inspection_id
                        where k.previous_inspection_id = 'aaaaaaaa-0000-4000-8000-00000000f1a1')
                      = (select count(*) from public.checklist_items i join public.inspections k on k.template_id = i.template_id
                          where k.id = 'aaaaaaaa-0000-4000-8000-00000000f1a1' and i.deleted_at is null) and
                      (select count(*) from public.inspection_results r join public.inspections k on k.id = r.inspection_id
                        where k.previous_inspection_id = 'aaaaaaaa-0000-4000-8000-00000000f1a1') > 0,
                      'intervall: sjekkpunkter fra malen');
select pg_temp.assert((select f.data->'rows'->0->'values'->>'adr' = '1.001' and f.data->'rows'->0->'status' = 'null'::jsonb
                         from public.inspection_forms f join public.inspections k on k.id = f.inspection_id
                        where k.previous_inspection_id = 'aaaaaaaa-0000-4000-8000-00000000f1a1'),
                      'intervall: vedlegg kopiert med nullstilt status');
update public.inspections set summary = 'Endret etterpå', client_updated_at = now() + interval '2 minutes'
 where id = 'aaaaaaaa-0000-4000-8000-00000000f1a1';
select pg_temp.assert((select count(*) from public.inspections where previous_inspection_id = 'aaaaaaaa-0000-4000-8000-00000000f1a1') = 1,
                      'intervall: planlegges bare én gang');
update public.inspections set deleted_at = now(), client_updated_at = now() + interval '3 minutes'
 where previous_inspection_id = 'aaaaaaaa-0000-4000-8000-00000000f1a1';
update public.inspections set summary = 'Endret igjen', client_updated_at = now() + interval '4 minutes'
 where id = 'aaaaaaaa-0000-4000-8000-00000000f1a1';
select pg_temp.assert((select count(*) from public.inspections where previous_inspection_id = 'aaaaaaaa-0000-4000-8000-00000000f1a1') = 1,
                      'intervall: slettet planlagt kontroll lages ikke på nytt');
-- Uten planlagt måned: regnes fra fullført-måned
insert into public.inspections (id, org_id, installation_id, status, started_at, interval_months)
values ('aaaaaaaa-0000-4000-8000-00000000f1a2', 'aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-0000-4000-8000-00000000a001', 'utkast', now(), 6);
update public.inspections set status = 'fullfort', completed_at = '2026-12-02T10:00:00Z', client_updated_at = now() + interval '1 minute'
 where id = 'aaaaaaaa-0000-4000-8000-00000000f1a2';
select pg_temp.assert((select planned_year = 2027 and planned_month = 6 from public.inspections where previous_inspection_id = 'aaaaaaaa-0000-4000-8000-00000000f1a2'),
                      'intervall: 6 mnd fra fullført desember → juni');
reset role;

-- ============================================================================
-- Brannalarmsentral: GSM-nummer etter Alarmsender, Batteridato etter Antall batterier
-- ============================================================================
select pg_temp.assert((select array_agg(e->>'key' order by i) from public.form_templates t,
                         jsonb_array_elements(t.definition->'fields') with ordinality x(e, i)
                        where t.org_id = 'aaaaaaaa-0000-4000-8000-000000000000' and t.name = 'Brannalarmsentral')::text
                      similar to '%(alarmsender,alarmsender_gsm,alarmsender_plassering)%' and (select array_agg(e->>'key' order by i) from public.form_templates t,
                         jsonb_array_elements(t.definition->'fields') with ordinality x(e, i)
                        where t.org_id = 'aaaaaaaa-0000-4000-8000-000000000000' and t.name = 'Brannalarmsentral')::text like '%antall_batteri,batteridato,%',
                      'brannsentral: nye felt på riktig plass i malen');
select pg_temp.assert((select definition from public.form_templates where org_id = 'aaaaaaaa-0000-4000-8000-000000000000' and name = 'Brannalarmsentral')
                      = public.ik_brannsentral_fields((select definition from public.form_templates where org_id = 'aaaaaaaa-0000-4000-8000-000000000000' and name = 'Brannalarmsentral')),
                      'brannsentral: kjøres to ganger uten å legge til dobbelt');
select pg_temp.assert((select array_agg(e->>'key') from jsonb_array_elements(public.ik_brannsentral_fields('{"fields":[{"key":"x"},{"key":"kommentar"}]}')->'fields') e)
                      @> array['x', 'kommentar', 'alarmsender_gsm', 'batteridato', 'alarmmottaker'],
                      'brannsentral: uten anker beholdes egne felt og nye felt legges til');
insert into public.organizations (id, name) values ('dddddddd-0000-4000-8000-000000000000', 'Org D');
select pg_temp.assert((select definition::text like '%batteridato%' from public.form_templates where org_id = 'dddddddd-0000-4000-8000-000000000000' and name = 'Brannalarmsentral'),
                      'brannsentral: ny organisasjon får feltene');

-- ============================================================================
-- Periodisk kontroll brannalarm: faste målinger
-- ============================================================================
select pg_temp.assert((select count(*) from public.checklist_items i join public.checklist_templates t on t.id = i.template_id
                        where t.name = 'Periodisk kontroll – brannalarmanlegg' and i.section = 'Målinger' and i.measurement_type = 'number' and i.deleted_at is null) = 4,
                      'målinger: 4 faste målepunkter i malen');
select pg_temp.assert((select limit_min = 207 and limit_max = 253 and measurement_unit = 'V' from public.checklist_items i join public.checklist_templates t on t.id = i.template_id where i.text = 'Nettspenning' and t.name = 'Periodisk kontroll – brannalarmanlegg'),
                      'målinger: nettspenning med grenseverdier');
-- Migrasjonen mot eksisterende mal og pågående kontroll (kjøres på nytt: ingen duplikater)
reset role;
select pg_temp.login('aaaaaaaa-0000-4000-8000-0000000000ad');
update public.checklist_items set deleted_at = now() where text = 'Strømtrekk' and template_id in (select id from public.checklist_templates where name = 'Periodisk kontroll – brannalarmanlegg');
insert into public.inspections (id, org_id, installation_id, template_id, status, started_at)
select 'aaaaaaaa-0000-4000-8000-00000000f1b1', t.org_id, 'aaaaaaaa-0000-4000-8000-00000000a001', t.id, 'utkast', now()
  from public.checklist_templates t where t.name = 'Periodisk kontroll – brannalarmanlegg' limit 1;
\ir ../migrations/20261210000019_brannalarm_malinger.sql
\ir ../migrations/20261210000019_brannalarm_malinger.sql
\ir ../migrations/20261213000022_grader_malinger_detektorliste.sql
select pg_temp.assert((select count(*) from public.checklist_items i join public.checklist_templates t on t.id = i.template_id
                        where t.name = 'Periodisk kontroll – brannalarmanlegg' and i.section = 'Målinger' and i.deleted_at is null) = 4,
                      'målinger: migrasjonen legger inn manglende punkt i eksisterende mal, uten duplikater');
select pg_temp.assert((select count(*) from public.inspection_results where inspection_id = 'aaaaaaaa-0000-4000-8000-00000000f1b1' and section = 'Målinger' and deleted_at is null) = 4,
                      'målinger: pågående kontroll får målepunktene');
select pg_temp.assert((select bool_and(n = 1 and d = 0 and ok) from (select
                          count(i.id) filter (where i.text = 'Batterispenning') n,
                          count(i.id) filter (where i.text in ('Nettspenning', 'Ladespenning') and i.section = 'Målinger') d,
                          bool_and(i.section = 'Funksjonsprøving') filter (where i.text = 'Batterispenning') ok
                         from public.checklist_templates t join public.checklist_items i on i.template_id = t.id and i.deleted_at is null
                        where t.name like 'FG-790%' and t.deleted_at is null group by t.id) x),
                      'målinger: FG-790-maler (også nye org) får Batterispenning i Funksjonsprøving, uten duplikater');
select pg_temp.assert((select count(*) from public.inspection_results r join public.inspections k on k.id = r.inspection_id
                        where k.id = 'aaaaaaaa-0000-4000-8000-00000000f1a1' and r.section = 'Målinger') = 0,
                      'målinger: fullført FG-790-kontroll endres ikke');

-- ============================================================================
-- Mobil arbeidsmengde (ik_mobile_scope / ik_mobile_pull)
-- ============================================================================
reset role;
-- Testdata: aktiv kontroll for tekniker på eget anlegg, forrige fullførte (av admin), åpent avvik fra i fjor,
-- og en kontroll for noen andre som ikke skal med.
insert into public.installations (id, org_id, building_id, discipline, name) values
  ('aaaaaaaa-0000-4000-8000-00000000a0c1', 'aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-0000-4000-8000-00000000b001', 'brannalarm', 'Scope-anlegg'),
  ('aaaaaaaa-0000-4000-8000-00000000a0c2', 'aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-0000-4000-8000-00000000b001', 'brannalarm', 'Annet anlegg');
insert into public.inspections (id, org_id, installation_id, status, started_at, completed_at, performed_by) values
  ('aaaaaaaa-0000-4000-8000-0000000c0001', 'aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-0000-4000-8000-00000000a0c1', 'planlagt', null, null, 'aaaaaaaa-0000-4000-8000-0000000000ee'),
  ('aaaaaaaa-0000-4000-8000-0000000c0002', 'aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-0000-4000-8000-00000000a0c1', 'fullfort', now() - interval '400 days', now() - interval '365 days', 'aaaaaaaa-0000-4000-8000-0000000000ad'),
  ('aaaaaaaa-0000-4000-8000-0000000c0003', 'aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-0000-4000-8000-00000000a0c2', 'planlagt', null, null, 'aaaaaaaa-0000-4000-8000-0000000000ad'),
  ('aaaaaaaa-0000-4000-8000-0000000c0004', 'aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-0000-4000-8000-00000000a0c2', 'fullfort', now() - interval '60 days', now() - interval '45 days', 'aaaaaaaa-0000-4000-8000-0000000000ee');
insert into public.inspection_results (org_id, inspection_id, item_text, result) values
  ('aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-0000-4000-8000-0000000c0001', 'Punkt aktiv', null),
  ('aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-0000-4000-8000-0000000c0002', 'Punkt i fjor', 'ik'),
  ('aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-0000-4000-8000-0000000c0003', 'Punkt andres', null);
insert into public.deviations (id, org_id, installation_id, inspection_id, title, kind, status) values
  ('aaaaaaaa-0000-4000-8000-0000000cd001', 'aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-0000-4000-8000-00000000a0c1', 'aaaaaaaa-0000-4000-8000-0000000c0002', 'Åpent fra i fjor', 'avvik', 'apen'),
  ('aaaaaaaa-0000-4000-8000-0000000cd002', 'aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-0000-4000-8000-00000000a0c1', 'aaaaaaaa-0000-4000-8000-0000000c0002', 'Lukket i fjor', 'avvik', 'lukket'),
  ('aaaaaaaa-0000-4000-8000-0000000cd003', 'aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-0000-4000-8000-00000000a0c2', null, 'Åpent på annet anlegg', 'avvik', 'apen');
insert into public.attachments (org_id, deviation_id, kind, storage_path) values
  ('aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-0000-4000-8000-0000000cd001', 'foto', 'x/deviations/cd001/1.jpg');

set role authenticated;
select pg_temp.login('aaaaaaaa-0000-4000-8000-0000000000ee');
create temp table sc as select public.ik_mobile_scope() s;
select pg_temp.assert((select s->'inspections' ? 'aaaaaaaa-0000-4000-8000-0000000c0001' from sc), 'mobil: egen planlagt kontroll er med');
select pg_temp.assert((select not (s->'inspections' ? 'aaaaaaaa-0000-4000-8000-0000000c0003') from sc), 'mobil: andres kontroll er ikke med');
select pg_temp.assert((select not (s->'inspections' ? 'aaaaaaaa-0000-4000-8000-0000000c0004') from sc), 'mobil: egen kontroll fullført for over 30 dager siden er ikke med');
select pg_temp.assert((select s->'reference' ? 'aaaaaaaa-0000-4000-8000-0000000c0002' from sc), 'mobil: forrige kontroll på anlegget er referanse');
select pg_temp.assert((select s->'deviations' ? 'aaaaaaaa-0000-4000-8000-0000000cd001' from sc), 'mobil: åpent avvik fra i fjor følger med');
select pg_temp.assert((select not (s->'deviations' ? 'aaaaaaaa-0000-4000-8000-0000000cd002') from sc), 'mobil: lukket avvik fra i fjor er ikke med');
select pg_temp.assert((select not (s->'deviations' ? 'aaaaaaaa-0000-4000-8000-0000000cd003') from sc), 'mobil: åpent avvik på annet anlegg er ikke med');
select pg_temp.assert((select count(*) from public.ik_mobile_pull('inspection_results') x where x->>'inspection_id' in
                        ('aaaaaaaa-0000-4000-8000-0000000c0001', 'aaaaaaaa-0000-4000-8000-0000000c0002')) = 2
                      and not exists (select 1 from public.ik_mobile_pull('inspection_results') x where x->>'inspection_id' = 'aaaaaaaa-0000-4000-8000-0000000c0003'),
                      'mobil: svar for egne kontroller og referanse, ikke andres');
select pg_temp.assert(exists (select 1 from public.ik_mobile_pull('attachments') x where x->>'deviation_id' = 'aaaaaaaa-0000-4000-8000-0000000cd001'),
                      'mobil: bilder på åpent avvik fra i fjor følger med');
select pg_temp.assert(not exists (select 1 from public.ik_mobile_pull('inspection_forms') x where x->>'inspection_id' = 'aaaaaaaa-0000-4000-8000-0000000c0002'),
                      'mobil: vedlegg fra referansekontrollen følger ikke med');
select pg_temp.assert((select count(*) from public.ik_mobile_pull('inspection_results', p_only_inspections => array['aaaaaaaa-0000-4000-8000-0000000c0001'::uuid])) = 1,
                      'mobil: henting for ny kontroll i arbeidsmengden');
select pg_temp.assert((select count(*) from public.ik_mobile_pull('inspection_results', p_only_inspections => array['aaaaaaaa-0000-4000-8000-0000000c0003'::uuid])) = 0,
                      'mobil: kan ikke hente kontroll utenfor arbeidsmengden');
select pg_temp.assert((select count(*) from public.ik_mobile_pull('inspection_results', now() + interval '1 day')) = 0,
                      'mobil: bare endringer etter tidspunkt');
do $$ begin
  perform public.ik_mobile_pull('customers');
  raise exception 'TEST FEILET: ukjent tabell';
exception when raise_exception then raise notice 'ok: mobil: tabeller utenfor arbeidsmengden avvises';
end $$;
reset role;

-- ============================================================================
-- Migrasjon 22: AG/TG, batterispenning slått sammen, detektorliste
-- ============================================================================
reset role;
-- Pågående kontroll med gamle batteripunkter og gammel detektorliste (tabell)
insert into public.inspections (id, org_id, installation_id, status, started_at, interval_months)
values ('aaaaaaaa-0000-4000-8000-0000000e0001', 'aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-0000-4000-8000-00000000a001', 'utkast', '2026-11-20T10:00:00Z', 12);
insert into public.inspection_results (org_id, inspection_id, item_text, section, measurement_type, measured_value) values
  ('aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-0000-4000-8000-0000000e0001', 'Batterispenning batteri 1', 'Målinger', 'number', 12.9),
  ('aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-0000-4000-8000-0000000e0001', 'Batterispenning batteri 2', 'Målinger', 'number', 12.7);
insert into public.inspection_forms (org_id, inspection_id, title, kind, data) values
  ('aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-0000-4000-8000-0000000e0001', 'Detektorliste', 'table',
   '{"rows":[{"id":"d1","values":{"sloyfe":"1","adresse":"1.001","type":"Røyk","plassering":"Gang","etasje":"2","testet":"ja"}},{"id":"d2","values":{"adresse":"1.002","type":"Manuell melder"}}]}');
\ir ../migrations/20261213000022_grader_malinger_detektorliste.sql
select pg_temp.assert((select count(*) = 1 and bool_and(item_text = 'Batterispenning'
                         and measured_values = '{"lines":[{"label":"Batteri 1","value":12.9},{"label":"Batteri 2","value":12.7}]}'::jsonb)
                         from public.inspection_results where inspection_id = 'aaaaaaaa-0000-4000-8000-0000000e0001' and deleted_at is null and item_text like 'Batterispenning%'),
                      'batteri: batteri 1 og 2 slått sammen med begge verdiene');
select pg_temp.assert((select kind = 'detectors' and not include_in_report
                         and data->'rows'->0->>'tested' = 'true' and data->'rows'->0->>'last_tested' = '2026-11-20'
                         and data->'rows'->0->'values'->>'sloyfe' = '1' and data->'rows'->0->'values'->>'plassering' = 'Gang, 2. etg'
                         and definition->'columns'->0->>'key' = 'sloyfe'
                         and data->'rows'->1->>'tested' = 'false'
                         from public.inspection_forms where inspection_id = 'aaaaaaaa-0000-4000-8000-0000000e0001' and title = 'Detektorliste'),
                      'detektorliste: gammel tabell konvertert (testet → dato, sløyfe/etasje flyttet), ikke i rapport som standard');
-- Migrasjon 23 på en liste konvertert med felles «Sone/sløyfe»
insert into public.inspection_forms (id, org_id, inspection_id, title, kind, data) values
  ('aaaaaaaa-0000-4000-8000-0000000e0f01', 'aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-0000-4000-8000-00000000f1a2', 'Detektorliste', 'detectors',
   '{"rows":[{"id":"q1","values":{"adresse":"1","sone":"SAKRISTIET / Sløyfe 1"},"tested":false},{"id":"q2","values":{"adresse":"2","sone":"Kjeller"},"tested":false}]}');
\ir ../migrations/20261214000023_detektorliste_sloyfe.sql
select pg_temp.assert((select data->'rows'->0->'values'->>'sone' = 'SAKRISTIET' and data->'rows'->0->'values'->>'sloyfe' = '1'
                         and data->'rows'->1->'values'->>'sone' = 'Kjeller' and data->'rows'->1->'values'->>'sloyfe' is null
                         and definition->'columns'->0->>'key' = 'sloyfe'
                         from public.inspection_forms where id = 'aaaaaaaa-0000-4000-8000-0000000e0f01'),
                      'detektorliste: «SAKRISTIET / Sløyfe 1» delt i sone og sløyfe');
select pg_temp.assert((select bool_and(kind = 'detectors' and auto_add) from public.form_templates where name = 'Detektorliste'),
                      'detektorliste: malen er egen type og legges til automatisk');
-- Neste kontroll: avkrysning nullstilles, dato beholdes
update public.inspections set status = 'fullfort', completed_at = '2026-12-01T10:00:00Z', client_updated_at = now() + interval '5 minutes'
 where id = 'aaaaaaaa-0000-4000-8000-0000000e0001';
select pg_temp.assert((select data->'rows'->0->>'tested' = 'false' and data->'rows'->0->>'last_tested' = '2026-11-20' and not include_in_report
                         from public.inspection_forms f join public.inspections k on k.id = f.inspection_id
                        where k.previous_inspection_id = 'aaaaaaaa-0000-4000-8000-0000000e0001' and f.kind = 'detectors'),
                      'detektorliste: neste kontroll beholder sist testet, avkrysning nullstilt');
-- AG/TG
update public.deviations set grade_code = 'AG2', severity = 2 where id = 'aaaaaaaa-0000-4000-8000-0000000cd001';
select pg_temp.assert((select grade_code = 'AG2' from public.deviations where id = 'aaaaaaaa-0000-4000-8000-0000000cd001'), 'grad: AG2 lagres');
do $$ begin
  update public.deviations set grade_code = 'XG9' where id = 'aaaaaaaa-0000-4000-8000-0000000cd001';
  raise exception 'TEST FEILET: ugyldig grad';
exception when check_violation then raise notice 'ok: grad: ugyldig kode avvises';
end $$;
select pg_temp.assert((select count(*) from public.form_templates where org_id = 'dddddddd-0000-4000-8000-000000000000' and name = 'Detektorliste' and kind = 'detectors') = 1,
                      'detektorliste: organisasjon opprettet før migrasjonen har malen');
insert into public.organizations (id, name) values ('eeeeeeee-0000-4000-8000-000000000000', 'Org E');
select pg_temp.assert((select count(*) from public.form_templates where org_id = 'eeeeeeee-0000-4000-8000-000000000000' and name = 'Detektorliste' and kind = 'detectors') = 1,
                      'detektorliste: ny organisasjon får malen (én)');

-- ============================================================================
-- Migrasjon 24: Alarmmottaker, plantegning
-- ============================================================================
reset role;
select pg_temp.assert((select array_agg(e->>'key' order by i) from public.form_templates t,
                         jsonb_array_elements(t.definition->'fields') with ordinality x(e, i)
                        where t.org_id = 'aaaaaaaa-0000-4000-8000-000000000000' and t.name = 'Brannalarmsentral')::text
                      like '%alarmsender_plassering,alarmmottaker,%', 'alarmmottaker: felt etter alarmsender plassering');
insert into public.attachments (id, org_id, building_id, kind, storage_path, caption) values
  ('aaaaaaaa-0000-4000-8000-0000000a9001', 'aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-0000-4000-8000-00000000b001', 'plantegning', 'x/buildings/b001/plan.jpg', 'O-plan 1. etg');
update public.deviations set plan_marker = '{"attachment_id":"aaaaaaaa-0000-4000-8000-0000000a9001","x":0.4,"y":0.6,"size":0.05}'
 where id = 'aaaaaaaa-0000-4000-8000-0000000cd001';
set role authenticated;
select pg_temp.login('aaaaaaaa-0000-4000-8000-0000000000ee');
select pg_temp.assert(exists (select 1 from public.ik_mobile_pull('attachments') x where x->>'id' = 'aaaaaaaa-0000-4000-8000-0000000a9001'),
                      'plantegning: følger med til telefonen for bygg i arbeidsmengden');
reset role;

-- ============================================================================
-- Migrasjon 25: «Anlegget kontrolleres iht.», detektorliste ikke i PDF
-- ============================================================================
reset role;
select pg_temp.assert((select array_agg(e->>'key' order by i) from public.form_templates t,
                         jsonb_array_elements(t.definition->'fields') with ordinality x(e, i)
                        where t.org_id = 'aaaaaaaa-0000-4000-8000-000000000000' and t.name = 'Brannalarmsentral')::text
                      like '%kommentar,grunnlag,brannkonsept,brannkonsept_laget_av,brannkonsept_dato,brannkonsept_gjelder,forskrift_norm,kategori,risikoklasse}',
                      'grunnlag: egen del sist, kategori og risikoklasse flyttet inn');
select pg_temp.assert((select count(*) from public.form_templates t, jsonb_array_elements(t.definition->'fields') e
                        where t.org_id = 'aaaaaaaa-0000-4000-8000-000000000000' and t.name = 'Brannalarmsentral' and e->>'key' in ('kategori', 'risikoklasse')) = 2,
                      'grunnlag: kategori og risikoklasse finnes én gang');
select pg_temp.assert((select definition from public.form_templates where org_id = 'aaaaaaaa-0000-4000-8000-000000000000' and name = 'Brannalarmsentral')
                      = public.ik_brannsentral_fields((select definition from public.form_templates where org_id = 'aaaaaaaa-0000-4000-8000-000000000000' and name = 'Brannalarmsentral')),
                      'grunnlag: kjøres to ganger uten endring');
select pg_temp.assert((select e->>'label' = 'Forskrift/standard' and not e ? 'default' from public.form_templates t, jsonb_array_elements(t.definition->'fields') e
                        where t.org_id = 'eeeeeeee-0000-4000-8000-000000000000' and t.name = 'Brannalarmsentral' and e->>'key' = 'forskrift_norm'),
                      'grunnlag: ny organisasjon får «Forskrift/standard» uten forhåndsutfylling');
select pg_temp.assert((select bool_and(e->>'label' = 'Forskrift/standard' and not e ? 'default') from public.form_templates t, jsonb_array_elements(t.definition->'fields') e
                        where t.name = 'Brannalarmsentral' and e->>'key' = 'forskrift_norm'),
                      'grunnlag: alle maler har «Forskrift/standard» uten standardverdi');
select pg_temp.assert(not exists (select 1 from public.inspection_forms f join public.inspections k on k.id = f.inspection_id
                                   where k.status <> 'fullfort' and f.data->'values'->>'forskrift_norm' = 'NS 3960:2019'),
                      'grunnlag: forhåndsutfylt NS 3960:2019 er fjernet fra pågående kontroller');
select pg_temp.assert(not exists (select 1 from public.inspection_forms f join public.inspections k on k.id = f.inspection_id
                                   where f.kind = 'detectors' and k.status <> 'fullfort' and f.include_in_report and f.deleted_at is null),
                      'detektorliste: ikke med i PDF som standard');

-- ============================================================================
-- Migrasjon 26: kontaktperson på bygg
-- ============================================================================
reset role;
update public.buildings set contact_name = 'Forvalter Fredrik', contact_phone = '900 00 000' where id = 'aaaaaaaa-0000-4000-8000-00000000b001';
select pg_temp.assert((select contact_name = 'Forvalter Fredrik' from public.buildings where id = 'aaaaaaaa-0000-4000-8000-00000000b001'), 'bygg: kontaktperson lagres');

-- ============================================================================
-- Migrasjon 28: tilgang per bruker, forvalter, statussammenslåing
-- ============================================================================
reset role;
insert into public.customers (id, org_id, name) values
  ('aaaaaaaa-0000-4000-8000-0000000c0c28', 'aaaaaaaa-0000-4000-8000-000000000000', 'Kunde A2');
insert into public.buildings (id, org_id, customer_id, name) values
  ('aaaaaaaa-0000-4000-8000-0000000b0b28', 'aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-0000-4000-8000-0000000c0c28', 'Bygg A2a'),
  ('aaaaaaaa-0000-4000-8000-0000000b0b29', 'aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-0000-4000-8000-0000000c0c28', 'Bygg A2b');
insert into public.installations (id, org_id, building_id, discipline, name) values
  ('aaaaaaaa-0000-4000-8000-0000000a0a28', 'aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-0000-4000-8000-0000000b0b29', 'brannalarm', 'BA A2b');
insert into public.deviations (id, org_id, installation_id, title) values
  ('aaaaaaaa-0000-4000-8000-0000000d0d28', 'aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-0000-4000-8000-0000000a0a28', 'Avvik på A2b');
insert into auth.users (id, email, raw_app_meta_data) values
  ('aaaaaaaa-0000-4000-8000-0000000000e2', 'tek2@a.no', '{"org_id":"aaaaaaaa-0000-4000-8000-000000000000","role":"tekniker"}'),
  ('aaaaaaaa-0000-4000-8000-0000000000f1', 'forv@a.no', '{"org_id":"aaaaaaaa-0000-4000-8000-000000000000","role":"forvalter"}');
select pg_temp.assert((select role from public.profiles where email = 'forv@a.no') = 'forvalter', 'forvalter: ny rolle');
select pg_temp.assert(not exists (select 1 from public.profiles where role = 'kunde'), 'rollen kunde er omdøpt');
select pg_temp.assert(not exists (select 1 from public.deviations where status = 'lukket'), 'ingen avvik har status lukket');

set role authenticated;
select pg_temp.login('aaaaaaaa-0000-4000-8000-0000000000e2');
select pg_temp.assert((select count(*) from public.customers) = 0, 'tilgang: ny tekniker uten tilgang ser ingen kunder');
select pg_temp.assert((select count(*) from public.deviations) = 0, 'tilgang: ny tekniker ser ingen avvik');
do $$ begin
  update public.profiles set all_customers = true where id = auth.uid();
  raise exception 'TEST FEILET: tekniker ga seg selv tilgang';
exception when insufficient_privilege then raise notice 'ok: tekniker kan ikke gi seg selv tilgang';
end $$;

reset role;
insert into public.user_access (org_id, user_id, customer_id, building_id) values
  ('aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-0000-4000-8000-0000000000e2', 'aaaaaaaa-0000-4000-8000-0000000c0c28', 'aaaaaaaa-0000-4000-8000-0000000b0b28');
set role authenticated;
select pg_temp.login('aaaaaaaa-0000-4000-8000-0000000000e2');
select pg_temp.assert((select count(*) from public.customers) = 1, 'tilgang: enkeltbygg gir kunden');
select pg_temp.assert((select count(*) from public.buildings) = 1, 'tilgang: bare valgt bygg');
select pg_temp.assert((select count(*) from public.deviations) = 0, 'tilgang: ikke avvik på andre bygg');
do $$ begin
  insert into public.installations (org_id, building_id, discipline, name)
  values ('aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-0000-4000-8000-0000000b0b29', 'nodlys', 'Snik');
  raise exception 'TEST FEILET: tekniker skrev til bygg uten tilgang';
exception when insufficient_privilege then raise notice 'ok: tekniker kan ikke skrive til bygg uten tilgang';
end $$;

reset role;
insert into public.user_access (org_id, user_id, customer_id) values
  ('aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-0000-4000-8000-0000000000e2', 'aaaaaaaa-0000-4000-8000-0000000c0c28'),
  ('aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-0000-4000-8000-0000000000f1', 'aaaaaaaa-0000-4000-8000-0000000c0c28');
set role authenticated;
select pg_temp.login('aaaaaaaa-0000-4000-8000-0000000000e2');
select pg_temp.assert((select count(*) from public.buildings) = 2, 'tilgang: hele kunden gir alle bygg');
select pg_temp.assert((select count(*) from public.deviations) = 1, 'tilgang: avvik på kundens bygg');

select pg_temp.login('aaaaaaaa-0000-4000-8000-0000000000f1');
select pg_temp.assert((select count(*) from public.customers) = 1, 'forvalter: ser bare tildelt kunde');
select pg_temp.assert((select count(*) from public.deviations) = 1, 'forvalter: ser avvik på kunden');
update public.deviations set status = 'lukket', client_updated_at = now() where id = 'aaaaaaaa-0000-4000-8000-0000000d0d28';
select pg_temp.assert((select status from public.deviations where id = 'aaaaaaaa-0000-4000-8000-0000000d0d28') = 'utbedret', 'forvalter: kan lukke avvik (→ utbedret)');
insert into public.deviation_actions (org_id, deviation_id, comment)
values ('aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-0000-4000-8000-0000000d0d28', 'Kommentar fra forvalter');
select pg_temp.assert(true, 'forvalter: kan kommentere');
insert into public.work_orders (org_id, building_id, title)
values ('aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-0000-4000-8000-0000000b0b29', 'Ordre fra forvalter');
select pg_temp.assert(true, 'forvalter: kan lage ordre');
do $$ begin
  insert into public.inspections (org_id, installation_id) values ('aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-0000-4000-8000-0000000a0a28');
  raise exception 'TEST FEILET: forvalter opprettet kontroll';
exception when insufficient_privilege then raise notice 'ok: forvalter kan ikke opprette kontroller';
end $$;
-- 58: forvalter endrer bare det som hører til rollen
update public.deviations set title = 'ENDRET', severity = 1, deleted_at = now(), client_updated_at = clock_timestamp() where id = 'aaaaaaaa-0000-4000-8000-0000000d0d28';
select pg_temp.assert((select title <> 'ENDRET' and deleted_at is null and status = 'utbedret' from public.deviations where id = 'aaaaaaaa-0000-4000-8000-0000000d0d28'), '58: forvalter kan ikke endre tittel eller slette avvik');
update public.deviations set status = 'apen', work_order_id = (select id from public.work_orders where title = 'Ordre fra forvalter'), client_updated_at = clock_timestamp() where id = 'aaaaaaaa-0000-4000-8000-0000000d0d28';
select pg_temp.assert((select status = 'apen' and work_order_id is not null from public.deviations where id = 'aaaaaaaa-0000-4000-8000-0000000d0d28'), '58: forvalter kan gjenåpne og legge avviket i ordre');
update public.work_orders set description = 'Ring først', deleted_at = now(), client_updated_at = clock_timestamp() where title = 'Ordre fra forvalter';
select pg_temp.assert((select description = 'Ring først' and deleted_at is null from public.work_orders where title = 'Ordre fra forvalter'), '58: forvalter kan endre, men ikke slette ordre');
reset role;
insert into public.deviation_actions (id, org_id, deviation_id, comment, performed_by) values
  ('58000000-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-0000-4000-8000-0000000d0d28', 'Fra tekniker', 'aaaaaaaa-0000-4000-8000-0000000000ad'),
  ('58000000-0000-4000-8000-000000000002', 'aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-0000-4000-8000-0000000d0d28', 'Min', 'aaaaaaaa-0000-4000-8000-0000000000f1');
set role authenticated;
update public.deviation_actions set comment = 'Rettet', deleted_at = now(), client_updated_at = clock_timestamp() where id::text like '58000000%';
select pg_temp.assert((select string_agg(comment, ',' order by id) = 'Fra tekniker,Rettet' and bool_and(deleted_at is null) from public.deviation_actions where id::text like '58000000%'), '58: forvalter retter bare egne kommentarer');
reset role;


-- ============================================================================
-- Migrasjon 30: funn fra revisjonen (F1, F3)
-- ============================================================================
select pg_temp.login(null);
update public.profiles set user_type = 'ekstern' where id = 'aaaaaaaa-0000-4000-8000-0000000000e2';
set role authenticated;
select pg_temp.login('aaaaaaaa-0000-4000-8000-0000000000f1');
do $$ begin
  insert into public.work_orders (org_id, building_id, title)
  values ('aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-0000-4000-8000-00000000b001', 'Ordre på fremmed bygg');
  raise exception 'TEST FEILET: forvalter laget ordre på bygg utenfor tilgang';
exception when insufficient_privilege then raise notice 'ok: F1 forvalter kan ikke lage ordre på bygg utenfor tilgang';
end $$;
select pg_temp.assert((select count(*) from public.profiles where user_type = 'ekstern' and id <> auth.uid()) = 0, 'F3: forvalter ser ingen eksterne brukere');
select pg_temp.assert((select count(*) from public.profiles where role = 'forvalter' and id <> auth.uid()) = 0, 'F3: forvalter ser ikke andre forvaltere');
select pg_temp.assert((select count(*) from public.profiles where id = 'aaaaaaaa-0000-4000-8000-0000000000ad') = 1, 'F3: forvalter ser interne brukere');
select pg_temp.assert((select count(*) from public.profiles where id = auth.uid()) = 1, 'F3: forvalter ser seg selv');
select pg_temp.login(null);
reset role;
update public.profiles set user_type = 'intern' where id = 'aaaaaaaa-0000-4000-8000-0000000000e2';
set role authenticated;
select pg_temp.login('aaaaaaaa-0000-4000-8000-0000000000e2');
do $$ begin
  insert into public.work_orders (org_id, building_id, title, assignee_id)
  values ('aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-0000-4000-8000-00000000b001', 'Snik', auth.uid());
  raise exception 'TEST FEILET: tekniker laget ordre på bygg utenfor tilgang';
exception when insufficient_privilege then raise notice 'ok: F1 tekniker kan ikke lage ordre på bygg utenfor tilgang';
end $$;
insert into public.work_orders (org_id, building_id, title)
values ('aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-0000-4000-8000-0000000b0b28', 'Ordre innenfor tilgang');
select pg_temp.assert(true, 'F1: tekniker kan lage ordre innenfor tilgang');
select pg_temp.login(null);
reset role;

-- ---------------------------------------------------------------- migrasjon 31: Styringer og Utstyr med ferdige rader
select pg_temp.assert((select count(*) from public.form_templates where name = 'Styringer' and deleted_at is null)
  = (select count(*) from public.organizations), '31: alle org har malen Styringer');
select pg_temp.assert((select not (definition ? 'preset_rows') and not (definition ? 'preset_keys') from public.form_templates
  where name = 'Styringer' and org_id = 'aaaaaaaa-0000-4000-8000-000000000000'), '40: Styringer har ingen ferdige rader');
select pg_temp.assert((select definition->'status_labels'->>'avvik' from public.form_templates
  where name = 'Styringer' and org_id = 'aaaaaaaa-0000-4000-8000-000000000000') = 'Feil', '31: Styringer bruker OK/Feil/Ikke testet');
select pg_temp.assert((select definition->'preset_keys' from public.form_templates
  where name = 'Utstyr' and org_id = 'aaaaaaaa-0000-4000-8000-000000000000' and deleted_at is null) = '["type"]'::jsonb, '31: Utstyr har ferdige rader');
select public.seed_styringer_utstyr('aaaaaaaa-0000-4000-8000-000000000000');
select pg_temp.assert((select count(*) from public.form_templates where name = 'Styringer' and org_id = 'aaaaaaaa-0000-4000-8000-000000000000' and deleted_at is null) = 1, '31: seed er idempotent');

-- ---------------------------------------------------------------- migrasjon 32: armaturregister
select pg_temp.assert((select count(*) from public.luminaires where org_id = 'aaaaaaaa-0000-4000-8000-000000000000') >= 30, '32: registeret er fylt');
select pg_temp.assert((select count(*) from public.luminaires where produsent = 'Autronica' and artnr like '116-%') = 0, '32: Autronica-artnr uten 116-');
select public.seed_luminaires('aaaaaaaa-0000-4000-8000-000000000000');
select pg_temp.assert((select count(*) from public.luminaires where org_id = 'aaaaaaaa-0000-4000-8000-000000000000') = 30, '32: seed er idempotent');
set role authenticated;
select pg_temp.login('aaaaaaaa-0000-4000-8000-0000000000e2');
select pg_temp.assert((select count(*) from public.luminaires) >= 30, '32: tekniker leser registeret');
do $$ begin
  insert into public.luminaires (org_id, produsent, modell) values ('aaaaaaaa-0000-4000-8000-000000000000', 'Test', 'Snik');
  raise exception 'TEST FEILET: tekniker la til i armaturregisteret';
exception when insufficient_privilege then raise notice 'ok: 32 tekniker kan ikke endre registeret';
end $$;
select pg_temp.login('aaaaaaaa-0000-4000-8000-0000000000ad');
insert into public.luminaires (org_id, produsent, modell, lystype) values ('aaaaaaaa-0000-4000-8000-000000000000', 'Test', 'Admin-armatur', '{Ledelys}');
select pg_temp.assert(true, '32: admin legger til i registeret');
select pg_temp.login(null);
reset role;

-- ---------------------------------------------------------------- migrasjon 33: Brannalarmsentral i bolker
select pg_temp.assert((select definition->'fields'->0->>'key' from public.form_templates
  where name = 'Brannalarmsentral' and org_id = 'aaaaaaaa-0000-4000-8000-000000000000' and deleted_at is null) = 'h_sentral', '33: malen starter med bolken Sentral');
select pg_temp.assert((select count(*) from public.form_templates t, jsonb_array_elements(t.definition->'fields') e
  where t.name = 'Brannalarmsentral' and t.org_id = 'aaaaaaaa-0000-4000-8000-000000000000' and t.deleted_at is null) = 35, '33: 27 felt + 6 overskrifter + 2 nye (servicetelefon fjernet)');
select pg_temp.assert((select count(*) from public.form_templates t, jsonb_array_elements(t.definition->'fields') e
  where t.name = 'Brannalarmsentral' and e->>'key' = 'servicetelefon') = 0, '33: servicetelefon er fjernet');
select pg_temp.assert(public.ik_brannsentral_bolker(public.ik_brannsentral_bolker('{"fields": [{"key": "fabrikat"}, {"key": "egen", "label": "Eget felt"}]}'::jsonb))
  = public.ik_brannsentral_bolker('{"fields": [{"key": "fabrikat"}, {"key": "egen", "label": "Eget felt"}]}'::jsonb), '33: idempotent');
select pg_temp.assert(public.ik_brannsentral_bolker('{"fields": [{"key": "fabrikat"}, {"key": "egen", "label": "Eget felt"}]}'::jsonb)::text like '%"egen"%', '33: egne felt beholdes');

-- ---------------------------------------------------------------- migrasjon 34: send rapporter
select pg_temp.assert((select count(*) from information_schema.columns where table_schema = 'public'
  and (table_name, column_name) in (('inspections', 'case_number'), ('buildings', 'report_email'), ('buildings', 'report_cc'),
       ('organizations', 'service_manager_ids'), ('organizations', 'report_mail_intro'), ('organizations', 'luminaire_dismissed'))) = 6, '34: nye kolonner finnes');
select pg_temp.assert((select count(*) from public.checkpoint_bank where code like 'BA-ASP-%' and status = 'kandidat' and area = 'Aspirasjon')
  = 5 * (select count(*) from public.organizations), '35: fem aspirasjonspunkter per firma');
select pg_temp.assert((select count(*) from public.checkpoint_bank where code in ('BA-03', 'BA-07') and status = 'kandidat') = 0, '35: gamle aspirasjonspunkter utgått');
select pg_temp.assert((select count(*) from public.form_templates where name = 'Aspirasjonsdetektorer' and auto_add = false
  and definition->'compact_keys' = '["adresse", "plassering", "type"]'::jsonb) = (select count(*) from public.organizations), '35: mal Aspirasjonsdetektorer');
select pg_temp.assert((select measurement_unit from public.checkpoint_bank where code = 'BA-ASP-02' limit 1) = 's', '35: røyktest har tid i sekunder');
select pg_temp.assert((select count(*) from public.checkpoint_bank where text like '%er avlest%' or text like '%er gjennomgått%' and code in ('NL-04','BA-15','SD-04')) = 0, '36: ingen «avlest/gjennomgått»-tekster igjen');
select pg_temp.assert((select default_deviation_title from public.checkpoint_bank where code = 'UP-01' limit 1) like 'UPS har aktive alarmer%', '36: avvikstekst fylt ut');
select pg_temp.assert((select count(*) from public.checkpoint_bank where code in ('BA-06', 'BA-08') and status <> 'utgatt') = 0, '36: BA-06 og BA-08 utgått');
select pg_temp.assert((select count(*) from public.checkpoint_bank where code is not null and code <> 'BA-99' and deleted_at is null and status <> 'utgatt' and default_deviation_action is null) = 0, '48: alle punkter i banken har standard tiltak');
select pg_temp.assert((select default_deviation_action from public.checkpoint_bank where code = 'NL-27' limit 1) = 'Bytt batteri', '48: tiltak for batterifeil');
select pg_temp.assert((select text from public.checkpoint_bank where code = 'BA-12' limit 1) like '%innenfor produsentens verdier?', '36/37: ny tekst BA-12');
select pg_temp.assert((select count(*) from public.checkpoint_bank where status <> 'utgatt' and code <> 'BA-99' and text not like '%?%' and text not in ('Batterispenning', 'Strømtrekk', 'Nettspenning', 'Ladespenning', 'Elementmotstand', 'Isolasjonsmotstand elementer', 'Strøm per fase', 'Temperatur på kjelvannet', 'Lekkasjestrøm elektrokjele')) = 0, '37: alle aktive bankpunkter er spørsmål (unntatt målepunktene)');
select pg_temp.assert((select count(*) from public.checklist_items where deleted_at is null and text not like '%?%' and text not in ('Batterispenning', 'Strømtrekk', 'Nettspenning', 'Ladespenning', 'Elementmotstand', 'Isolasjonsmotstand elementer', 'Strøm per fase', 'Temperatur på kjelvannet', 'Lekkasjestrøm elektrokjele')) = 0, '37: alle malpunkter er spørsmål (unntatt målepunktene)');
select pg_temp.assert((select count(*) from public.checkpoint_bank where code in ('NL-26', 'NL-27')) = 2 * (select count(*) from public.organizations), '37: selvtestpunkter i banken');
select pg_temp.assert((select count(*) from public.checklist_items i join public.checklist_templates t on t.id = i.template_id where t.name = 'Periodisk kontroll – nødlys' and i.section = 'Selvtest') = 2, '37: selvtest i nødlysmal');

-- ============================================================================
-- Migrasjon 38: dokumenter på bygg og kunde
-- ============================================================================
set role authenticated;
select pg_temp.login('aaaaaaaa-0000-4000-8000-0000000000e2');
insert into public.attachments (id, org_id, building_id, kind, category, storage_path, mime_type, caption)
values ('aaaaaaaa-0000-4000-8000-0000000d0c01', 'aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-0000-4000-8000-0000000b0b28', 'dokument', 'Brannkonsept',
        'aaaaaaaa-0000-4000-8000-000000000000/buildings/aaaaaaaa-0000-4000-8000-0000000b0b28/d1.pdf', 'application/pdf', 'Brannkonsept');
insert into public.attachments (id, org_id, customer_id, kind, category, storage_path, mime_type, caption)
values ('aaaaaaaa-0000-4000-8000-0000000d0c02', 'aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-0000-4000-8000-0000000c0c28', 'dokument', 'FDV/datablad',
        'aaaaaaaa-0000-4000-8000-000000000000/customers/aaaaaaaa-0000-4000-8000-0000000c0c28/d2.pdf', 'application/pdf', 'FDV');
select pg_temp.assert((select count(*) from public.attachments where id in ('aaaaaaaa-0000-4000-8000-0000000d0c01', 'aaaaaaaa-0000-4000-8000-0000000d0c02')) = 2, '38: tekniker laster opp dokument på bygg og kunde');
do $$ begin
  update public.attachments set deleted_at = now() where id = 'aaaaaaaa-0000-4000-8000-0000000d0c01';
  raise exception 'TEST FEILET: tekniker slettet dokument';
exception when insufficient_privilege then raise notice 'ok: 38: tekniker kan ikke slette dokument';
end $$;
select pg_temp.login('aaaaaaaa-0000-4000-8000-0000000000f1');
select pg_temp.assert((select count(*) from public.attachments where id in ('aaaaaaaa-0000-4000-8000-0000000d0c01', 'aaaaaaaa-0000-4000-8000-0000000d0c02')) = 2, '38: forvalter ser dokumentene');
insert into public.attachments (org_id, customer_id, kind, category, storage_path, mime_type)
values ('aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-0000-4000-8000-0000000c0c28', 'dokument', 'Annet', 'aaaaaaaa-0000-4000-8000-000000000000/customers/x/d3.pdf', 'application/pdf');
select pg_temp.assert(true, '38: forvalter laster opp dokument');
select pg_temp.login('aaaaaaaa-0000-4000-8000-0000000000ad');
update public.attachments set deleted_at = now() where id = 'aaaaaaaa-0000-4000-8000-0000000d0c01';
select pg_temp.assert((select deleted_at is not null from public.attachments where id = 'aaaaaaaa-0000-4000-8000-0000000d0c01'), '38: admin sletter dokument');
reset role;

-- ============================================================================
-- Migrasjon 40: Styringer uten ferdige rader – ubrukte ferdige rader fjernes på åpne kontroller
-- ============================================================================
update public.inspections set status = 'utkast' where id = 'aaaaaaaa-0000-4000-8000-00000000f001';
insert into public.inspection_forms (id, org_id, inspection_id, title, kind, definition, data)
values ('aaaaaaaa-0000-4000-8000-0000000f0f40', 'aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-0000-4000-8000-00000000f001', 'Styringer', 'table',
        '{"columns":[{"key":"styring","label":"Styring","type":"text"}],"preset_keys":["styring"]}',
        '{"rows":[{"id":"a","values":{"styring":"Porter"},"status":null},
                  {"id":"b","values":{"styring":"Heis (nedkjøring)","adresse":"3.012"},"status":null},
                  {"id":"c","values":{"styring":"Alarmoverføring"},"status":"ok"},
                  {"id":"d","values":{"styring":"Egen styring"},"status":null}]}');
\ir ../migrations/20261230000040_styringer_uten_ferdige_rader.sql
select pg_temp.assert((select string_agg(r->>'id', ',' order by o) from public.inspection_forms f,
  jsonb_array_elements(f.data->'rows') with ordinality x(r, o) where f.id = 'aaaaaaaa-0000-4000-8000-0000000f0f40') = 'b,c,d', '40: bare ubrukte ferdige rader fjernes');
select pg_temp.assert((select not (definition ? 'preset_keys') from public.inspection_forms where id = 'aaaaaaaa-0000-4000-8000-0000000f0f40'), '40: vedlegget mister preset_keys');

-- ============================================================================
-- Migrasjon 41: brannalarmmalen bygges fra sjekkpunktbanken
-- ============================================================================
select public.seed_brannalarm_bank_41(id) from public.organizations;
select public.rebuild_brannalarm_template_41(id) from public.organizations;
select pg_temp.assert((select count(*) from public.checkpoint_bank where code between 'BA-17' and 'BA-33' and code ~ '^BA-\d+$' and deleted_at is null)
  = 17 * (select count(*) from public.organizations), '41: nye bankpunkter BA-17–BA-33');
select pg_temp.assert((select status from public.checkpoint_bank where code = 'BA-12' limit 1) = 'utgatt', '41: BA-12 utgått (erstattet av BA-32)');
select pg_temp.assert((select bool_and(i.bank_item_id is not null) and count(*) >= 40 from public.checklist_items i join public.checklist_templates t on t.id = i.template_id
  where t.name = 'Periodisk kontroll – brannalarmanlegg' and t.org_id = '00000000-0000-4000-8000-000000000001' and i.deleted_at is null), '41: malen består av bankpunkter');
select pg_temp.assert((select count(*) from public.checklist_items i join public.checklist_templates t on t.id = i.template_id join public.checkpoint_bank b on b.id = i.bank_item_id
  where t.name = 'Periodisk kontroll – brannalarmanlegg' and i.deleted_at is null and (b.code like 'BA-ASP%' or b.code like 'TV-%' or b.code = 'BA-09')) = 0, '41: aspirasjon, talevarsling og linjedetektor ikke i malen');
select pg_temp.assert((select count(*) from public.checklist_items i join public.checklist_templates t on t.id = i.template_id
  where t.name = 'Periodisk kontroll – brannalarmanlegg' and i.deleted_at is null and i.text in ('Nettspenning', 'Batterispenning', 'Ladespenning', 'Strømtrekk')) = 4
  * (select count(*) from public.checklist_templates where name = 'Periodisk kontroll – brannalarmanlegg' and deleted_at is null), '41: målepunktene med samme tekst');
select public.rebuild_brannalarm_template_41(id) from public.organizations;
select pg_temp.assert((select count(*) from public.checklist_items i join public.checklist_templates t on t.id = i.template_id
  where t.name = 'Periodisk kontroll – brannalarmanlegg' and t.org_id = '00000000-0000-4000-8000-000000000001' and i.deleted_at is null and i.text = 'Nettspenning') = 1, '41: ombygging er idempotent');
select public.seed_nodlys_bank_41(id) from public.organizations;
select public.rebuild_nodlys_templates_41(id) from public.organizations;
select pg_temp.assert((select count(*) from public.checklist_templates where org_id = '00000000-0000-4000-8000-000000000001' and deleted_at is null
  and name in ('Periodisk kontroll – nødlys (sentralisert)', 'Periodisk kontroll – nødlys (desentralisert)')) = 2, '41: to nødlysmaler');
select pg_temp.assert((select count(*) from public.checklist_items i join public.checklist_templates t on t.id = i.template_id join public.checkpoint_bank b on b.id = i.bank_item_id
  where t.name = 'Periodisk kontroll – nødlys (sentralisert)' and i.deleted_at is null and b.code in ('NL-29', 'NL-30', 'NL-15', 'NL-23')) = 4
  and (select count(*) from public.checklist_items i join public.checklist_templates t on t.id = i.template_id join public.checkpoint_bank b on b.id = i.bank_item_id
  where t.name = 'Periodisk kontroll – nødlys (sentralisert)' and i.deleted_at is null and b.code in ('NL-26', 'NL-27')) = 0, '41: sentralisert har sentralpunkter, ikke selvtest');
select pg_temp.assert((select count(*) from public.checklist_items i join public.checklist_templates t on t.id = i.template_id join public.checkpoint_bank b on b.id = i.bank_item_id
  where t.name = 'Periodisk kontroll – nødlys (desentralisert)' and i.deleted_at is null and b.code in ('NL-26', 'NL-27')) = 2
  and (select count(*) from public.checklist_items i join public.checklist_templates t on t.id = i.template_id join public.checkpoint_bank b on b.id = i.bank_item_id
  where t.name = 'Periodisk kontroll – nødlys (desentralisert)' and i.deleted_at is null and b.code in ('NL-29', 'NL-30', 'NL-15', 'NL-23')) = 0, '41: desentralisert har selvtest, ikke sentralpunkter');
select pg_temp.assert((select count(*) from public.checklist_items i join public.checklist_templates t on t.id = i.template_id
  where t.name like 'Periodisk kontroll – nødlys (%' and i.deleted_at is null and i.bank_item_id is null) = 0, '41: nødlysmalene består av bankpunkter');
select public.rebuild_nodlys_templates_41(id) from public.organizations;
select pg_temp.assert((select count(*) from public.checklist_templates where name like 'Periodisk kontroll – nødlys%' and deleted_at is null and org_id = '00000000-0000-4000-8000-000000000001') = 2, '41: nødlys idempotent');
select public.seed_elektro_bank_41(id) from public.organizations;
select public.rebuild_elektro_template_41(id) from public.organizations;
select pg_temp.assert((select count(*) from public.checklist_items i join public.checklist_templates t on t.id = i.template_id
  where t.name = 'Periodisk kontroll – elektrisk anlegg' and t.org_id = '00000000-0000-4000-8000-000000000001' and i.deleted_at is null and i.bank_item_id is not null) = 41
  and (select count(*) from public.checklist_items i join public.checklist_templates t on t.id = i.template_id
  where t.name = 'Periodisk kontroll – elektrisk anlegg' and i.deleted_at is null and i.bank_item_id is null) = 0, '41: elektromalen har 41 bankpunkter');
select public.seed_innbrudd_bank_41(id) from public.organizations;
select public.rebuild_innbrudd_template_41(id) from public.organizations;
select pg_temp.assert((select count(*) from public.checklist_items i join public.checklist_templates t on t.id = i.template_id
  where t.name = 'Periodisk kontroll – innbruddsalarm' and t.org_id = '00000000-0000-4000-8000-000000000001' and i.deleted_at is null and i.bank_item_id is not null) = 26
  and (select count(*) from public.checklist_items i join public.checklist_templates t on t.id = i.template_id
  where t.name = 'Periodisk kontroll – innbruddsalarm' and i.deleted_at is null and i.bank_item_id is null) = 0, '41: innbruddsmalen har 26 bankpunkter');
select public.seed_adgang_bank_41(id) from public.organizations;
select public.rebuild_adgang_template_41(id) from public.organizations;
select pg_temp.assert((select count(*) from public.checklist_items i join public.checklist_templates t on t.id = i.template_id
  where t.name = 'Periodisk kontroll – adgangskontroll' and t.org_id = '00000000-0000-4000-8000-000000000001' and i.deleted_at is null and i.bank_item_id is not null) = 26
  and (select count(*) from public.checklist_items i join public.checklist_templates t on t.id = i.template_id
  where t.name = 'Periodisk kontroll – adgangskontroll' and i.deleted_at is null and i.bank_item_id is null) = 0, '41: adgangsmalen har 26 bankpunkter');
select public.seed_termografi_bank_41(id) from public.organizations;
select public.rebuild_termografi_template_41(id) from public.organizations;
select pg_temp.assert((select count(*) from public.checklist_items i join public.checklist_templates t on t.id = i.template_id
  where t.name = 'Termografering – elektrisk anlegg' and t.org_id = '00000000-0000-4000-8000-000000000001' and i.deleted_at is null and i.bank_item_id is not null) = 22
  and (select count(*) from public.checklist_items i join public.checklist_templates t on t.id = i.template_id
  where t.name = 'Termografering – elektrisk anlegg' and i.deleted_at is null and i.bank_item_id is null) = 0, '41: termografimalen har 22 bankpunkter');

-- ---------------------------------------------------------------- migrasjon 44: prosjektnummer og leietakere
update public.buildings set project_number = 'P-1001' where id = 'aaaaaaaa-0000-4000-8000-00000000b001';
insert into public.inspections (id, org_id, installation_id, status, planned_year, planned_month)
  values ('aaaaaaaa-0000-4000-8000-0000000044a1', 'aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-0000-4000-8000-00000000a001', 'planlagt', 2027, 1);
select pg_temp.assert((select project_number from public.inspections where id = 'aaaaaaaa-0000-4000-8000-0000000044a1') = 'P-1001', '44: kontroll får byggets prosjektnummer');
update public.buildings set project_number = 'P-2002' where id = 'aaaaaaaa-0000-4000-8000-00000000b001';
select pg_temp.assert((select project_number from public.inspections where id = 'aaaaaaaa-0000-4000-8000-0000000044a1') = 'P-1001', '44: eldre kontroll beholder gammelt nummer');
insert into public.inspections (id, org_id, installation_id, status, planned_year, planned_month, project_number)
  values ('aaaaaaaa-0000-4000-8000-0000000044a2', 'aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-0000-4000-8000-00000000a001', 'planlagt', 2027, 2, 'EGET');
select pg_temp.assert((select project_number from public.inspections where id = 'aaaaaaaa-0000-4000-8000-0000000044a2') = 'EGET', '44: satt nummer overskrives ikke');
set role authenticated;
select pg_temp.login('aaaaaaaa-0000-4000-8000-0000000000e2');
do $$ begin
  insert into public.tenants (org_id, building_id, name)
    values ('aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-0000-4000-8000-00000000b001', 'Utenfor tilgang');
  raise exception 'TEST FEILET: begrenset tekniker la til leietaker utenfor tilgangen';
exception when insufficient_privilege then raise notice 'ok: 44 begrenset tilgang gjelder leietakere';
end $$;
select pg_temp.login('aaaaaaaa-0000-4000-8000-0000000000ee');
insert into public.tenants (id, org_id, building_id, name)
  values ('aaaaaaaa-0000-4000-8000-0000000044f1', 'aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-0000-4000-8000-00000000b001', 'Butikk AS');
update public.tenants set name = 'Ny Butikk AS', previous_names = '[{"name":"Butikk AS","until":"2027-01-01"}]' where id = 'aaaaaaaa-0000-4000-8000-0000000044f1';
select pg_temp.assert((select previous_names->0->>'name' from public.tenants where id = 'aaaaaaaa-0000-4000-8000-0000000044f1') = 'Butikk AS', '44: tekniker legger til og endrer leietaker');
do $$ begin
  update public.tenants set deleted_at = now() where id = 'aaaaaaaa-0000-4000-8000-0000000044f1';
  raise exception 'TEST FEILET: tekniker slettet leietaker';
exception when insufficient_privilege then raise notice 'ok: 44 tekniker kan ikke slette leietaker';
end $$;
select pg_temp.login('bbbbbbbb-0000-4000-8000-0000000000ee');
select pg_temp.assert((select count(*) from public.tenants where id = 'aaaaaaaa-0000-4000-8000-0000000044f1') = 0, '44: annen org ser ikke leietakeren');

-- 46: markerte bilder fra appen (ny storage_path, originalen i original_path, figurer i annotations)
select pg_temp.login('aaaaaaaa-0000-4000-8000-0000000000ee');
select set_config('request.headers', '{"x-ik-client":"pwa"}', false);
insert into public.attachments (id, org_id, deviation_id, kind, storage_path)
values ('aaaaaaaa-0000-4000-8000-0000000046a1', 'aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-0000-4000-8000-00000000d001', 'foto', 'org/deviations/d001/b46.jpg');
update public.attachments set storage_path = 'org/deviations/d001/b46-m1.jpg', original_path = 'org/deviations/d001/b46.jpg',
  annotations = '{"v":1,"w":100,"h":80,"shapes":[{"t":"arrow","c":"#E53935","w":2,"p":[[1,1],[50,40]]}]}'::jsonb, client_updated_at = now() + interval '1 minute'
  where id = 'aaaaaaaa-0000-4000-8000-0000000046a1';
select pg_temp.assert((select original_path from public.attachments where id = 'aaaaaaaa-0000-4000-8000-0000000046a1') = 'org/deviations/d001/b46.jpg'
  and (select annotations->'shapes'->0->>'t' from public.attachments where id = 'aaaaaaaa-0000-4000-8000-0000000046a1') = 'arrow',
  '46: appen kan lagre markert bilde med original og figurer');
select set_config('request.headers', '', false);
select pg_temp.login(null);
reset role;

-- 50: plassering og dekning i den periodiske brannalarmlisten
select public.seed_detektor_plassering_50('00000000-0000-4000-8000-000000000001');
select public.seed_detektor_plassering_50('00000000-0000-4000-8000-000000000001');
select pg_temp.assert((select array_agg(b.code order by i.sort_order) from public.checklist_items i join public.checklist_templates t on t.id = i.template_id
    join public.checkpoint_bank b on b.id = i.bank_item_id
   where t.name = 'Periodisk kontroll – brannalarmanlegg' and t.org_id = '00000000-0000-4000-8000-000000000001' and t.deleted_at is null and i.deleted_at is null
     and i.section = 'Detektorer og meldere') = array['BA-17','BA-18','BA-34','BA-35','BA-19','BA-20'], '50: nye punkter står etter BA-18, uten dubletter');
select pg_temp.assert((select count(*) from public.checklist_items i join public.checkpoint_bank b on b.id = i.bank_item_id
   where b.code = 'BA-18' and i.deleted_at is null and i.text like '%feil plassering%' and i.org_id = '00000000-0000-4000-8000-000000000001') = 0
  and (select default_deviation_action from public.checkpoint_bank where code = 'BA-35' and org_id = '00000000-0000-4000-8000-000000000001') = 'Supplere med detektor', '50: BA-18 spør ikke lenger om plassering');

-- 49: batterikjemi på armaturene og i nødlyslister som ikke er fullført
select pg_temp.assert((select count(*) from public.luminaires where org_id = 'aaaaaaaa-0000-4000-8000-000000000000' and deleted_at is null
  and batteri ? 'tekst' and coalesce(batteri->>'type', '') = '') = 0
  and (select batteri->>'artnr' from public.luminaires where org_id = 'aaaaaaaa-0000-4000-8000-000000000000' and artnr = '138087.10') = '290BAT.3', '49: armaturregisteret er rettet');
insert into public.inspections (id, org_id, installation_id, template_id, title, status, started_at)
select 'aaaaaaaa-0000-4000-8000-0000000049a1', org_id, installation_id, template_id, 'Nødlys', 'utkast', now()
  from public.inspections where id = 'aaaaaaaa-0000-4000-8000-00000000f1a1';
insert into public.inspection_forms (id, org_id, inspection_id, title, kind, data, client_updated_at) values
  ('aaaaaaaa-0000-4000-8000-0000000049f1', 'aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-0000-4000-8000-0000000049a1', 'Nødlysliste', 'table',
   '{"rows":[{"id":"a","status":"ok","values":{"nr":"1","armatur":"Eltek UniLED Kombi 10Y (138057.10)","batteri":"1 t og 3 t: 3,2 V / 2 Ah, 8 t: 2 × 3,2 V / 2 Ah"}},{"id":"b","status":null,"values":{"nr":"2","armatur":"Eltek UniLED Kombi 10Y (138057.10)","batteri":"Byttet 2026"}},{"id":"c","status":null,"values":{"nr":"3"}}]}', '2026-12-01');
select public.fix_luminaire_batteries('aaaaaaaa-0000-4000-8000-000000000000');
select public.fix_luminaire_batteries('aaaaaaaa-0000-4000-8000-000000000000');
select pg_temp.assert((select data->'rows'->0->'values'->>'batteri' = 'LiFePO4 3,2 V / 2 Ah (8 t nøddrift: 2 stk)' and data->'rows'->0->>'status' = 'ok'
   and data->'rows'->1->'values'->>'batteri' = 'Byttet 2026' and data->'rows'->2 = '{"id":"c","status":null,"values":{"nr":"3"}}'::jsonb and jsonb_array_length(data->'rows') = 3
  from public.inspection_forms where id = 'aaaaaaaa-0000-4000-8000-0000000049f1'), '49: bare gammel batteritekst byttes, kryss og egne tekster beholdes');
select pg_temp.assert((select client_updated_at = '2026-12-01'::timestamptz from public.inspection_forms where id = 'aaaaaaaa-0000-4000-8000-0000000049f1'), '49: usynkede kryss på telefonen vinner fortsatt');

-- 51: koblede armaturnavn byttes til navnet i registeret, bare i kontroller som ikke er fullført
insert into public.inspections (id, org_id, installation_id, template_id, title, status, started_at)
select x.id::uuid, i.org_id, i.installation_id, i.template_id, 'Nødlys', 'utkast', now()
  from public.inspections i, (values ('aaaaaaaa-0000-4000-8000-0000000051a1'), ('aaaaaaaa-0000-4000-8000-0000000051a2')) x(id) where i.id = 'aaaaaaaa-0000-4000-8000-00000000f1a1';
insert into public.inspection_forms (id, org_id, inspection_id, title, kind, data, client_updated_at)
select x.f::uuid, 'aaaaaaaa-0000-4000-8000-000000000000', x.i::uuid, 'Nødlysliste', 'table',
  '{"rows":[{"id":"a","status":"ok","values":{"nr":"1","armatur":"eltek UniLED 10y","batteri":"Byttet 2026"}},{"id":"b","status":null,"values":{"nr":"2","armatur":"Eltek UniLED 10y Pro"}},{"id":"c","values":{"nr":"3"}}]}'::jsonb, '2026-12-01'
  from (values ('aaaaaaaa-0000-4000-8000-0000000051f1', 'aaaaaaaa-0000-4000-8000-0000000051a1'), ('aaaaaaaa-0000-4000-8000-0000000051f2', 'aaaaaaaa-0000-4000-8000-0000000051a2')) x(f, i);
update public.inspections set status = 'fullfort', completed_at = now(), client_updated_at = now() where id = 'aaaaaaaa-0000-4000-8000-0000000051a2';
update public.luminaires set data = data || '{"aliaser":["Eltek UniLED 10y"]}', client_updated_at = now()
 where org_id = 'aaaaaaaa-0000-4000-8000-000000000000' and artnr = '138057.10';
select pg_temp.assert((select data->'rows'->0->'values'->>'armatur' = 'Eltek UniLED Kombi 10Y (138057.10)' and data->'rows'->0->'values'->>'batteri' = 'Byttet 2026'
    and data->'rows'->0->>'status' = 'ok' and (data->'rows'->0->'values'->>'armatur_id') = (select id::text from public.luminaires where org_id = 'aaaaaaaa-0000-4000-8000-000000000000' and artnr = '138057.10')
    and data->'rows'->1->'values'->>'armatur' = 'Eltek UniLED 10y Pro' and data->'rows'->2->'values' = '{"nr":"3"}'::jsonb and client_updated_at = '2026-12-01'::timestamptz
  from public.inspection_forms where id = 'aaaaaaaa-0000-4000-8000-0000000051f1'), '51: koblet navn byttes, nesten like navn og resten av raden står');
select pg_temp.assert((select data->'rows'->0->'values'->>'armatur' = 'eltek UniLED 10y' from public.inspection_forms where id = 'aaaaaaaa-0000-4000-8000-0000000051f2'), '51: fullført kontroll røres ikke');
-- Telefonen sender gammel tekst senere: navnet byttes, svaret beholdes
update public.inspection_forms set data = '{"rows":[{"id":"a","status":"avvik","values":{"armatur":"Eltek UniLED 10y"}}]}', client_updated_at = now() where id = 'aaaaaaaa-0000-4000-8000-0000000051f1';
select pg_temp.assert((select data->'rows'->0->'values'->>'armatur' = 'Eltek UniLED Kombi 10Y (138057.10)' and data->'rows'->0->>'status' = 'avvik' from public.inspection_forms where id = 'aaaaaaaa-0000-4000-8000-0000000051f1'), '51: gammel tekst fra telefonen byttes ved synk');
-- Samme navn på to armaturer: tvetydig, byttes ikke
update public.luminaires set data = data || '{"aliaser":["Eltek UniLED 10y"]}', client_updated_at = now() where org_id = 'aaaaaaaa-0000-4000-8000-000000000000' and artnr = '290057';
update public.inspection_forms set data = '{"rows":[{"id":"a","values":{"armatur":"Eltek UniLED 10y"}}]}', client_updated_at = now() where id = 'aaaaaaaa-0000-4000-8000-0000000051f1';
select pg_temp.assert((select data->'rows'->0->'values'->>'armatur' = 'Eltek UniLED 10y' from public.inspection_forms where id = 'aaaaaaaa-0000-4000-8000-0000000051f1'), '51: navn koblet til to armaturer byttes ikke');

-- 52: Brannøvelse har nye punkter i malen, også for nye organisasjoner. Endrede maler og besvarte vedlegg røres ikke.
select pg_temp.assert(not exists (select 1 from public.form_templates where name = 'Brannøvelse' and definition->'items' <> public.ik_brannovelse_items())
  and exists (select 1 from public.form_templates where name = 'Brannøvelse'), '52: malen har de nye punktene');
update public.form_templates set definition = '{"items":[{"key":"egen","text":"Eget"}]}' where org_id = 'aaaaaaaa-0000-4000-8000-000000000000' and name = 'Brannøvelse';
insert into public.inspection_forms (id, org_id, inspection_id, title, kind, definition, data, client_updated_at)
select x.f::uuid, 'aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-0000-4000-8000-0000000051a1', 'Brannøvelse', 'checklist',
  jsonb_build_object('items', public.ik_brannovelse_gamle_items()), x.d::jsonb, '2026-12-01'
  from (values ('aaaaaaaa-0000-4000-8000-0000000052f1', '{"answers":{}}'), ('aaaaaaaa-0000-4000-8000-0000000052f2', '{"answers":{"instruks":{"answer":"ja","comment":""}}}'),
               ('aaaaaaaa-0000-4000-8000-0000000052f3', '{"answers":{"instruks":{"answer":null,"comment":"Mangler"}}}')) x(f, d);
\ir ../migrations/20270110000052_brannovelse.sql
select pg_temp.assert((select definition->'items' = public.ik_brannovelse_items() and client_updated_at = '2026-12-01'::timestamptz from public.inspection_forms where id = 'aaaaaaaa-0000-4000-8000-0000000052f1')
  and (select count(*) = 2 from public.inspection_forms where id in ('aaaaaaaa-0000-4000-8000-0000000052f2', 'aaaaaaaa-0000-4000-8000-0000000052f3') and definition->'items' = public.ik_brannovelse_gamle_items())
  and (select definition->'items'->0->>'key' = 'egen' from public.form_templates where org_id = 'aaaaaaaa-0000-4000-8000-000000000000' and name = 'Brannøvelse'),
  '52: bare ubesvarte vedlegg og uendrede maler får de nye punktene');

-- 53: elektrokjele – mal med alle punktene, vedlegg som følger malen, og ingen dobling ved ny kjøring
\ir ../migrations/20270111000053_elektrokjele.sql
select pg_temp.assert((select count(*) = 34 and count(*) filter (where i.default_deviation_action is null) = 0 and count(*) filter (where i.measurement_type = 'number') = 6
    from public.checklist_items i join public.checklist_templates t on t.id = i.template_id
   where t.org_id = 'aaaaaaaa-0000-4000-8000-000000000000' and t.name = 'Periodisk kontroll – elektrokjele' and i.deleted_at is null), '53: malen har 34 punkter med tiltak');
select pg_temp.assert((select count(*) = 1 and bool_and(f.definition->'with_templates'->>0 = t.id::text) from public.form_templates f, public.checklist_templates t
   where f.org_id = 'aaaaaaaa-0000-4000-8000-000000000000' and f.name = 'Elektrokjele' and t.org_id = f.org_id and t.name = 'Periodisk kontroll – elektrokjele'), '53: vedlegget følger malen');

-- 54: tiltaket på temperaturvisning er rettet i banken og malen, også for nye organisasjoner; egen tekst beholdes
select pg_temp.assert((select count(*) from public.checkpoint_bank where code = 'EL-24' and default_deviation_action <> 'Kontroller føler og termometer, og bytt ved feil') = 0
  and (select count(*) from public.checklist_items where default_deviation_action = 'Utbedre overtemperaturvern/sikkerhetsfunksjon' and deleted_at is null) = 0
  and (select count(*) from public.checklist_items where default_deviation_action = 'Kontroller føler og termometer, og bytt ved feil') = (select count(*) from public.organizations), '54: riktig tiltak i bank og mal');
update public.checkpoint_bank set default_deviation_action = 'Egen tekst' where code = 'EL-24';
\ir ../migrations/20270112000054_tiltak_temperaturvisning.sql
select pg_temp.assert((select count(*) from public.checkpoint_bank where code = 'EL-24' and default_deviation_action <> 'Egen tekst') = 0, '54: egen tekst beholdes');

-- 55: overskriften i vedlegget «Elektrokjele»; felt, verdier og client_updated_at står, fullført kontroll røres ikke
select pg_temp.assert((select count(*) from public.form_templates where name = 'Elektrokjele' and definition->'fields'->0->>'label' = 'Elektrokjele' and jsonb_array_length(definition->'fields') = 39 and definition ? 'with_templates')
  = (select count(*) from public.organizations), '55: ny overskrift i malen for alle organisasjoner');
insert into public.inspection_forms (id, org_id, inspection_id, title, kind, definition, data, client_updated_at)
select x.f::uuid, 'aaaaaaaa-0000-4000-8000-000000000000', x.i::uuid, 'Elektrokjele', 'fields',
  '{"fields":[{"key":"h_kjel","label":"Kjel","type":"heading"},{"key":"fabrikat","label":"Fabrikat","type":"text"}]}', '{"values":{"fabrikat":"Test"}}', '2026-12-01'
  from (values ('aaaaaaaa-0000-4000-8000-0000000055f1', 'aaaaaaaa-0000-4000-8000-0000000051a1'), ('aaaaaaaa-0000-4000-8000-0000000055f2', 'aaaaaaaa-0000-4000-8000-0000000051a2')) x(f, i);
\ir ../migrations/20270113000055_elektrokjele_overskrift.sql
select pg_temp.assert((select definition->'fields' = '[{"key":"h_kjel","label":"Elektrokjele","type":"heading"},{"key":"fabrikat","label":"Fabrikat","type":"text"}]'::jsonb
    and data = '{"values":{"fabrikat":"Test"}}'::jsonb and client_updated_at = '2026-12-01'::timestamptz from public.inspection_forms where id = 'aaaaaaaa-0000-4000-8000-0000000055f1')
  and (select definition->'fields'->0->>'label' = 'Kjel' from public.inspection_forms where id = 'aaaaaaaa-0000-4000-8000-0000000055f2'), '55: åpne vedlegg får ny overskrift, fullførte røres ikke');


-- 56: flytt bygg / kontroll til annen kunde --------------------------------------------------------------
reset role; select pg_temp.login(null);
insert into public.customers (id, org_id, name, org_no) select x.id::uuid, x.o::uuid, x.n, x.nr from (values
  ('56000000-0000-4000-8000-0000000000c1', 'aaaaaaaa-0000-4000-8000-000000000000', 'Gammel Forvaltning', '111'),
  ('56000000-0000-4000-8000-0000000000c2', 'aaaaaaaa-0000-4000-8000-000000000000', 'Ny Forvaltning', '222'),
  ('56000000-0000-4000-8000-0000000000c9', 'bbbbbbbb-0000-4000-8000-000000000000', 'Annen org', '999')) x(id, o, n, nr);
insert into public.buildings (id, org_id, customer_id, name, address, contact_name, contact_email, report_email, report_cc, project_number) values
  ('56000000-0000-4000-8000-0000000000b1', 'aaaaaaaa-0000-4000-8000-000000000000', '56000000-0000-4000-8000-0000000000c1', 'Flyttebygget', 'Veien 1', 'Kari', 'kari@x.no', 'r@x.no', 'cc@x.no', 'P-1');
insert into public.installations (id, org_id, building_id, discipline, name) values
  ('56000000-0000-4000-8000-0000000000d1', 'aaaaaaaa-0000-4000-8000-000000000000', '56000000-0000-4000-8000-0000000000b1', 'brannalarm', 'BA');
insert into public.tenants (id, org_id, building_id, name) values ('56000000-0000-4000-8000-0000000000e1', 'aaaaaaaa-0000-4000-8000-000000000000', '56000000-0000-4000-8000-0000000000b1', 'Kiosk');
insert into public.inspections (id, org_id, installation_id, title, status, started_at, completed_at, client_updated_at) values
  ('56000000-0000-4000-8000-0000000000a1', 'aaaaaaaa-0000-4000-8000-000000000000', '56000000-0000-4000-8000-0000000000d1', 'Gammel', 'fullfort', '2025-01-01', '2025-01-02', '2025-01-02'),
  ('56000000-0000-4000-8000-0000000000a2', 'aaaaaaaa-0000-4000-8000-000000000000', '56000000-0000-4000-8000-0000000000d1', 'Etter byttet', 'fullfort', '2026-06-01', '2026-06-02', '2026-06-02'),
  ('56000000-0000-4000-8000-0000000000a3', 'aaaaaaaa-0000-4000-8000-000000000000', '56000000-0000-4000-8000-0000000000d1', 'Pågår', 'utkast', '2026-07-01', null, '2026-07-01');
insert into public.inspections (id, org_id, installation_id, title, status, previous_inspection_id) values
  ('56000000-0000-4000-8000-0000000000a4', 'aaaaaaaa-0000-4000-8000-000000000000', '56000000-0000-4000-8000-0000000000d1', 'Neste', 'planlagt', '56000000-0000-4000-8000-0000000000a2');
insert into public.work_orders (id, org_id, building_id, title, status) values
  ('56000000-0000-4000-8000-0000000000f1', 'aaaaaaaa-0000-4000-8000-000000000000', '56000000-0000-4000-8000-0000000000b1', 'Bare kontrollen', 'apen'),
  ('56000000-0000-4000-8000-0000000000f2', 'aaaaaaaa-0000-4000-8000-000000000000', '56000000-0000-4000-8000-0000000000b1', 'Blandet', 'apen');
insert into public.deviations (id, org_id, installation_id, inspection_id, title, kind, status, tenant_id, work_order_id, client_updated_at) values
  ('56000000-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000000', '56000000-0000-4000-8000-0000000000d1', '56000000-0000-4000-8000-0000000000a2', 'A', 'avvik', 'apen', '56000000-0000-4000-8000-0000000000e1', '56000000-0000-4000-8000-0000000000f1', '2026-06-01'),
  ('56000000-0000-4000-8000-000000000002', 'aaaaaaaa-0000-4000-8000-000000000000', '56000000-0000-4000-8000-0000000000d1', '56000000-0000-4000-8000-0000000000a2', 'B', 'avvik', 'apen', null, '56000000-0000-4000-8000-0000000000f2', '2026-06-01'),
  ('56000000-0000-4000-8000-000000000003', 'aaaaaaaa-0000-4000-8000-000000000000', '56000000-0000-4000-8000-0000000000d1', '56000000-0000-4000-8000-0000000000a3', 'C', 'avvik', 'apen', null, '56000000-0000-4000-8000-0000000000f2', '2026-06-01');
insert into auth.users (id, email, raw_app_meta_data) values
  ('56000000-0000-4000-8000-000000000011', 'gammel-forvalter@x.no', '{"org_id":"aaaaaaaa-0000-4000-8000-000000000000","role":"forvalter"}'),
  ('56000000-0000-4000-8000-000000000012', 'ny-forvalter@x.no', '{"org_id":"aaaaaaaa-0000-4000-8000-000000000000","role":"forvalter"}'),
  ('56000000-0000-4000-8000-000000000013', 'tekniker56@x.no', '{"org_id":"aaaaaaaa-0000-4000-8000-000000000000","role":"tekniker"}'),
  ('56000000-0000-4000-8000-000000000014', 'admin56@x.no', '{"org_id":"aaaaaaaa-0000-4000-8000-000000000000","role":"admin"}');
update public.profiles set all_customers = false where id in ('56000000-0000-4000-8000-000000000011', '56000000-0000-4000-8000-000000000012', '56000000-0000-4000-8000-000000000013');
insert into public.user_access (org_id, user_id, customer_id, building_id) values
  ('aaaaaaaa-0000-4000-8000-000000000000', '56000000-0000-4000-8000-000000000011', '56000000-0000-4000-8000-0000000000c1', null),
  ('aaaaaaaa-0000-4000-8000-000000000000', '56000000-0000-4000-8000-000000000012', '56000000-0000-4000-8000-0000000000c2', null),
  ('aaaaaaaa-0000-4000-8000-000000000000', '56000000-0000-4000-8000-000000000013', '56000000-0000-4000-8000-0000000000c1', '56000000-0000-4000-8000-0000000000b1');
insert into public.attachments (org_id, building_id, kind, storage_path) values
  ('aaaaaaaa-0000-4000-8000-000000000000', '56000000-0000-4000-8000-0000000000b1', 'forside', 'aaaaaaaa-0000-4000-8000-000000000000/buildings/x/cover.jpg');

create or replace function pg_temp.fails(q text) returns boolean language plpgsql as $$ begin execute q; return false; exception when others then return true; end $$;
set role authenticated;
select pg_temp.login('56000000-0000-4000-8000-000000000013');
select pg_temp.assert(pg_temp.fails($q$select public.ik_move_building('56000000-0000-4000-8000-0000000000b1', '56000000-0000-4000-8000-0000000000c2', '2026-01-01')$q$), '56: tekniker kan ikke flytte bygg');
select pg_temp.assert(pg_temp.fails($q$select public.ik_move_inspection('56000000-0000-4000-8000-0000000000a2', null, null, '56000000-0000-4000-8000-0000000000c2')$q$), '56: tekniker kan ikke flytte kontroll');
select pg_temp.login('56000000-0000-4000-8000-000000000014');
select pg_temp.assert(pg_temp.fails($q$select public.ik_move_building('56000000-0000-4000-8000-0000000000b1', '56000000-0000-4000-8000-0000000000c9', '2026-01-01')$q$), '56: ikke til kunde i annen organisasjon');
select pg_temp.assert(pg_temp.fails($q$select public.ik_move_building('56000000-0000-4000-8000-0000000000b1', '56000000-0000-4000-8000-0000000000c2', '2999-01-01')$q$), '56: ikke dato frem i tid');
select public.ik_move_building('56000000-0000-4000-8000-0000000000b1', '56000000-0000-4000-8000-0000000000c2', '2026-01-01', false, false, true, false);
select pg_temp.assert((select customer_id = '56000000-0000-4000-8000-0000000000c2' and contact_name is null and report_email is null and report_cc is null and project_number is null
    and project_history -> -1 ->> 'number' = 'P-1' and customer_history -> 0 ->> 'name' = 'Gammel Forvaltning' and customer_history -> 0 ->> 'to' = '2026-01-01'
  from public.buildings where id = '56000000-0000-4000-8000-0000000000b1'), '56: bygget er flyttet, med historikk');
select pg_temp.assert((select report_customer ->> 'name' = 'Gammel Forvaltning' and report_customer ->> 'building_contact_name' = 'Kari' and client_updated_at = '2025-01-02'::timestamptz from public.inspections where id = '56000000-0000-4000-8000-0000000000a1')
  and (select count(*) from public.inspections where installation_id = '56000000-0000-4000-8000-0000000000d1' and report_customer is not null) = 1, '56: bare rapporter fra før byttet beholder gammel kunde');
-- Gammel versjon fra en telefon flytter ikke noe tilbake
update public.buildings set customer_id = '56000000-0000-4000-8000-0000000000c1', name = 'Nytt navn', client_updated_at = clock_timestamp() where id = '56000000-0000-4000-8000-0000000000b1';
select pg_temp.assert((select customer_id = '56000000-0000-4000-8000-0000000000c2' and name = 'Nytt navn' from public.buildings where id = '56000000-0000-4000-8000-0000000000b1'), '56: gammel kunde fra telefon overstyrer ikke');
select pg_temp.login('56000000-0000-4000-8000-000000000011');
select pg_temp.assert((select count(*) from public.inspections where installation_id = '56000000-0000-4000-8000-0000000000d1') = 0, '56: gammel forvalter mister tilgangen');
select pg_temp.login('56000000-0000-4000-8000-000000000012');
select pg_temp.assert((select count(*) from public.inspections where installation_id = '56000000-0000-4000-8000-0000000000d1') = 4 and (select count(*) from public.deviations where installation_id = '56000000-0000-4000-8000-0000000000d1') = 3, '56: ny forvalter ser gamle kontroller og avvik');
select pg_temp.login('56000000-0000-4000-8000-000000000013');
select pg_temp.assert((select count(*) from public.buildings where id = '56000000-0000-4000-8000-0000000000b1') = 1, '56: tekniker beholder tilgangen');

-- Én kontroll til en annen kunde, med kopi av bygg og anlegg
select pg_temp.login('56000000-0000-4000-8000-000000000014');
select public.ik_move_inspection('56000000-0000-4000-8000-0000000000a2', null, null, '56000000-0000-4000-8000-0000000000c1');
select pg_temp.assert((select b.customer_id = '56000000-0000-4000-8000-0000000000c1' and b.name = 'Nytt navn' and b.address = 'Veien 1' and i.discipline = 'brannalarm' and b.id <> '56000000-0000-4000-8000-0000000000b1'
  from public.inspections k join public.installations i on i.id = k.installation_id join public.buildings b on b.id = i.building_id where k.id = '56000000-0000-4000-8000-0000000000a2'), '56: kontrollen ligger på kopi av bygget');
select pg_temp.assert((select count(distinct installation_id) from public.inspections where id in ('56000000-0000-4000-8000-0000000000a2', '56000000-0000-4000-8000-0000000000a4')) = 1
  and (select installation_id from public.inspections where id = '56000000-0000-4000-8000-0000000000a3') = '56000000-0000-4000-8000-0000000000d1', '56: neste planlagte blir med, andre kontroller blir igjen');
select pg_temp.assert((select count(*) from public.deviations d join public.inspections k on k.id = d.inspection_id where d.id in ('56000000-0000-4000-8000-000000000001', '56000000-0000-4000-8000-000000000002') and d.installation_id = k.installation_id and d.client_updated_at = '2026-06-01'::timestamptz) = 2, '56: avvikene følger kontrollen');
select pg_temp.assert((select n.name = 'Kiosk' and n.building_id = o.building_id and n.building_id <> '56000000-0000-4000-8000-0000000000b1' from public.deviations d join public.tenants n on n.id = d.tenant_id join public.work_orders o on o.id = d.work_order_id
    where d.id = '56000000-0000-4000-8000-000000000001')
  and (select work_order_id is null from public.deviations where id = '56000000-0000-4000-8000-000000000002')
  and (select work_order_id is not null from public.deviations where id = '56000000-0000-4000-8000-000000000003'), '56: leietaker og hel ordre blir med, blandet ordre blir igjen');
select pg_temp.assert((select count(*) from public.attachments a join public.installations i on i.building_id = a.building_id join public.inspections k on k.installation_id = i.id
  where k.id = '56000000-0000-4000-8000-0000000000a2' and a.kind = 'forside') = 1, '56: forsidebildet er med på kopien');
-- Gammel versjon av kontroll og avvik fra telefon
update public.inspections set installation_id = '56000000-0000-4000-8000-0000000000d1', summary = 'fra telefon', client_updated_at = clock_timestamp() where id = '56000000-0000-4000-8000-0000000000a2';
update public.deviations set installation_id = '56000000-0000-4000-8000-0000000000d1', location = 'Gang', client_updated_at = clock_timestamp() where id = '56000000-0000-4000-8000-000000000001';
select pg_temp.assert((select k.installation_id <> '56000000-0000-4000-8000-0000000000d1' and k.summary = 'fra telefon' and d.installation_id = k.installation_id and d.location = 'Gang'
  from public.inspections k join public.deviations d on d.inspection_id = k.id where d.id = '56000000-0000-4000-8000-000000000001'), '56: gammel plassering fra telefon overstyrer ikke');
-- Tilbake til det opprinnelige anlegget
select public.ik_move_inspection('56000000-0000-4000-8000-0000000000a2', '56000000-0000-4000-8000-0000000000d1');
select pg_temp.assert((select count(*) from public.inspections where installation_id = '56000000-0000-4000-8000-0000000000d1') = 4
  and (select count(*) from public.tenants where building_id = '56000000-0000-4000-8000-0000000000b1') = 1
  and (select tenant_id = '56000000-0000-4000-8000-0000000000e1' from public.deviations where id = '56000000-0000-4000-8000-000000000001'), '56: kan flyttes tilbake');
reset role; select pg_temp.login(null);

-- 57: sertifikater per bruker ----------------------------------------------------------------------------
reset role; select pg_temp.login(null);
select pg_temp.assert(regexp_match('NEMKO-sertifikat-nr: 80.1-2', '^(.+?)[ -]*\mnr\M[.: ]*(\S.*)$', 'i') = array['NEMKO-sertifikat', '80.1-2']
  and regexp_match('NEMKO-sertifikat nr 80.1-2', '^(.+?)[ -]*\mnr\M[.: ]*(\S.*)$', 'i') = array['NEMKO-sertifikat', '80.1-2']
  and regexp_match('Godkjent kontrollør', '^(.+?)[ -]*\mnr\M[.: ]*(\S.*)$', 'i') is null, '57: gammel tekst deles i navn og nummer');
set role authenticated;
select pg_temp.login('56000000-0000-4000-8000-000000000013');
update public.profiles set certificates = '[{"name":"Mitt"}]' where id in ('56000000-0000-4000-8000-000000000013', '56000000-0000-4000-8000-000000000014');
reset role;
select pg_temp.assert((select certificates -> 0 ->> 'name' = 'Mitt' from public.profiles where id = '56000000-0000-4000-8000-000000000013')
  and (select certificates = '[]'::jsonb from public.profiles where id = '56000000-0000-4000-8000-000000000014'), '57: tekniker endrer bare sine egne sertifikater');
set role authenticated;
select pg_temp.login('56000000-0000-4000-8000-000000000014');
update public.profiles set certificates = '[{"name":"X"}]' where id = '56000000-0000-4000-8000-000000000013';
select pg_temp.assert((select certificates -> 0 ->> 'name' = 'X' from public.profiles where id = '56000000-0000-4000-8000-000000000013'), '57: admin kan endre sertifikater');
reset role; select pg_temp.login(null);

-- 59: funksjoner er lukket, og tilgang til vedlegg er den samme som før --------------------------------------
reset role; select pg_temp.login(null);
select pg_temp.assert(not exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and has_function_privilege('anon', p.oid, 'execute')),
  '59: ingen funksjoner kan kalles uten innlogging (nye funksjoner må ha «revoke execute … from public, anon»)');
select pg_temp.assert(not exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prorettype = 'trigger'::regtype and has_function_privilege('authenticated', p.oid, 'execute'))
  and not has_function_privilege('authenticated', 'public.ik_touch_order_rows(uuid)', 'execute'), '59: interne funksjoner kan ikke kalles av innloggede');
select pg_temp.assert(not exists (select 1 from pg_policies where schemaname = 'public'
  and coalesce(qual, '') || coalesce(with_check, '') ~ '(?<!SELECT |[\w.])(auth\.uid|auth_org_id|auth_role|is_staff|is_admin|is_forvalter|is_utbedrer|ik_unscoped)\(\)'),
  '59: tilgangsreglene slår opp brukeren én gang per spørring – bruk (select …) rundt funksjonen');
-- Innloggingstjenesten har ingen rettigheter til funksjonene, men nye brukere får profil likevel
create role ik_test_auth nologin; grant usage on schema auth to ik_test_auth; grant insert on auth.users to ik_test_auth;
set role ik_test_auth;
insert into auth.users (id, email, raw_app_meta_data) values
  ('59000000-0000-4000-8000-000000000001', 'forv59@a.no', '{"org_id":"aaaaaaaa-0000-4000-8000-000000000000","role":"forvalter"}'),
  ('59000000-0000-4000-8000-000000000002', 'tek59@a.no', '{"org_id":"aaaaaaaa-0000-4000-8000-000000000000","role":"tekniker"}');
reset role;
select pg_temp.assert((select count(*) from public.profiles where id::text like '59000000%' and org_id is not null) = 2, '59: nye brukere får profil');
update public.profiles set all_customers = false where id::text like '59000000%';

-- To bygg hos to kunder, med ett vedlegg på hver type kobling
insert into public.customers (id, org_id, name) select ('59000000-0000-4000-8000-0000000000c' || n)::uuid, 'aaaaaaaa-0000-4000-8000-000000000000', 'Kunde 59-' || n from generate_series(1, 2) n;
insert into public.buildings (id, org_id, customer_id, name) select ('59000000-0000-4000-8000-0000000000b' || n)::uuid, 'aaaaaaaa-0000-4000-8000-000000000000', ('59000000-0000-4000-8000-0000000000c' || n)::uuid, 'Bygg' from generate_series(1, 2) n;
insert into public.installations (id, org_id, building_id, discipline, name) select ('59000000-0000-4000-8000-0000000000a' || n)::uuid, 'aaaaaaaa-0000-4000-8000-000000000000', ('59000000-0000-4000-8000-0000000000b' || n)::uuid, 'brannalarm', 'Anlegg' from generate_series(1, 2) n;
insert into public.inspections (id, org_id, installation_id, title) select ('59000000-0000-4000-8000-0000000000d' || n)::uuid, 'aaaaaaaa-0000-4000-8000-000000000000', ('59000000-0000-4000-8000-0000000000a' || n)::uuid, 'Kontroll' from generate_series(1, 2) n;
insert into public.inspection_results (id, org_id, inspection_id, item_text) select ('59000000-0000-4000-8000-0000000000e' || n)::uuid, 'aaaaaaaa-0000-4000-8000-000000000000', ('59000000-0000-4000-8000-0000000000d' || n)::uuid, 'Punkt' from generate_series(1, 2) n;
insert into public.inspection_forms (id, org_id, inspection_id, title, kind) select ('59000000-0000-4000-8000-0000000000f' || n)::uuid, 'aaaaaaaa-0000-4000-8000-000000000000', ('59000000-0000-4000-8000-0000000000d' || n)::uuid, 'Vedlegg', 'table' from generate_series(1, 2) n;
insert into public.deviations (id, org_id, installation_id, title) select ('59000000-0000-4000-8000-00000000001' || n)::uuid, 'aaaaaaaa-0000-4000-8000-000000000000', ('59000000-0000-4000-8000-0000000000a' || n)::uuid, 'Avvik' from generate_series(1, 2) n;
insert into public.deviation_actions (id, org_id, deviation_id, comment) select ('59000000-0000-4000-8000-00000000002' || n)::uuid, 'aaaaaaaa-0000-4000-8000-000000000000', ('59000000-0000-4000-8000-00000000001' || n)::uuid, 'x' from generate_series(1, 2) n;
create temp table att59 as
  select n, t, ('59000000-0000-4000-8000-0000000' || n || '0' || t || '00')::uuid as id, l.* from generate_series(1, 2) n, generate_series(1, 8) t,
  lateral (select case t when 1 then ('59000000-0000-4000-8000-0000000000b' || n)::uuid end building_id, case t when 2 then ('59000000-0000-4000-8000-0000000000a' || n)::uuid end installation_id,
    case t when 3 then ('59000000-0000-4000-8000-0000000000d' || n)::uuid end inspection_id, case t when 4 then ('59000000-0000-4000-8000-0000000000e' || n)::uuid end inspection_result_id,
    case t when 5 then ('59000000-0000-4000-8000-00000000001' || n)::uuid end deviation_id, case t when 6 then ('59000000-0000-4000-8000-00000000002' || n)::uuid end deviation_action_id,
    case t when 7 then ('59000000-0000-4000-8000-0000000000f' || n)::uuid end inspection_form_id, case t when 8 then ('59000000-0000-4000-8000-0000000000c' || n)::uuid end customer_id) l;
grant select on att59 to authenticated;
insert into public.user_access (org_id, user_id, customer_id, building_id) values
  ('aaaaaaaa-0000-4000-8000-000000000000', '59000000-0000-4000-8000-000000000001', '59000000-0000-4000-8000-0000000000c1', '59000000-0000-4000-8000-0000000000b1'),
  ('aaaaaaaa-0000-4000-8000-000000000000', '59000000-0000-4000-8000-000000000002', '59000000-0000-4000-8000-0000000000c1', null);
-- Tekniker med én kunde kan legge inn bilde på alle koblinger hos kunden (med raden i svaret), ikke hos andre
set role authenticated;
select pg_temp.login('59000000-0000-4000-8000-000000000002');
with ny as (insert into public.attachments (id, org_id, storage_path, file_name, mime_type, building_id, installation_id, inspection_id, inspection_result_id, deviation_id, deviation_action_id, inspection_form_id, customer_id)
  select id, 'aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-0000-4000-8000-000000000000/59/' || id, 'x.jpg', 'image/jpeg', building_id, installation_id, inspection_id, inspection_result_id, deviation_id, deviation_action_id, inspection_form_id, customer_id
    from att59 where n = 1 returning id)
select pg_temp.assert(count(*) = 8, '59: tekniker legger inn vedlegg på alle koblinger hos egen kunde') from ny;
do $$ declare r att59; begin
  for r in select * from att59 where n = 2 loop
    begin
      insert into public.attachments (id, org_id, storage_path, file_name, mime_type, building_id, installation_id, inspection_id, inspection_result_id, deviation_id, deviation_action_id, inspection_form_id, customer_id)
        values (r.id, 'aaaaaaaa-0000-4000-8000-000000000000', 'x', 'x.jpg', 'image/jpeg', r.building_id, r.installation_id, r.inspection_id, r.inspection_result_id, r.deviation_id, r.deviation_action_id, r.inspection_form_id, r.customer_id);
    exception when insufficient_privilege then continue; end;
    raise exception '59: vedlegg hos annen kunde slapp gjennom (type %)', r.t;
  end loop;
end $$;
reset role; select pg_temp.login(null);
insert into public.attachments (id, org_id, storage_path, file_name, mime_type, building_id, installation_id, inspection_id, inspection_result_id, deviation_id, deviation_action_id, inspection_form_id, customer_id)
  select id, 'aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-0000-4000-8000-000000000000/59/' || id, 'x.jpg', 'image/jpeg', building_id, installation_id, inspection_id, inspection_result_id, deviation_id, deviation_action_id, inspection_form_id, customer_id from att59 where n = 2;
insert into storage.objects (bucket_id, name) select 'attachments', storage_path from public.attachments where id in (select id from att59);
set role authenticated;
select pg_temp.login('59000000-0000-4000-8000-000000000002');
select pg_temp.assert((select count(*) filter (where n = 1) = 8 and count(*) filter (where n = 2) = 0 from public.attachments a join att59 using (id))
  and (select count(*) from storage.objects where name like '%/59/%') = 8, '59: tekniker ser bare egne kunders vedlegg og filer');
select pg_temp.login('59000000-0000-4000-8000-000000000001');
select pg_temp.assert((select count(*) filter (where n = 1) = 8 and count(*) filter (where n = 2) = 0 from public.attachments a join att59 using (id))
  and (select count(*) from storage.objects where name like '%/59/%') = 8, '59: forvalter ser bare vedlegg og filer på eget bygg');
select pg_temp.assert(pg_temp.fails($q$select public.ik_touch_order_rows('59000000-0000-4000-8000-0000000000d1')$q$), '59: intern funksjon er lukket');
reset role; select pg_temp.login(null);

-- 61: timer brukt på kontrollen -----------------------------------------------------------------------------
reset role; select pg_temp.login(null);
insert into public.inspections (id, org_id, installation_id, status, started_at, interval_months, performed_by, hour_estimate)
  select '61000000-0000-4000-8000-000000000001', org_id, id, 'utkast', '2027-01-05T08:00:00Z', 12, '59000000-0000-4000-8000-000000000002', 4
    from public.installations where id = '59000000-0000-4000-8000-0000000000a1';
set role authenticated;
select pg_temp.login('59000000-0000-4000-8000-000000000002');
update public.inspections set status = 'fullfort', completed_at = '2027-01-05T12:00:00Z', hours_spent = 6.5, client_updated_at = now() where id = '61000000-0000-4000-8000-000000000001';
select pg_temp.assert((select hours_spent = 6.5 from public.inspections where id = '61000000-0000-4000-8000-000000000001'), '61: tekniker fører timer på egen kontroll');
select pg_temp.assert((select count(*) = 1 and bool_and(hours_spent is null and hour_estimate = 4) from public.inspections where previous_inspection_id = '61000000-0000-4000-8000-000000000001'),
  '61: neste kontroll arver timeestimatet, men ikke timene');
select pg_temp.assert(pg_temp.fails($q$update public.inspections set hours_spent = -1, client_updated_at = now() where id = '61000000-0000-4000-8000-000000000001'$q$), '61: negative timer avvises');
reset role; select pg_temp.login(null);
