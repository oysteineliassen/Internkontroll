-- =============================================================================
-- 1) Vedlegg «Brannalarmsentral»: egen del «Anlegget kontrolleres iht.» med
--    Brannkonsept, Laget av, Dato, Gjelder for, Forskrift/norm (standard NS 3960:2019),
--    Brannalarmkategori og Byggets risikoklasse. Feltene kategori/risikoklasse flyttes inn
--    i delen (samme nøkler, så utfylte verdier beholdes). Skjemaverdier følger med til
--    neste kontroll, så delen fylles ut én gang og sjekkes deretter.
--    Felttypen «heading» er en mellomoverskrift; «default» fylles inn i nye skjema.
-- 2) Detektorlisten er til internt bruk (rotasjon i testingen) og er ikke med i
--    PDF-rapporten som standard. Gjelder kontroller som ikke er fullført.
-- =============================================================================

-- ---------------------------------------------------------------- 1) grunnlag
create or replace function public.ik_brannalarm_grunnlag(p_def jsonb)
returns jsonb language plpgsql immutable as $$
declare
  v_fields jsonb := coalesce(p_def->'fields', '[]'::jsonb);
  v_kat    jsonb;
  v_risk   jsonb;
  v_block  jsonb;
begin
  if exists (select 1 from jsonb_array_elements(v_fields) e where e->>'key' = 'grunnlag') then
    return p_def;
  end if;
  select e into v_kat  from jsonb_array_elements(v_fields) e where e->>'key' = 'kategori' limit 1;
  select e into v_risk from jsonb_array_elements(v_fields) e where e->>'key' = 'risikoklasse' limit 1;
  v_block := jsonb_build_array(
    '{"key": "grunnlag", "label": "Anlegget kontrolleres iht.", "type": "heading"}'::jsonb,
    '{"key": "brannkonsept", "label": "Brannkonsept", "type": "text"}'::jsonb,
    '{"key": "brannkonsept_laget_av", "label": "Laget av", "type": "text"}'::jsonb,
    '{"key": "brannkonsept_dato", "label": "Dato brannkonsept er laget", "type": "date"}'::jsonb,
    '{"key": "brannkonsept_gjelder", "label": "Gjelder for", "type": "text"}'::jsonb,
    '{"key": "forskrift_norm", "label": "Forskrift/norm", "type": "text", "default": "NS 3960:2019"}'::jsonb,
    coalesce(v_kat, '{}'::jsonb) || '{"key": "kategori", "label": "Brannalarmkategori"}'::jsonb
      || case when v_kat is null then '{"type": "text"}'::jsonb else '{}'::jsonb end,
    coalesce(v_risk, '{"key": "risikoklasse", "label": "Byggets risikoklasse", "type": "select", "options": ["Risikoklasse 1", "Risikoklasse 2", "Risikoklasse 3", "Risikoklasse 4", "Risikoklasse 5", "Risikoklasse 6"]}'::jsonb));
  select coalesce(jsonb_agg(e order by i), '[]'::jsonb) into v_fields
    from jsonb_array_elements(v_fields) with ordinality t(e, i)
   where e->>'key' not in ('kategori', 'risikoklasse');
  return jsonb_set(coalesce(p_def, '{}'::jsonb), '{fields}', v_fields || v_block);
end;
$$;

-- Felles funksjon for brannsentral-feltene (brukes også for nye organisasjoner)
create or replace function public.ik_brannsentral_fields(p_def jsonb)
returns jsonb language sql immutable as $$
  select public.ik_brannalarm_grunnlag(
           public.ik_form_add_field(
             public.ik_form_add_field(
               public.ik_form_add_field(p_def, 'alarmsender', '{"key": "alarmsender_gsm", "label": "GSM-nummer", "type": "text"}'::jsonb),
               'antall_batteri', '{"key": "batteridato", "label": "Batteridato", "type": "date"}'::jsonb),
             'alarmsender_plassering', '{"key": "alarmmottaker", "label": "Alarmmottaker", "type": "text"}'::jsonb));
$$;

update public.form_templates
   set definition = public.ik_brannsentral_fields(definition), client_updated_at = clock_timestamp()
 where name = 'Brannalarmsentral' and kind = 'fields' and deleted_at is null
   and definition is distinct from public.ik_brannsentral_fields(definition);

-- Skjema på kontroller som ikke er fullført: ny del, og standard forskrift/norm der den er tom
update public.inspection_forms f
   set definition = public.ik_brannsentral_fields(f.definition),
       data = jsonb_set(coalesce(f.data, '{}'::jsonb), '{values}',
                coalesce(f.data->'values', '{}'::jsonb)
                || case when coalesce(f.data->'values'->>'forskrift_norm', '') = ''
                        then '{"forskrift_norm": "NS 3960:2019"}'::jsonb else '{}'::jsonb end),
       client_updated_at = clock_timestamp()
  from public.inspections k
 where k.id = f.inspection_id and k.status <> 'fullfort'
   and f.title = 'Brannalarmsentral' and f.kind = 'fields' and f.deleted_at is null
   and f.definition is distinct from public.ik_brannsentral_fields(f.definition);

-- ---------------------------------------------------------------- 2) detektorliste ikke i PDF
update public.inspection_forms f
   set include_in_report = false, client_updated_at = clock_timestamp()
  from public.inspections k
 where k.id = f.inspection_id and k.status <> 'fullfort'
   and f.kind = 'detectors' and f.deleted_at is null and f.include_in_report;
