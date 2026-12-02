-- =============================================================================
-- Faste målinger også i FG-790-malene (Uavhengig 1.gangskontroll og Rutinekontroll).
-- FG-790 har allerede «Nettspenning til sentral», «Ladespenning», «Strømtrekk fra batteri»
-- og batterispenning for hele batterisettet (FG-790 3-12). De gjentas ikke; det som
-- mangler – batterispenning batteri 1 og 2 – legges rett etter batterispenningene i
-- «Funksjonsprøving». Et punkt hoppes over hvis malen har et punkt som starter likt.
-- Legges inn i malene (alle organisasjoner, også nye) og i kontroller fra malene
-- som ikke er fullført. Punkter med samme tekst hoppes over.
-- =============================================================================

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
         m.text, m.guidance, 'NS 3960',
         m.dev_title, m.dev_action, m.sev, 'number', m.unit, m.lmin, m.lmax
    from (values
      (9001, 'Nettspenning', 'V', 207::numeric, 253::numeric,
       'Måles på inntaket til sentralen. 230 V ±10 % (207–253 V).',
       'Nettspenning til brannalarmsentral utenfor toleranse', 'Feilsøke tilførsel/kurs til sentralen', 2::smallint),
      (9002, 'Batterispenning batteri 1', 'V', null, null,
       'Måles over batteriet med nett frakoblet eller under belastning. Sammenlign med forrige måling og produsentens verdier.',
       'Batteri 1 har for lav spenning', 'Skifte batterier', 2::smallint),
      (9004, 'Batterispenning batteri 2', 'V', null, null,
       'Måles over batteriet med nett frakoblet eller under belastning. Sammenlign med forrige måling og produsentens verdier.',
       'Batteri 2 har for lav spenning', 'Skifte batterier', 2::smallint),
      (9006, 'Ladespenning', 'V', null, null,
       'Måles over batteriene med nett tilkoblet. Typisk 13,6–13,8 V per 12 V-batteri (27,2–27,6 V for 24 V-system) – følg produsentens verdier.',
       'Ladespenning utenfor produsentens verdier', 'Justere eller skifte lader', 2::smallint),
      (9008, 'Strømtrekk', 'mA', null, null,
       'Strømtrekk i hvile. Brukes til å kontrollere at batterikapasiteten dekker kravet til drift uten nett.',
       'Batterikapasitet dekker ikke strømtrekket', 'Beregne nødstrøm på nytt og skifte til større batterier', 2::smallint)
    ) as m(ord, text, unit, lmin, lmax, guidance, dev_title, dev_action, sev)
   where not exists (select 1 from public.checklist_items i
                      where i.template_id = p_template and i.deleted_at is null
                        and (lower(i.text) = lower(m.text)
                             or (m.text in ('Nettspenning', 'Ladespenning', 'Strømtrekk') and i.text ilike m.text || '%')));

  -- Kontroller fra malen som ikke er fullført
  insert into public.inspection_results (org_id, inspection_id, checklist_item_id, sort_order, section, item_text, regulation_ref,
    measurement_type, measurement_unit, limit_min, limit_max)
  select k.org_id, k.id, i.id, i.sort_order, i.section, i.text, i.regulation_ref, i.measurement_type, i.measurement_unit, i.limit_min, i.limit_max
    from public.inspections k
    join public.checklist_items i on i.template_id = k.template_id and i.deleted_at is null
     and i.text in ('Batterispenning batteri 1', 'Batterispenning batteri 2', 'Strømtrekk', 'Nettspenning', 'Ladespenning')
   where k.template_id = p_template and k.status <> 'fullfort' and k.deleted_at is null
     and not exists (select 1 from public.inspection_results r
                      where r.inspection_id = k.id and r.deleted_at is null and lower(r.item_text) = lower(i.text));
end;
$$;

revoke execute on function public.ik_add_brannalarm_malinger(uuid) from public, anon, authenticated;

select public.ik_add_brannalarm_malinger(id) from public.checklist_templates
 where name in ('FG-790 Uavhengig 1.gangskontroll', 'FG-790 Rutinekontroll') and deleted_at is null;

-- Nye organisasjoner (kjører etter ik_41_seed_fg790)
create or replace function public.ik_seed_fg790_malinger_new_org()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public.ik_add_brannalarm_malinger(t.id) from public.checklist_templates t
   where t.org_id = new.id and t.name in ('FG-790 Uavhengig 1.gangskontroll', 'FG-790 Rutinekontroll') and t.deleted_at is null;
  return null;
end;
$$;

drop trigger if exists ik_42_seed_fg790_malinger on public.organizations;
create trigger ik_42_seed_fg790_malinger after insert on public.organizations
  for each row execute function public.ik_seed_fg790_malinger_new_org();
