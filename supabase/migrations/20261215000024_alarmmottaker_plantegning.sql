-- =============================================================================
-- 1) Vedlegg «Brannalarmsentral»: feltet «Alarmmottaker» etter «Alarmsender plassering»
--    (malen for alle organisasjoner og nye, og skjemaer på kontroller som ikke er fullført).
-- 2) Plantegninger på bygget: vedleggstype 'plantegning' (bilde, navn i caption).
-- 3) Avvik: plan_marker {attachment_id, x, y, size} – markøren på plantegningen (0–1 av bildet),
--    så den kan flyttes senere. Markeringen lagres i tillegg som bilder på avviket (vises i rapporten).
-- 4) Appen henter plantegningene til byggene i arbeidsmengden (ik_mobile_pull).
-- =============================================================================

-- ---------------------------------------------------------------- 1) Alarmmottaker
create or replace function public.ik_brannsentral_fields(p_def jsonb)
returns jsonb language sql immutable as $$
  select public.ik_form_add_field(
           public.ik_form_add_field(
             public.ik_form_add_field(p_def, 'alarmsender', '{"key": "alarmsender_gsm", "label": "GSM-nummer", "type": "text"}'::jsonb),
             'antall_batteri', '{"key": "batteridato", "label": "Batteridato", "type": "date"}'::jsonb),
           'alarmsender_plassering', '{"key": "alarmmottaker", "label": "Alarmmottaker", "type": "text"}'::jsonb);
$$;

update public.form_templates
   set definition = public.ik_brannsentral_fields(definition), client_updated_at = clock_timestamp()
 where name = 'Brannalarmsentral' and kind = 'fields' and deleted_at is null
   and definition is distinct from public.ik_brannsentral_fields(definition);

update public.inspection_forms f
   set definition = public.ik_brannsentral_fields(f.definition), client_updated_at = clock_timestamp()
  from public.inspections k
 where k.id = f.inspection_id and k.status <> 'fullfort'
   and f.title = 'Brannalarmsentral' and f.kind = 'fields' and f.deleted_at is null
   and f.definition is distinct from public.ik_brannsentral_fields(f.definition);

-- ---------------------------------------------------------------- 2) plantegning
alter table public.attachments drop constraint if exists attachments_kind_check;
alter table public.attachments add constraint attachments_kind_check check (kind in ('foto', 'ir', 'dokument', 'forside', 'plantegning'));

-- ---------------------------------------------------------------- 3) markør
alter table public.deviations add column if not exists plan_marker jsonb;

-- ---------------------------------------------------------------- 4) mobil
create or replace function public.ik_mobile_pull(
  p_table text, p_after_ts timestamptz default null, p_after_id uuid default null, p_limit int default 500,
  p_only_inspections uuid[] default null, p_only_deviations uuid[] default null)
returns setof jsonb language plpgsql stable security invoker set search_path = public as $$
declare
  s     jsonb := public.ik_mobile_scope();
  v_ins uuid[] := array(select jsonb_array_elements_text(s->'inspections')::uuid);
  v_ref uuid[] := array(select jsonb_array_elements_text(s->'reference')::uuid);
  v_dev uuid[] := array(select jsonb_array_elements_text(s->'deviations')::uuid);
  v_ord uuid[] := array(select jsonb_array_elements_text(s->'orders')::uuid);
  v_bld uuid[] := array(select jsonb_array_elements_text(s->'buildings')::uuid);
  v_only boolean := p_only_inspections is not null or p_only_deviations is not null;
  v_oi uuid[] := coalesce(p_only_inspections, '{}');
  v_od uuid[] := coalesce(p_only_deviations, '{}');
  v_where text;
begin
  -- Ved p_only_*: bare rader som hører til de nye kontrollene/avvikene (innenfor arbeidsmengden)
  if v_only then
    v_ins := array(select unnest(v_ins) intersect select unnest(v_oi));
    v_ref := array(select unnest(v_ref) intersect select unnest(v_oi));
    v_dev := array(select unnest(v_dev) intersect select unnest(v_od));
    v_ord := '{}';
    v_bld := '{}';
  end if;

  v_where := case p_table
    when 'inspections'             then 't.id = any($1) or t.id = any($2)'
    when 'inspection_results'      then 't.inspection_id = any($1) or t.inspection_id = any($2)'
    when 'inspection_measurements' then 't.inspection_id = any($1) or t.inspection_id = any($2)'
    when 'inspection_forms'        then 't.inspection_id = any($1)'
    when 'deviations'              then 't.id = any($3)'
    when 'deviation_actions'       then 't.deviation_id = any($3)'
    when 'work_orders'             then 't.id = any($4)'
    when 'attachments'             then
      't.inspection_id = any($1)
       or t.inspection_result_id in (select r.id from public.inspection_results r where r.inspection_id = any($1))
       or t.inspection_form_id in (select f.id from public.inspection_forms f where f.inspection_id = any($1))
       or t.deviation_id = any($3)
       or t.deviation_action_id in (select a.id from public.deviation_actions a where a.deviation_id = any($3))
       or (t.kind in (''forside'', ''plantegning'') and t.building_id = any($5))'
    else null
  end;
  if v_where is null then
    raise exception 'ik_mobile_pull: tabellen % synkes ikke med arbeidsmengde', p_table;
  end if;

  return query execute format(
    'select to_jsonb(t) from public.%I t
      where (%s)
        and ($6::timestamptz is null or t.updated_at > $6 or (t.updated_at = $6 and ($7::uuid is null or t.id > $7)))
      order by t.updated_at, t.id
      limit $8', p_table, v_where)
    using v_ins, v_ref, v_dev, v_ord, v_bld,
          p_after_ts, p_after_id,
          greatest(1, least(p_limit, 1000));
end;
$$;

