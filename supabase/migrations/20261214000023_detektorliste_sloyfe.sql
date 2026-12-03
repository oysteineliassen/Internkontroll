-- =============================================================================
-- Detektorliste: egen kolonne for sløyfe (først), og sone for seg.
-- Kolonner: Sløyfe, Adresse, Type, Sone, Plassering. Gjelder malene og alle detektorlister.
-- Lister som allerede er konvertert med felles «Sone/sløyfe»: verdier som «SAKRISTIET / Sløyfe 1»
-- deles i Sone = SAKRISTIET og Sløyfe = 1. Andre verdier blir stående under Sone.
-- =============================================================================

create or replace function public.ik_detector_definition()
returns jsonb language sql immutable as $$
  select '{"columns": [
    {"key": "sloyfe", "label": "Sløyfe", "type": "text"},
    {"key": "adresse", "label": "Adresse", "type": "text"},
    {"key": "type", "label": "Type", "type": "select", "options": ["Røyk", "Varme", "Multi", "Flamme", "Linjedetektor", "Aspirasjon", "Manuell melder", "Sirene/klokke", "Annet"]},
    {"key": "sone", "label": "Sone", "type": "text"},
    {"key": "plassering", "label": "Plassering", "type": "text"}]}'::jsonb;
$$;

update public.form_templates set definition = public.ik_detector_definition(), client_updated_at = clock_timestamp()
 where kind = 'detectors' and not coalesce(definition->'columns' @> '[{"key": "sloyfe"}]'::jsonb, false);
update public.inspection_forms set definition = public.ik_detector_definition(), client_updated_at = clock_timestamp()
 where kind = 'detectors' and not coalesce(definition->'columns' @> '[{"key": "sloyfe"}]'::jsonb, false);

-- Del «SONE / Sløyfe N» i to felt
update public.inspection_forms f
   set data = jsonb_set(f.data, '{rows}', coalesce((
         select jsonb_agg(case
           when (r->'values'->>'sloyfe') is null and (r->'values'->>'sone') ~* '^(.*?)\s*/\s*sl(ø|o)yfe\s*(\S+)\s*$'
           then jsonb_set(r, '{values}', (r->'values')
                  || jsonb_build_object('sone', nullif(trim(substring(r->'values'->>'sone' from '(?i)^(.*?)\s*/\s*sl[øo]yfe')), ''),
                                        'sloyfe', substring(r->'values'->>'sone' from '(?i)sl[øo]yfe\s*(\S+)\s*$')))
           else r end order by ord)
           from jsonb_array_elements(coalesce(f.data->'rows', '[]'::jsonb)) with ordinality t(r, ord)), '[]'::jsonb)),
       client_updated_at = clock_timestamp()
 where f.kind = 'detectors' and f.deleted_at is null
   and exists (select 1 from jsonb_array_elements(coalesce(f.data->'rows', '[]'::jsonb)) r
                where (r->'values'->>'sloyfe') is null and (r->'values'->>'sone') ~* '/\s*sl(ø|o)yfe');
