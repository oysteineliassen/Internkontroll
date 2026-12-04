-- =============================================================================
-- «Anlegget kontrolleres iht.»: feltet heter «Forskrift/standard» og er ikke forhåndsutfylt
-- (det finnes flere standarder; NS 3960:2019 er bare den siste).
--  - Malen og skjemaene: feltet får nytt navn og mister standardverdien.
--  - Skjema på kontroller som ikke er fullført: verdien «NS 3960:2019» som migrasjon 25 fylte inn,
--    fjernes (feltet står tomt til kontrolløren fyller det ut).
--  - Nye organisasjoner får feltet uten standardverdi.
-- =============================================================================

create or replace function public.ik_forskrift_standard(p_def jsonb)
returns jsonb language sql immutable as $$
  select case when p_def ? 'fields' then jsonb_set(p_def, '{fields}', (
    select coalesce(jsonb_agg(case when e->>'key' = 'forskrift_norm'
                                   then (e - 'default') || '{"label": "Forskrift/standard"}'::jsonb else e end order by i), '[]'::jsonb)
      from jsonb_array_elements(p_def->'fields') with ordinality t(e, i)))
  else p_def end;
$$;

-- Felles funksjon for brannsentral-feltene (brukes også for nye organisasjoner)
create or replace function public.ik_brannsentral_fields(p_def jsonb)
returns jsonb language sql immutable as $$
  select public.ik_forskrift_standard(public.ik_brannalarm_grunnlag(
           public.ik_form_add_field(
             public.ik_form_add_field(
               public.ik_form_add_field(p_def, 'alarmsender', '{"key": "alarmsender_gsm", "label": "GSM-nummer", "type": "text"}'::jsonb),
               'antall_batteri', '{"key": "batteridato", "label": "Batteridato", "type": "date"}'::jsonb),
             'alarmsender_plassering', '{"key": "alarmmottaker", "label": "Alarmmottaker", "type": "text"}'::jsonb)));
$$;

update public.form_templates
   set definition = public.ik_forskrift_standard(definition), client_updated_at = clock_timestamp()
 where kind = 'fields' and deleted_at is null
   and definition is distinct from public.ik_forskrift_standard(definition);

update public.inspection_forms f
   set definition = public.ik_forskrift_standard(f.definition),
       data = case when f.data->'values'->>'forskrift_norm' = 'NS 3960:2019'
                   then jsonb_set(f.data, '{values}', (f.data->'values') - 'forskrift_norm') else f.data end,
       client_updated_at = clock_timestamp()
  from public.inspections k
 where k.id = f.inspection_id and k.status <> 'fullfort'
   and f.kind = 'fields' and f.deleted_at is null
   and (f.definition is distinct from public.ik_forskrift_standard(f.definition)
        or f.data->'values'->>'forskrift_norm' = 'NS 3960:2019');
