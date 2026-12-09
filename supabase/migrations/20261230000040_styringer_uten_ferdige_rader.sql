-- =============================================================================
-- 40: «Styringer» uten ferdige rader. Styringene legges inn manuelt eller fra sentralfil.
--  * Malen mister preset_rows/preset_keys (alle org). Nye org får malen uten ferdige rader.
--  * Vedlegg «Styringer» på kontroller som ikke er fullført: ferdige rader som ikke er
--    brukt (bare navnet, ingen resultat, ingen andre verdier, ingen bilder) fjernes.
--    Rader som er fylt ut, og fullførte kontroller, røres ikke.
--  * «Utstyr» beholder sine ferdige rader.
-- =============================================================================

create or replace function public.seed_styringer_utstyr(p_org uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  -- Utstyr: legg til ferdige rader hvis malen ikke har det fra før
  update public.form_templates
     set definition = definition
       || jsonb_build_object('preset_keys', '["type"]'::jsonb)
       || jsonb_build_object('preset_rows', (
            select jsonb_agg(jsonb_build_object('type', t) order by o)
            from unnest(array[
              'Betjeningspanel', 'Brannvesenets betjeningspanel (BBP)', 'Brannvesenets nøkkelsafe', 'Alarmsender/overføring',
              'Strømforsyning', 'Sirener/klokker', 'Optiske varslere (blitz)', 'I/O-moduler', 'Aspirasjonsdetektor',
              'Linjedetektor', 'Trådløse enheter', 'Talevarsling'
            ]) with ordinality as x(t, o))),
         updated_at = now()
   where org_id = p_org and name = 'Utstyr' and kind = 'table' and deleted_at is null
     and not (definition ? 'preset_rows');

  -- Styringer: tom testliste
  insert into public.form_templates (org_id, name, kind, disciplines, auto_add, definition, sort_order)
  select p_org, 'Styringer', 'table', '{brannalarm}'::text[], true, jsonb_build_object(
      'columns', '[
        {"key": "styring", "label": "Styring", "type": "text"},
        {"key": "adresse", "label": "Adresse", "type": "text"},
        {"key": "utlost_av", "label": "Utløses av", "type": "text"},
        {"key": "kommentar", "label": "Kommentar", "type": "text"}
      ]'::jsonb,
      'status_label', 'Resultat',
      'status_labels', '{"ok": "OK", "avvik": "Feil", "ia": "Ikke testet"}'::jsonb,
      'status_after', 'utlost_av'),
    45
  where not exists (select 1 from public.form_templates t where t.org_id = p_org and t.name = 'Styringer' and t.deleted_at is null);
end;
$$;
revoke execute on function public.seed_styringer_utstyr(uuid) from public, anon, authenticated;

-- Malene
update public.form_templates
   set definition = definition - 'preset_rows' - 'preset_keys', updated_at = now(), client_updated_at = clock_timestamp()
 where name = 'Styringer' and kind = 'table' and definition ? 'preset_rows';

-- Vedlegg på kontroller som ikke er fullført: fjern ubrukte ferdige rader
with presets(name) as (
  select unnest(array[
    'Branndører/holdemagneter', 'Ventilasjon (stopp/røykspjeld)', 'Heis (nedkjøring)', 'Adgangskontroll (åpne dører)',
    'Rømningsdører (låsfri)', 'Røykluker/røykventilasjon', 'Porter', 'Stopp av lyd/musikk', 'Gass (avstenging)',
    'Talevarsling (start)', 'Sprinkler (signal inn)', 'Alarmoverføring'])
)
update public.inspection_forms f
   set definition = f.definition - 'preset_rows' - 'preset_keys',
       data = jsonb_set(coalesce(f.data, '{}'::jsonb), '{rows}', coalesce((
         select jsonb_agg(r order by o)
         from jsonb_array_elements(coalesce(f.data->'rows', '[]'::jsonb)) with ordinality as x(r, o)
         where not (
           coalesce(r->>'status', '') = ''
           and r->'values'->>'styring' in (select name from presets)
           and not exists (select 1 from jsonb_each_text(coalesce(r->'values', '{}'::jsonb)) v where v.key <> 'styring' and coalesce(v.value, '') <> '')
           and not exists (select 1 from public.attachments a where a.inspection_form_id = f.id and a.form_row_id = r->>'id' and a.deleted_at is null)
         )), '[]'::jsonb)),
       updated_at = now(), client_updated_at = clock_timestamp()
  from public.inspections i
 where i.id = f.inspection_id and i.status <> 'fullfort'
   and f.kind = 'table' and f.deleted_at is null
   and f.definition->'preset_keys' = '["styring"]'::jsonb;
