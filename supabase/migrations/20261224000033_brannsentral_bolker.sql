-- =============================================================================
-- Vedlegg «Brannalarmsentral» delt i bolker med overskrifter:
--   Sentral · Sløyfer og enheter · Strømforsyning · Alarmoverføring · Programvare · Øvrig
--   (+ «Anlegget kontrolleres iht.» som før).
-- Feltnøklene er de samme, så utfylte verdier beholdes. Nye felt: «Programvareversjon»
-- og «Kopi av konfigurasjon tatt». «Servicetelefon» fjernes (verdier som er fylt ut, blir liggende i data,
-- men vises ikke). Egne felt som admin har lagt til, havner under «Øvrig».
-- Gjelder malen, nye organisasjoner og skjema på kontroller som ikke er fullført.
-- =============================================================================

create or replace function public.ik_brannsentral_bolker(p_def jsonb)
returns jsonb language plpgsql immutable as $$
declare
  v_order jsonb := '[
    {"key": "h_sentral", "label": "Sentral", "type": "heading"}, "fabrikat", "sentraltype", "plassering",
    {"key": "h_omfang", "label": "Sløyfer og enheter", "type": "heading"}, "antall_sloyfer", "antall_klokkekurser", "antall_detektorer", "antall_manuelle",
    {"key": "h_strom", "label": "Strømforsyning", "type": "heading"}, "fordeling", "kurs", "batteritype", "batterikapasitet", "antall_batteri", "batteridato",
    {"key": "h_overforing", "label": "Alarmoverføring", "type": "heading"}, "alarmsender", "alarmsender_gsm", "alarmsender_plassering", "alarmmottaker",
    {"key": "h_programvare", "label": "Programvare", "type": "heading"},
      {"key": "programvareversjon", "label": "Programvareversjon", "type": "text"},
      {"key": "konfig_lagret", "label": "Kopi av konfigurasjon tatt", "type": "yesno"},
    {"key": "h_ovrig", "label": "Øvrig", "type": "heading"}, "styringer", "kommentar", "__resten",
    "grunnlag", "brannkonsept", "brannkonsept_laget_av", "brannkonsept_dato", "brannkonsept_gjelder", "forskrift_norm", "kategori", "risikoklasse"
  ]'::jsonb;
  v_fields jsonb := coalesce(p_def->'fields', '[]'::jsonb);
  v_known text[];
  v_out jsonb := '[]'::jsonb;
  v_item jsonb;
  v_f jsonb;
begin
  if not (p_def ? 'fields') or (exists (select 1 from jsonb_array_elements(v_fields) e where e->>'key' = 'h_sentral')
                                and not exists (select 1 from jsonb_array_elements(v_fields) e where e->>'key' = 'servicetelefon')) then
    return p_def;
  end if;
  select array_agg(case when jsonb_typeof(x) = 'string' then x #>> '{}' else x->>'key' end) into v_known
    from jsonb_array_elements(v_order) x;
  for v_item in select x from jsonb_array_elements(v_order) x loop
    if jsonb_typeof(v_item) = 'object' then
      -- Overskrift eller nytt felt (bruk eksisterende hvis det allerede finnes)
      select e into v_f from jsonb_array_elements(v_fields) e where e->>'key' = v_item->>'key' limit 1;
      v_out := v_out || jsonb_build_array(coalesce(v_f, v_item));
    elsif v_item #>> '{}' = '__resten' then
      -- Felt som ikke er en del av standardoppsettet (lagt til av admin), i opprinnelig rekkefølge
      v_out := v_out || coalesce((select jsonb_agg(e order by i) from jsonb_array_elements(v_fields) with ordinality t(e, i)
                                  where not (e->>'key' = any(v_known)) and e->>'key' <> 'servicetelefon'), '[]'::jsonb);
    else
      select e into v_f from jsonb_array_elements(v_fields) e where e->>'key' = v_item #>> '{}' limit 1;
      if v_f is not null then v_out := v_out || jsonb_build_array(v_f); end if;
    end if;
  end loop;
  return jsonb_set(p_def, '{fields}', v_out);
end;
$$;

-- Nye organisasjoner: bolkene kommer med fra start
create or replace function public.ik_brannsentral_fields(p_def jsonb)
returns jsonb language sql immutable as $$
  select public.ik_brannsentral_bolker(public.ik_forskrift_standard(public.ik_brannalarm_grunnlag(
           public.ik_form_add_field(
             public.ik_form_add_field(
               public.ik_form_add_field(p_def, 'alarmsender', '{"key": "alarmsender_gsm", "label": "GSM-nummer", "type": "text"}'::jsonb),
               'antall_batteri', '{"key": "batteridato", "label": "Batteridato", "type": "date"}'::jsonb),
             'alarmsender_plassering', '{"key": "alarmmottaker", "label": "Alarmmottaker", "type": "text"}'::jsonb))));
$$;

update public.form_templates
   set definition = public.ik_brannsentral_bolker(definition), client_updated_at = clock_timestamp()
 where name = 'Brannalarmsentral' and kind = 'fields' and deleted_at is null
   and definition is distinct from public.ik_brannsentral_bolker(definition);

update public.inspection_forms f
   set definition = public.ik_brannsentral_bolker(f.definition), client_updated_at = clock_timestamp()
  from public.inspections k
 where k.id = f.inspection_id and k.status <> 'fullfort'
   and f.title = 'Brannalarmsentral' and f.kind = 'fields' and f.deleted_at is null
   and f.definition is distinct from public.ik_brannsentral_bolker(f.definition);
