-- Revisjon (sikkerhet): angrep mot tilgangsstyringen. Kjøres ETTER rls_and_sync_test.sql i samme økt.
-- Forventet resultat står i hver melding. Skriver ok:/AVVIK: – stopper ikke ved avvik.
create or replace function pg_temp.login(p_uid uuid) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', coalesce(p_uid::text, ''), false); end $$;
create or replace function pg_temp.chk(cond boolean, msg text) returns void language plpgsql as $$
begin
  if cond is true then raise notice 'PASS: %', msg; else raise notice 'FAIL: %', msg; end if;
end $$;
create or replace function pg_temp.blocked(sql text, msg text) returns void language plpgsql as $$
declare n int;
begin
  execute sql; get diagnostics n = row_count;
  if n = 0 then raise notice 'PASS (0 rader): %', msg; else raise notice 'FAIL (% rader påvirket): %', n, msg; end if;
exception when others then raise notice 'PASS (avvist: %): %', sqlerrm, msg;
end $$;

reset role;
-- Testdata: avvik + handling + vedlegg på Kunde A1 (forvalter f1 har bare Kunde A2)
insert into public.deviations (id, org_id, installation_id, title) values
  ('aaaaaaaa-0000-4000-8000-00000000d0a1', 'aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-0000-4000-8000-00000000a001', 'Hemmelig avvik A1')
  on conflict do nothing;
insert into public.deviation_actions (id, org_id, deviation_id, comment) values
  ('aaaaaaaa-0000-4000-8000-00000000ac01', 'aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-0000-4000-8000-00000000d0a1', 'Hemmelig kommentar')
  on conflict do nothing;
insert into public.attachments (id, org_id, deviation_id, kind, storage_path, mime_type) values
  ('aaaaaaaa-0000-4000-8000-00000000f0a1', 'aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-0000-4000-8000-00000000d0a1', 'foto', 'aaaaaaaa-0000-4000-8000-000000000000/hemmelig.jpg', 'image/jpeg')
  on conflict do nothing;
update public.profiles set active = true where id = 'aaaaaaaa-0000-4000-8000-0000000000f1';
insert into storage.objects (bucket_id, name) values ('attachments', 'aaaaaaaa-0000-4000-8000-000000000000/hemmelig.jpg') on conflict do nothing;

set role authenticated;
select pg_temp.login('aaaaaaaa-0000-4000-8000-0000000000f1');  -- forvalter, tilgang: bare Kunde A2
select pg_temp.chk((select count(*) from public.deviations where id = 'aaaaaaaa-0000-4000-8000-00000000d0a1') = 0, 'forvalter ser ikke avvik hos annen kunde');
select pg_temp.chk((select count(*) from public.deviation_actions where id = 'aaaaaaaa-0000-4000-8000-00000000ac01') = 0, 'forvalter ser ikke kommentarer hos annen kunde');
select pg_temp.chk((select count(*) from public.attachments where id = 'aaaaaaaa-0000-4000-8000-00000000f0a1') = 0, 'forvalter ser ikke vedlegg hos annen kunde');
select pg_temp.chk((select count(*) from public.installations where building_id not in (select id from public.buildings)) = 0, 'forvalter ser ikke anlegg utenfor synlige bygg');
select pg_temp.chk((select count(*) from public.inspections k where k.installation_id not in (select id from public.installations)) = 0, 'forvalter ser ikke kontroller utenfor tilgang');
select pg_temp.chk((select count(*) from public.work_orders w where w.building_id is not null and w.building_id not in (select id from public.buildings) and w.created_by is distinct from auth.uid()) = 0, 'forvalter ser ikke andres ordre utenfor tilgang');
select pg_temp.chk((select count(*) from public.user_access where user_id <> auth.uid()) = 0, 'forvalter ser ikke andres tilganger');
select pg_temp.chk((select count(*) from public.profiles where id <> auth.uid() and phone is not null) >= 0, 'info: forvalter ser profiler i egen org (navn/e-post/telefon)');
select pg_temp.blocked($$update public.deviations set title = 'hacket', client_updated_at = now() where id = 'aaaaaaaa-0000-4000-8000-00000000d0a1'$$, 'forvalter kan ikke endre avvik hos annen kunde');
select pg_temp.blocked($$update public.deviations set installation_id = 'aaaaaaaa-0000-4000-8000-00000000a001', client_updated_at = now() where id = 'aaaaaaaa-0000-4000-8000-0000000d0d28'$$, 'forvalter kan ikke flytte avvik til anlegg utenfor tilgang');
select pg_temp.blocked($$insert into public.deviation_actions (org_id, deviation_id, comment) values ('aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-0000-4000-8000-00000000d0a1', 'snik')$$, 'forvalter kan ikke kommentere avvik hos annen kunde');
select pg_temp.blocked($$insert into public.attachments (org_id, deviation_action_id, kind, storage_path) values ('aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-0000-4000-8000-00000000ac01', 'foto', 'x/y.jpg')$$, 'forvalter kan ikke legge vedlegg på handling hos annen kunde');
select pg_temp.blocked($$insert into public.work_orders (org_id, building_id, title) values ('aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-0000-4000-8000-00000000b001', 'Ordre på fremmed bygg')$$, 'forvalter kan ikke lage ordre på bygg utenfor tilgang');
select pg_temp.blocked($$insert into public.user_access (org_id, user_id, customer_id) values ('aaaaaaaa-0000-4000-8000-000000000000', auth.uid(), 'aaaaaaaa-0000-4000-8000-00000000c001')$$, 'forvalter kan ikke gi seg selv tilgang');
select pg_temp.blocked($$update public.profiles set role = 'admin' where id = auth.uid()$$, 'forvalter kan ikke gjøre seg selv til admin');
select pg_temp.blocked($$update public.profiles set full_name = 'x' where id <> auth.uid()$$, 'forvalter kan ikke endre andres profil');
select pg_temp.blocked($$insert into public.inspections (org_id, installation_id, title) values ('aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-0000-4000-8000-0000000a0a28', 'k')$$, 'forvalter kan ikke opprette kontroller');
select pg_temp.blocked($$delete from public.deviations where id = 'aaaaaaaa-0000-4000-8000-0000000d0d28'$$, 'forvalter kan ikke slette avvik');
select pg_temp.blocked($$update public.customers set name = 'x'$$, 'forvalter kan ikke endre kunder');
select pg_temp.chk((select count(*) from storage.objects where name like 'aaaaaaaa-0000-4000-8000-000000000000/hemmelig%') = 0, 'forvalter ser ikke fil i storage utenfor tilgang');

-- Tekniker med tilgang til hele Kunde A2 (e2)
select pg_temp.login('aaaaaaaa-0000-4000-8000-0000000000e2');
select pg_temp.chk((select count(*) from public.deviations where id = 'aaaaaaaa-0000-4000-8000-00000000d0a1') = 0, 'tekniker med kundetilgang ser ikke annen kundes avvik');
select pg_temp.blocked($$update public.deviations set installation_id = 'aaaaaaaa-0000-4000-8000-00000000a001', client_updated_at = now() where id = 'aaaaaaaa-0000-4000-8000-0000000d0d28'$$, 'tekniker kan ikke flytte avvik ut av tilgangen');
select pg_temp.blocked($$insert into public.work_orders (org_id, building_id, title, assignee_id) values ('aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-0000-4000-8000-00000000b001', 'snik', auth.uid())$$, 'tekniker kan ikke lage ordre på bygg utenfor tilgang');
select pg_temp.chk((select count(*) from public.ik_mobile_scope()) >= 0, 'info: ik_mobile_scope kjører for tekniker');

-- Motbevis-steg for «ordre på bygg utenfor tilgang»: gir ordren noe innsyn eller skrivetilgang videre?
select pg_temp.login('aaaaaaaa-0000-4000-8000-0000000000f1');
select pg_temp.chk((select count(*) from public.buildings where id = 'aaaaaaaa-0000-4000-8000-00000000b001') = 0, 'motbevis: ordren gir ikke innsyn i det fremmede bygget');
select pg_temp.chk((select count(*) from public.deviations d join public.installations i on i.id = d.installation_id where i.building_id = 'aaaaaaaa-0000-4000-8000-00000000b001') = 0, 'motbevis: ordren gir ikke innsyn i avvik på bygget');
select pg_temp.blocked($$update public.deviations set work_order_id = (select id from public.work_orders where title = 'Ordre på fremmed bygg') where id = 'aaaaaaaa-0000-4000-8000-00000000d0a1'$$, 'motbevis: kan ikke koble fremmed avvik til ordren');
select pg_temp.login('aaaaaaaa-0000-4000-8000-0000000000e2');
select pg_temp.chk((select count(*) from public.buildings where id = 'aaaaaaaa-0000-4000-8000-00000000b001') = 0, 'motbevis: tekniker-ordre (tildelt seg selv) gir ikke innsyn i bygget');

-- Deaktivert bruker
select pg_temp.login(null);
reset role;
update public.profiles set active = false where id = 'aaaaaaaa-0000-4000-8000-0000000000e2';
set role authenticated;
select pg_temp.login('aaaaaaaa-0000-4000-8000-0000000000e2');
select pg_temp.chk((select count(*) from public.customers) = 0 and (select count(*) from public.deviations) = 0, 'deaktivert tekniker ser ingen data');
select pg_temp.blocked($$insert into public.deviation_actions (org_id, deviation_id, comment) values ('aaaaaaaa-0000-4000-8000-000000000000', 'aaaaaaaa-0000-4000-8000-0000000d0d28', 'etter deaktivering')$$, 'deaktivert tekniker kan ikke skrive');

-- Uinnlogget (anon)
select pg_temp.login(null);
reset role;
set role anon;
select pg_temp.login(null);
select pg_temp.blocked($$select 1 from public.customers$$, 'anon leser ingen kunder');
select pg_temp.chk((select count(*) from public.profiles) = 0, 'anon ser ingen profiler');
reset role;

-- Storage: kan en tekniker med begrenset tilgang overskrive en fil hos en annen kunde (kjent sti)?
select pg_temp.login(null);
reset role;
update public.profiles set active = true where id = 'aaaaaaaa-0000-4000-8000-0000000000e2';
set role authenticated;
select pg_temp.login('aaaaaaaa-0000-4000-8000-0000000000e2');
select pg_temp.blocked($$update storage.objects set name = name where bucket_id = 'attachments' and name = 'aaaaaaaa-0000-4000-8000-000000000000/hemmelig.jpg'$$, 'tekniker kan ikke overskrive fil hos annen kunde');
select pg_temp.blocked($$delete from storage.objects where name = 'aaaaaaaa-0000-4000-8000-000000000000/hemmelig.jpg'$$, 'tekniker kan ikke slette fil');
select pg_temp.login(null);
reset role;
