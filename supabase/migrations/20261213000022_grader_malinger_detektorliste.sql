-- =============================================================================
-- 1) AG/TG-gradering på avvik
--    grade_code: 'AG0'..'AG3', 'AGIU', 'TG0'..'TG3', 'TGIU' (null = vanlig grad 3/2/1/annet).
--    Graden henger sammen med severity/kind: AG3/TG3 = 3, AG2/TG2 = 2, AG1/TG1 = 1,
--    0 = observasjon (merknad), IU = avvik uten grad («Ikke undersøkt»). Frist, farger og
--    filter følger tallet, så filter på 3 viser både AG3 og TG3. Settes av appen/nettsiden.
--
-- 2) Flere verdier i én måling (f.eks. Batteri 1 og Batteri 2, Hvile og Alarm)
--    inspection_results.measured_values    {lines: [{label, value}], hours?, capacity_ah?}  (sjekkpunkt med måling)
--    inspection_measurements.result_values {lines: [{label, value}], hours?, capacity_ah?}  (egne målinger)
--    hours/capacity_ah brukes av batterikalkulatoren for strømtrekk (NS 3960).
--
-- 3) «Batterispenning batteri 1» og «… batteri 2» slås sammen til «Batterispenning»
--    med én verdi per batteri (maler, og kontroller som ikke er fullført).
--
-- 4) Detektorliste som egen vedleggstype 'detectors': testet + dato sist testet (følger
--    med til neste kontroll), telling mot mål, valgfritt i rapporten (include_in_report).
-- =============================================================================

-- ---------------------------------------------------------------- 1) AG/TG
alter table public.deviations add column if not exists grade_code text
  check (grade_code is null or grade_code ~ '^(AG|TG)(0|1|2|3|IU)$');

-- ---------------------------------------------------------------- 2) flere verdier
alter table public.inspection_results add column if not exists measured_values jsonb;
alter table public.inspection_measurements add column if not exists result_values jsonb;

-- ---------------------------------------------------------------- 3) batterispenning
-- Malene: batteri 1 blir «Batterispenning», batteri 2 fjernes
-- (finnes «Batterispenning» fra før i malen, fjernes batteri 1 i stedet for å gi duplikat)
update public.checklist_items i set deleted_at = now(), client_updated_at = clock_timestamp()
 where i.text = 'Batterispenning batteri 1' and i.deleted_at is null
   and exists (select 1 from public.checklist_items x where x.template_id = i.template_id and x.text = 'Batterispenning' and x.deleted_at is null);
update public.checklist_items i
   set text = 'Batterispenning',
       guidance = 'Mål spenningen over hvert batteri (Batteri 1, Batteri 2 …) med nett frakoblet eller under belastning. Sammenlign med forrige måling og produsentens verdier.',
       default_deviation_title = 'Batteri har for lav spenning',
       client_updated_at = clock_timestamp()
 where i.text = 'Batterispenning batteri 1' and i.deleted_at is null;
update public.checklist_items set deleted_at = now(), client_updated_at = clock_timestamp()
 where text = 'Batterispenning batteri 2' and deleted_at is null;

-- Kontroller som ikke er fullført: slå sammen verdiene
with pairs as (
  select r1.id as id1, r2.id as id2, r1.measured_value as v1, r2.measured_value as v2
    from public.inspection_results r1
    join public.inspections k on k.id = r1.inspection_id and k.status <> 'fullfort'
    left join public.inspection_results r2 on r2.inspection_id = r1.inspection_id
         and r2.item_text = 'Batterispenning batteri 2' and r2.deleted_at is null
   where r1.item_text = 'Batterispenning batteri 1' and r1.deleted_at is null
)
update public.inspection_results r
   set item_text = 'Batterispenning',
       measured_values = jsonb_build_object('lines', jsonb_build_array(
         jsonb_build_object('label', 'Batteri 1', 'value', p.v1),
         jsonb_build_object('label', 'Batteri 2', 'value', p.v2))),
       client_updated_at = clock_timestamp()
  from pairs p where r.id = p.id1;
update public.inspection_results r set deleted_at = now(), client_updated_at = clock_timestamp()
  from public.inspections k
 where k.id = r.inspection_id and k.status <> 'fullfort'
   and r.item_text = 'Batterispenning batteri 2' and r.deleted_at is null;

-- Nye organisasjoner / FG-790: legg inn «Batterispenning» i stedet for batteri 1 og 2
create or replace function public.ik_add_brannalarm_malinger(p_template uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_org uuid;
begin
  select org_id into v_org from public.checklist_templates where id = p_template;
  if v_org is null then return; end if;

  insert into public.checklist_items (org_id, template_id, sort_order, section, text, guidance, regulation_ref,
    default_deviation_title, default_deviation_action, default_severity, measurement_type, measurement_unit, limit_min, limit_max)
  select v_org, p_template, coalesce(
           (select max(i.sort_order) from public.checklist_items i
             where i.template_id = p_template and i.deleted_at is null and i.text ilike 'batterispenning ved belastning%'), 8990) + m.ord - 9000,
         coalesce((select i.section from public.checklist_items i
             where i.template_id = p_template and i.deleted_at is null and i.text ilike 'batterispenning ved belastning%' limit 1), 'Målinger'),
         m.text, m.guidance, 'NS 3960', m.dev_title, m.dev_action, m.sev, 'number', m.unit, m.lmin, m.lmax
    from (values
      (9001, 'Nettspenning', 'V', 207::numeric, 253::numeric,
       'Måles på inntaket til sentralen. 230 V ±10 % (207–253 V).',
       'Nettspenning til brannalarmsentral utenfor toleranse', 'Feilsøke tilførsel/kurs til sentralen', 2::smallint),
      (9002, 'Batterispenning', 'V', null, null,
       'Mål spenningen over hvert batteri (Batteri 1, Batteri 2 …) med nett frakoblet eller under belastning. Sammenlign med forrige måling og produsentens verdier.',
       'Batteri har for lav spenning', 'Skifte batterier', 2::smallint),
      (9006, 'Ladespenning', 'V', null, null,
       'Måles over batteriene med nett tilkoblet. Typisk 13,6–13,8 V per 12 V-batteri (27,2–27,6 V for 24 V-system) – følg produsentens verdier.',
       'Ladespenning utenfor produsentens verdier', 'Justere eller skifte lader', 2::smallint),
      (9008, 'Strømtrekk', 'mA', null, null,
       'Strømtrekk i hvile (I1) og i alarm (I2). Kalkulatoren regner ut nødvendig batterikapasitet etter NS 3960.',
       'Batterikapasitet dekker ikke strømtrekket', 'Beregne nødstrøm på nytt og skifte til større batterier', 2::smallint)
    ) as m(ord, text, unit, lmin, lmax, guidance, dev_title, dev_action, sev)
   where not exists (select 1 from public.checklist_items i
                      where i.template_id = p_template and i.deleted_at is null
                        and (lower(i.text) = lower(m.text)
                             or (m.text in ('Nettspenning', 'Ladespenning', 'Strømtrekk') and i.text ilike m.text || '%')
                             or (m.text = 'Batterispenning' and i.text ilike 'batterispenning batteri%')));

  insert into public.inspection_results (org_id, inspection_id, checklist_item_id, sort_order, section, item_text, regulation_ref,
    measurement_type, measurement_unit, limit_min, limit_max)
  select k.org_id, k.id, i.id, i.sort_order, i.section, i.text, i.regulation_ref, i.measurement_type, i.measurement_unit, i.limit_min, i.limit_max
    from public.inspections k
    join public.checklist_items i on i.template_id = k.template_id and i.deleted_at is null
     and i.text in ('Batterispenning', 'Strømtrekk', 'Nettspenning', 'Ladespenning')
   where k.template_id = p_template and k.status <> 'fullfort' and k.deleted_at is null
     and not exists (select 1 from public.inspection_results r
                      where r.inspection_id = k.id and r.deleted_at is null and lower(r.item_text) = lower(i.text));
end;
$$;
revoke execute on function public.ik_add_brannalarm_malinger(uuid) from public, anon, authenticated;

-- Strømtrekk i periodisk kontroll: veiledning for hvile og alarm
update public.checklist_items
   set guidance = 'Strømtrekk i hvile (I1) og i alarm (I2). Kalkulatoren regner ut nødvendig batterikapasitet etter NS 3960.',
       client_updated_at = clock_timestamp()
 where text = 'Strømtrekk' and deleted_at is null;

-- ---------------------------------------------------------------- 4) detektorliste
alter table public.form_templates drop constraint if exists form_templates_kind_check;
alter table public.form_templates add constraint form_templates_kind_check check (kind in ('fields', 'table', 'checklist', 'detectors'));
alter table public.inspection_forms drop constraint if exists inspection_forms_kind_check;
alter table public.inspection_forms add constraint inspection_forms_kind_check check (kind in ('fields', 'table', 'checklist', 'detectors'));
alter table public.inspection_forms add column if not exists include_in_report boolean not null default true;

create or replace function public.ik_detector_definition()
returns jsonb language sql immutable as $$
  select '{"columns": [
    {"key": "sloyfe", "label": "Sløyfe", "type": "text"},
    {"key": "adresse", "label": "Adresse", "type": "text"},
    {"key": "type", "label": "Type", "type": "select", "options": ["Røyk", "Varme", "Multi", "Flamme", "Linjedetektor", "Aspirasjon", "Manuell melder", "Sirene/klokke", "Annet"]},
    {"key": "sone", "label": "Sone", "type": "text"},
    {"key": "plassering", "label": "Plassering", "type": "text"}]}'::jsonb;
$$;

-- Malen «Detektorliste» (fantes som vanlig tabell) blir egen type; legges til automatisk i brannalarm
update public.form_templates
   set kind = 'detectors', definition = public.ik_detector_definition(), auto_add = true, client_updated_at = clock_timestamp()
 where name = 'Detektorliste' and deleted_at is null and kind = 'table';
insert into public.form_templates (org_id, name, kind, disciplines, auto_add, definition, sort_order)
select o.id, 'Detektorliste', 'detectors', '{brannalarm}', true, public.ik_detector_definition(), 30
  from public.organizations o
 where not exists (select 1 from public.form_templates t where t.org_id = o.id and t.name = 'Detektorliste' and t.deleted_at is null);

-- Eksisterende detektorlister på kontroller: rader beholdes, «Testet = Ja» blir avkrysset med kontrollens dato
update public.inspection_forms f
   set kind = 'detectors',
       definition = public.ik_detector_definition(),
       include_in_report = (k.status = 'fullfort'),
       data = jsonb_build_object('cannot_scan', false, 'rows', coalesce((
         select jsonb_agg(jsonb_build_object(
                  'id', coalesce(r->>'id', gen_random_uuid()::text),
                  'values', jsonb_strip_nulls(jsonb_build_object(
                     'adresse', r->'values'->>'adresse',
                     'type', r->'values'->>'type',
                     'sloyfe', r->'values'->>'sloyfe',
                     'sone', r->'values'->>'sone',
                     'plassering', nullif(concat_ws(', ', r->'values'->>'plassering',
                                     case when coalesce(r->'values'->>'etasje', '') <> '' then (r->'values'->>'etasje') || '. etg' end), ''))),
                  'tested', coalesce((r->'values'->>'testet') = 'ja', false),
                  'last_tested', case when (r->'values'->>'testet') = 'ja'
                                      then to_char(coalesce(k.completed_at, k.started_at, now()), 'YYYY-MM-DD') end))
           from jsonb_array_elements(coalesce(f.data->'rows', '[]'::jsonb)) r), '[]'::jsonb)),
       client_updated_at = clock_timestamp()
  from public.inspections k
 where k.id = f.inspection_id and f.title = 'Detektorliste' and f.kind = 'table' and f.deleted_at is null;

-- Nye organisasjoner får malen
create or replace function public.ik_seed_detector_template_new_org()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  update public.form_templates set kind = 'detectors', definition = public.ik_detector_definition(), auto_add = true
   where org_id = new.id and name = 'Detektorliste' and kind = 'table';
  if not exists (select 1 from public.form_templates where org_id = new.id and name = 'Detektorliste') then
    insert into public.form_templates (org_id, name, kind, disciplines, auto_add, definition, sort_order)
    values (new.id, 'Detektorliste', 'detectors', '{brannalarm}', true, public.ik_detector_definition(), 30);
  end if;
  return null;
end;
$$;
drop trigger if exists ik_43_seed_detector_template on public.organizations;
create trigger ik_43_seed_detector_template after insert on public.organizations
  for each row execute function public.ik_seed_detector_template_new_org();

-- Neste kontroll (intervall, migrasjon 17): detektorlisten følger med – avkrysning nullstilles,
-- dato sist testet og «sløyfen kan ikke skannes» beholdes. Ellers som før.
create or replace function public.ik_plan_next_inspection()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_base date;
  v_next date;
  v_id   uuid := gen_random_uuid();
begin
  if new.status <> 'fullfort' or new.interval_months is null or new.deleted_at is not null then
    return null;
  end if;
  if exists (select 1 from public.inspections where previous_inspection_id = new.id) then
    return null;
  end if;

  v_base := coalesce(
    case when new.planned_year is not null then make_date(new.planned_year, coalesce(new.planned_month, 1), 1) end,
    date_trunc('month', coalesce(new.completed_at, now()))::date);
  v_next := (v_base + make_interval(months => new.interval_months))::date;

  insert into public.inspections (
    id, org_id, installation_id, template_id, schedule_task_id, title, status, started_at,
    planned_year, planned_month, performed_by, responsible_id, observer_id, hour_estimate,
    is_self_check, declaration, purpose, regulation_level, interval_months, previous_inspection_id, updated_by)
  values (
    v_id, new.org_id, new.installation_id, new.template_id, new.schedule_task_id, new.title, 'planlagt', null,
    extract(year from v_next)::int, extract(month from v_next)::int, new.performed_by, new.responsible_id,
    new.observer_id, new.hour_estimate, new.is_self_check, new.declaration, new.purpose, new.regulation_level,
    new.interval_months, new.id, new.updated_by);

  if new.template_id is not null then
    insert into public.inspection_results (
      org_id, inspection_id, checklist_item_id, sort_order, section, item_text, regulation_ref,
      measurement_type, measurement_unit, limit_min, limit_max)
    select new.org_id, v_id, it.id, it.sort_order, it.section, it.text, it.regulation_ref,
           it.measurement_type, it.measurement_unit, it.limit_min, it.limit_max
      from public.checklist_items it
     where it.template_id = new.template_id and it.deleted_at is null
     order by it.sort_order;
  end if;

  insert into public.inspection_forms (org_id, inspection_id, template_id, title, kind, definition, data, sort_order, include_in_report)
  select new.org_id, v_id, f.template_id, f.title, f.kind, f.definition,
         case f.kind
           when 'fields' then jsonb_build_object('values', coalesce(f.data->'values', '{}'::jsonb))
           when 'table' then jsonb_build_object('rows', coalesce((
             select jsonb_agg(jsonb_build_object('id', gen_random_uuid()::text, 'values', coalesce(r->'values', '{}'::jsonb), 'status', null))
               from jsonb_array_elements(coalesce(f.data->'rows', '[]'::jsonb)) r), '[]'::jsonb))
           when 'detectors' then jsonb_build_object('cannot_scan', coalesce(f.data->'cannot_scan', 'false'::jsonb), 'rows', coalesce((
             select jsonb_agg(jsonb_build_object('id', coalesce(r->>'id', gen_random_uuid()::text), 'values', coalesce(r->'values', '{}'::jsonb),
                                                 'tested', false, 'last_tested', r->'last_tested'))
               from jsonb_array_elements(coalesce(f.data->'rows', '[]'::jsonb)) r), '[]'::jsonb))
           else jsonb_build_object('answers', '{}'::jsonb)
         end,
         f.sort_order, case when f.kind = 'detectors' then false else f.include_in_report end
    from public.inspection_forms f
   where f.inspection_id = new.id and f.deleted_at is null;

  return null;
end;
$$;
