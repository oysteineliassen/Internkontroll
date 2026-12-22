-- =============================================================================
-- 49: Batterikjemi på Eltek 10Y-armaturene, kontrollert mot databladene.
--  * Registeret: kortere batteritekst, og artikkelnummer på batteriet til ExiLED M.
--  * Nødlyslister i kontroller som ikke er fullført: den gamle teksten uten kjemi byttes ut.
-- Usynkede endringer på telefoner overskrives ikke (de vinner; kjør i så fall filen en gang til).
-- Endrer bare felt som fortsatt har den gamle teksten. Kan kjøres flere ganger.
-- =============================================================================
create or replace function public.fix_luminaire_batteries(p_org uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  with v(artnr, old_text, batteri, label) as (values
    ('138057.10', '1 t og 3 t: 3,2 V / 2 Ah, 8 t: 2 × 3,2 V / 2 Ah', '{"type": "LiFePO4", "tekst": "3,2 V / 2 Ah (8 t nøddrift: 2 stk)", "artnr": "290BAT.1"}'::jsonb, 'LiFePO4 3,2 V / 2 Ah (8 t nøddrift: 2 stk)'),
    ('138002.10', '1 t & 3 t: 3,2 V / 2 Ah, 3 t & 8 t: 2 × 3,2 V / 2 Ah (som skrevet i databladet)', '{"type": "LiFePO4", "tekst": "3,2 V / 2 Ah (3 t nøddrift: 1 eller 2 stk, 8 t: 2 stk)", "artnr": "290BAT.1"}'::jsonb, 'LiFePO4 3,2 V / 2 Ah (3 t nøddrift: 1 eller 2 stk, 8 t: 2 stk)'),
    ('138406.10', '4,8 V / 2 Ah', '{"type": "Litium-titanat (LTO)", "tekst": "4,8 V / 2 Ah", "artnr": "290BAT.4 (8 t: 290BAT.12 med adapter)"}'::jsonb, 'Litium-titanat (LTO) 4,8 V / 2 Ah'),
    ('138087.10', '6,4 V / 0,6 Ah', '{"type": "LiFePO4", "spenning_v": 6.4, "kapasitet_mah": 600, "artnr": "290BAT.3"}'::jsonb, 'LiFePO4 6,4 V 600 mAh (290BAT.3)'))
  update public.luminaires l
     set batteri = v.batteri, updated_at = now(), client_updated_at = clock_timestamp()
    from v
   where l.org_id = p_org and l.artnr = v.artnr and l.batteri->>'tekst' = v.old_text and l.deleted_at is null;

  with v(artnr, old_text, batteri, label) as (values
    ('138057.10', '1 t og 3 t: 3,2 V / 2 Ah, 8 t: 2 × 3,2 V / 2 Ah', '{"type": "LiFePO4", "tekst": "3,2 V / 2 Ah (8 t nøddrift: 2 stk)", "artnr": "290BAT.1"}'::jsonb, 'LiFePO4 3,2 V / 2 Ah (8 t nøddrift: 2 stk)'),
    ('138002.10', '1 t & 3 t: 3,2 V / 2 Ah, 3 t & 8 t: 2 × 3,2 V / 2 Ah (som skrevet i databladet)', '{"type": "LiFePO4", "tekst": "3,2 V / 2 Ah (3 t nøddrift: 1 eller 2 stk, 8 t: 2 stk)", "artnr": "290BAT.1"}'::jsonb, 'LiFePO4 3,2 V / 2 Ah (3 t nøddrift: 1 eller 2 stk, 8 t: 2 stk)'),
    ('138406.10', '4,8 V / 2 Ah', '{"type": "Litium-titanat (LTO)", "tekst": "4,8 V / 2 Ah", "artnr": "290BAT.4 (8 t: 290BAT.12 med adapter)"}'::jsonb, 'Litium-titanat (LTO) 4,8 V / 2 Ah'),
    ('138087.10', '6,4 V / 0,6 Ah', '{"type": "LiFePO4", "spenning_v": 6.4, "kapasitet_mah": 600, "artnr": "290BAT.3"}'::jsonb, 'LiFePO4 6,4 V 600 mAh (290BAT.3)')),
  ny as (
    select f.id, jsonb_agg(case when v.label is null then r.val else jsonb_set(r.val, '{values,batteri}', to_jsonb(v.label)) end order by r.ord) as rows,
           bool_or(v.label is not null) as endret
      from public.inspection_forms f
      join public.inspections i on i.id = f.inspection_id and i.status <> 'fullfort' and i.deleted_at is null
      cross join lateral jsonb_array_elements(case when jsonb_typeof(f.data->'rows') = 'array' then f.data->'rows' else '[]'::jsonb end) with ordinality r(val, ord)
      left join v on r.val->'values'->>'batteri' = v.old_text and r.val->'values'->>'armatur' like '%(' || v.artnr || ')%'
     where f.org_id = p_org and f.deleted_at is null and f.kind = 'table'
     group by f.id)
  -- client_updated_at røres ikke: kryss som ligger usynket på en telefon, skal alltid vinne.
  update public.inspection_forms f
     set data = jsonb_set(f.data, '{rows}', ny.rows)
    from ny
   where f.id = ny.id and ny.endret;
end;
$$;
revoke execute on function public.fix_luminaire_batteries(uuid) from public, anon, authenticated;

select public.fix_luminaire_batteries(id) from public.organizations;

create or replace function public.ik_fix_luminaire_batteries_new_org()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public.fix_luminaire_batteries(new.id);
  return null;
end;
$$;
drop trigger if exists ik_50_fix_luminaire_batteries on public.organizations;
create trigger ik_50_fix_luminaire_batteries after insert on public.organizations
  for each row execute function public.ik_fix_luminaire_batteries_new_org();
