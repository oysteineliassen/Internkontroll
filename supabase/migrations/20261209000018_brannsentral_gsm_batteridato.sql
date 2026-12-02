-- =============================================================================
-- Vedlegg «Brannalarmsentral»: nye felt
--  - «GSM-nummer» rett etter «Alarmsender»
--  - «Batteridato» (dato) rett etter «Antall batterier»
-- Legges inn i malen (alle organisasjoner, også nye) og i skjemaene på kontroller
-- som ikke er fullført, så feltene følger med videre (nye kontroller kopierer
-- skjemaet fra forrige kontroll). Felt som allerede finnes (samme nøkkel) røres ikke.
-- Fullførte kontroller endres ikke.
-- =============================================================================

-- Sett inn et felt etter feltet med nøkkel p_after (sist hvis det ikke finnes), hvis nøkkelen mangler.
create or replace function public.ik_form_add_field(p_def jsonb, p_after text, p_field jsonb)
returns jsonb language plpgsql immutable as $$
declare
  v_fields jsonb := coalesce(p_def->'fields', '[]'::jsonb);
  v_out    jsonb := '[]'::jsonb;
  v_added  boolean := false;
  f        jsonb;
begin
  if exists (select 1 from jsonb_array_elements(v_fields) e where e->>'key' = p_field->>'key') then
    return p_def;
  end if;
  for f in select value from jsonb_array_elements(v_fields) loop
    v_out := v_out || jsonb_build_array(f);
    if not v_added and f->>'key' = p_after then
      v_out := v_out || jsonb_build_array(p_field);
      v_added := true;
    end if;
  end loop;
  if not v_added then
    -- Ankeret finnes ikke (malen er endret): legg feltet før «Kommentar», ellers sist
    if exists (select 1 from jsonb_array_elements(v_out) e where e->>'key' = 'kommentar') then
      select coalesce(jsonb_agg(x order by o), '[]'::jsonb) into v_out from (
        select e as x, case when e->>'key' = 'kommentar' then 2 else 1 end * 100000 + i as o
          from jsonb_array_elements(v_out) with ordinality t(e, i)
        union all select p_field, 199999) s;
    else
      v_out := v_out || jsonb_build_array(p_field);
    end if;
  end if;
  return jsonb_set(coalesce(p_def, '{}'::jsonb), '{fields}', v_out);
end;
$$;

create or replace function public.ik_brannsentral_fields(p_def jsonb)
returns jsonb language sql immutable as $$
  select public.ik_form_add_field(
           public.ik_form_add_field(p_def, 'alarmsender', '{"key": "alarmsender_gsm", "label": "GSM-nummer", "type": "text"}'::jsonb),
           'antall_batteri', '{"key": "batteridato", "label": "Batteridato", "type": "date"}'::jsonb);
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

-- Nye organisasjoner: startmalene får feltene (kjører etter ik_40_seed_forms)
create or replace function public.ik_seed_new_org_brannsentral()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  update public.form_templates
     set definition = public.ik_brannsentral_fields(definition)
   where org_id = new.id and name = 'Brannalarmsentral' and kind = 'fields';
  return null;
end;
$$;

drop trigger if exists ik_41_seed_forms_brannsentral on public.organizations;
create trigger ik_41_seed_forms_brannsentral after insert on public.organizations
  for each row execute function public.ik_seed_new_org_brannsentral();
