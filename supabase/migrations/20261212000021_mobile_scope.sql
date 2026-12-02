-- =============================================================================
-- Mobilappen synker bare «arbeidsmengden» til brukeren (gjennomgang/rapporter skjer i nettleseren).
--
-- ik_mobile_scope(): hva telefonen skal ha
--   kontroller   : planlagt/pågår der jeg er utførende, ansvarlig eller observatør,
--                  + slike fullført siste 30 dager
--   referanse    : forrige fullførte kontroll på anleggene til mine aktive kontroller
--                  (bare kontrollen, svar og målinger – for «ikke kontrollert»-videreføring
--                  og «Forrige:»-verdier)
--   avvik        : åpne avvik på anleggene til mine aktive kontroller (med bilder, så de kan
--                  sjekkes ut på stedet), avvik fra mine kontroller, åpne avvik jeg har
--                  registrert, og avvik i mine åpne ordre
--   ordre        : åpne ordre der jeg er utførende
--   bygg         : byggene til kontrollene, avvikene og ordrene (forsidebilder)
-- Kunder, bygg, anlegg, maler, sjekkpunktbank og brukere synkes fortsatt i sin helhet.
--
-- ik_mobile_pull(): endrede rader i en tabell innenfor arbeidsmengden, sidevis på
-- (updated_at, id) som vanlig pull. p_only_* henter alt for nye kontroller/avvik i
-- arbeidsmengden (klienten starter da uten tidspunkt og blar med p_after_*).
--
-- Begge kjører som innlogget bruker (security invoker), så tilgangsreglene gjelder som før.
-- =============================================================================

create or replace function public.ik_mobile_scope()
returns jsonb language sql stable security invoker set search_path = public as $$
  with me as (select auth.uid() as uid),
  insp as (
    select k.id, k.installation_id, k.status
      from public.inspections k, me
     where k.deleted_at is null
       and me.uid in (k.performed_by, k.responsible_id, k.observer_id)
       and (k.status <> 'fullfort' or k.completed_at >= now() - interval '30 days')
  ),
  active_inst as (select distinct installation_id from insp where status <> 'fullfort'),
  ref as (
    select distinct on (k.installation_id) k.id
      from public.inspections k join active_inst a on a.installation_id = k.installation_id
     where k.deleted_at is null and k.status = 'fullfort' and k.id not in (select id from insp)
     order by k.installation_id, k.completed_at desc nulls last
  ),
  ord as (
    select o.id, o.building_id from public.work_orders o, me
     where o.deleted_at is null and o.assignee_id = me.uid and o.status = 'apen'
  ),
  dev as (
    select d.id, d.installation_id from public.deviations d, me
     where d.deleted_at is null and (
           (d.status <> 'lukket' and d.installation_id in (select installation_id from active_inst))
        or d.inspection_id in (select id from insp)
        or (d.status <> 'lukket' and d.created_by = me.uid)
        or d.work_order_id in (select id from ord))
  ),
  bld as (
    select i.building_id as id from public.installations i
     where i.id in (select installation_id from insp union select installation_id from dev)
    union select building_id from ord where building_id is not null
  )
  select jsonb_build_object(
    'inspections', coalesce((select jsonb_agg(id) from insp), '[]'::jsonb),
    'reference',   coalesce((select jsonb_agg(id) from ref), '[]'::jsonb),
    'deviations',  coalesce((select jsonb_agg(id) from dev), '[]'::jsonb),
    'orders',      coalesce((select jsonb_agg(id) from ord), '[]'::jsonb),
    'buildings',   coalesce((select jsonb_agg(distinct id) from bld where id is not null), '[]'::jsonb));
$$;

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
       or (t.kind = ''forside'' and t.building_id = any($5))'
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

revoke execute on function public.ik_mobile_scope() from public, anon;
revoke execute on function public.ik_mobile_pull(text, timestamptz, uuid, int, uuid[], uuid[]) from public, anon;
grant execute on function public.ik_mobile_scope() to authenticated;
grant execute on function public.ik_mobile_pull(text, timestamptz, uuid, int, uuid[], uuid[]) to authenticated;

-- Indekser for arbeidsmengden
create index if not exists inspections_people_idx on public.inspections (performed_by, responsible_id, observer_id) where deleted_at is null;
create index if not exists deviations_installation_open_idx on public.deviations (installation_id) where deleted_at is null and status <> 'lukket';
