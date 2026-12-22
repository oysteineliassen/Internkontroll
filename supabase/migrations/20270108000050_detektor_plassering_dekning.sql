-- =============================================================================
-- 50: Plassering og dekning i den periodiske brannalarmlisten.
--  * Nye bankpunkter BA-34 (plassering) og BA-35 (dekning), egen tekst, til godkjenning.
--  * De legges rett etter BA-18 i maler som har det punktet (Periodisk kontroll – brannalarmanlegg).
--  * BA-18 spør ikke lenger om plassering, så man ikke svarer på det samme to ganger.
--    Endres bare når teksten er urørt.
-- Kontroller som alt er opprettet, røres ikke. Kan kjøres flere ganger; punkter dere har
-- slettet fra malen, legges ikke inn igjen.
-- =============================================================================
create or replace function public.seed_detektor_plassering_50(p_org uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  c_text constant text := 'Er detektorene uten tildekking, skade, tilsmussing og feil plassering etter endringer i bygget?';
  c_dev  constant text := 'Detektor tildekket, skadet eller feilplassert';
  c_act  constant text := 'Fjerne tildekking, skifte eller flytte detektoren';
begin
  insert into public.checkpoint_bank (org_id, code, fag, area, sort_order, text, guidance, criterion, regulation_ref,
    default_deviation_title, default_deviation_action, default_severity, measurement_type, keywords, origin, source, status)
  select p_org, v.code, 'brannalarm', 'Detektorer og meldere', v.ord, v.text, v.guidance, v.criterion, 'NS 3960',
         v.dev, v.act, 2, 'none', v.kw, 'N', 'Avitell – egen tekst', 'kandidat'
  from (values
    ('BA-34', 1112, 'Er detektorene riktig plassert (avstand til vegg, tilluft og hindringer)?',
     'Se etter nye vegger, kanaler, lamper, reoler og ventiler nær detektorene. Normalt minst 0,5 m fra vegg og 1 m fra tilluft.',
     'Standarden anlegget er prosjektert etter og produsentens anvisning.',
     'Detektor er feil plassert', 'Flytt detektoren', 'detektor plassering avstand vegg tilluft ventilasjon hindring bjelke'),
    ('BA-35', 1114, 'Har alle rom og områder som skal overvåkes, tilstrekkelig dekning?',
     'Sammenlign med orienteringsplanen. Se særlig etter nye eller ombygde rom, lager, tekniske rom og hulrom.',
     'Prosjektert overvåkingsomfang og standarden anlegget er prosjektert etter.',
     'Område mangler tilstrekkelig dekning', 'Supplere med detektor', 'detektor dekning overvåking område rom mangler')
  ) as v(code, ord, text, guidance, criterion, dev, act, kw)
  where not exists (select 1 from public.checkpoint_bank b where b.org_id = p_org and b.code = v.code);

  update public.checkpoint_bank
     set text = 'Er detektorene uten tildekking, skade og tilsmussing?',
         default_deviation_title = case when default_deviation_title = c_dev then 'Detektor tildekket eller skadet' else default_deviation_title end,
         default_deviation_action = case when default_deviation_action = c_act then 'Fjerne tildekking eller skifte detektoren' else default_deviation_action end,
         updated_at = now(), client_updated_at = clock_timestamp()
   where org_id = p_org and code = 'BA-18' and text = c_text and deleted_at is null;

  insert into public.checklist_items (org_id, template_id, sort_order, section, text, regulation_ref, guidance,
    default_deviation_title, default_deviation_action, default_severity, measurement_type, bank_item_id)
  select p_org, i.template_id, i.sort_order + case b.code when 'BA-34' then 2 else 4 end, i.section, b.text, b.regulation_ref,
         nullif(concat_ws(E'\n', b.guidance, 'Vurderes mot: ' || b.criterion), ''),
         b.default_deviation_title, b.default_deviation_action, b.default_severity, b.measurement_type, b.id
    from public.checklist_items i
    join public.checklist_templates t on t.id = i.template_id and t.deleted_at is null
    join public.checkpoint_bank b18 on b18.id = i.bank_item_id and b18.code = 'BA-18'
    join public.checkpoint_bank b on b.org_id = p_org and b.code in ('BA-34', 'BA-35') and b.deleted_at is null and b.status <> 'utgatt'
   where i.org_id = p_org and i.deleted_at is null
     and not exists (select 1 from public.checklist_items x where x.template_id = i.template_id and x.bank_item_id = b.id);

  update public.checklist_items i
     set text = 'Er detektorene uten tildekking, skade og tilsmussing?',
         default_deviation_title = case when i.default_deviation_title = c_dev then 'Detektor tildekket eller skadet' else i.default_deviation_title end,
         default_deviation_action = case when i.default_deviation_action = c_act then 'Fjerne tildekking eller skifte detektoren' else i.default_deviation_action end,
         updated_at = now(), client_updated_at = clock_timestamp()
    from public.checkpoint_bank b
   where b.id = i.bank_item_id and b.code = 'BA-18' and i.org_id = p_org and i.text = c_text and i.deleted_at is null;
end;
$$;
revoke execute on function public.seed_detektor_plassering_50(uuid) from public, anon, authenticated;

select public.seed_detektor_plassering_50(id) from public.organizations;

create or replace function public.ik_seed_detektor_plassering_50_new_org()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public.seed_detektor_plassering_50(new.id);
  return null;
end;
$$;
drop trigger if exists ik_51_seed_detektor_plassering on public.organizations;
create trigger ik_51_seed_detektor_plassering after insert on public.organizations
  for each row execute function public.ik_seed_detektor_plassering_50_new_org();

-- Viser resultatet: punktene om detektorer og meldere i malene
select t.name as liste, i.sort_order, i.text as sjekkpunkt, i.default_deviation_action as tiltak
  from public.checklist_items i
  join public.checklist_templates t on t.id = i.template_id and t.deleted_at is null
  join public.checkpoint_bank b on b.id = i.bank_item_id and b.code in ('BA-17', 'BA-18', 'BA-34', 'BA-35', 'BA-19', 'BA-20')
 where i.deleted_at is null
 order by 1, 2;
