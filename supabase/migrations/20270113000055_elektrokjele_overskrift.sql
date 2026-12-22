-- =============================================================================
-- 55: Første overskrift i vedlegget «Elektrokjele» er «Elektrokjele», ikke bare «Kjel».
--  * Malen, og vedlegg på kontroller som ikke er fullført. Bare overskriften endres, og bare når den er urørt.
--  * client_updated_at røres ikke på vedleggene, så det som er ført inn på en telefon, men ikke synket, vinner.
-- Fullførte kontroller endres ikke. Kan kjøres flere ganger.
-- =============================================================================
create or replace function public.ik_kjel_overskrift_55(p_def jsonb)
returns jsonb language sql immutable set search_path = public as $$
  select jsonb_set(p_def, '{fields}', (
    select jsonb_agg(case when f.val->>'key' = 'h_kjel' and f.val->>'label' = 'Kjel' then jsonb_set(f.val, '{label}', '"Elektrokjele"') else f.val end order by f.ord)
      from jsonb_array_elements(p_def->'fields') with ordinality f(val, ord)));
$$;

update public.form_templates
   set definition = public.ik_kjel_overskrift_55(definition), updated_at = now(), client_updated_at = clock_timestamp()
 where kind = 'fields' and definition->'fields' @> '[{"key": "h_kjel", "label": "Kjel"}]';

update public.inspection_forms f
   set definition = public.ik_kjel_overskrift_55(f.definition)
  from public.inspections i
 where i.id = f.inspection_id and i.status <> 'fullfort' and i.deleted_at is null and f.deleted_at is null
   and f.kind = 'fields' and f.definition->'fields' @> '[{"key": "h_kjel", "label": "Kjel"}]';

-- Nye organisasjoner: rettes rett etter at malen er lagt inn (ik_52_seed_elektrokjele)
create or replace function public.ik_kjel_overskrift_55_new_org()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  update public.form_templates set definition = public.ik_kjel_overskrift_55(definition)
   where org_id = new.id and kind = 'fields' and definition->'fields' @> '[{"key": "h_kjel", "label": "Kjel"}]';
  return null;
end;
$$;
revoke execute on function public.ik_kjel_overskrift_55_new_org() from public, anon, authenticated;
drop trigger if exists ik_54_kjel_overskrift on public.organizations;
create trigger ik_54_kjel_overskrift after insert on public.organizations
  for each row execute function public.ik_kjel_overskrift_55_new_org();

-- Viser resultatet: skal gi «Elektrokjele»
select name as mal, definition->'fields'->0->>'label' as forste_overskrift
  from public.form_templates where name = 'Elektrokjele' and deleted_at is null;
