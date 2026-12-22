-- =============================================================================
-- 51: Koblede armaturnavn byttes til navnet i armaturregisteret.
--  * «Skrives også som» på armaturen (luminaires.data.aliaser) settes med «Koble til» på nettsiden.
--  * Rader med et koblet navn får registerets navn og referansen (armatur_id). Batteri, lystype,
--    kryss og kommentarer endres ikke.
--  * Gjelder straks for nødlyslister i kontroller som ikke er fullført, og for lister som lagres
--    eller synkes senere. Fullførte kontroller røres aldri.
--  * client_updated_at røres ikke, så usynkede kryss på en telefon vinner alltid.
--  * Er samme navn koblet til flere armaturer, byttes det ikke.
-- Ingen navn er koblet fra før, så filen endrer ingen lister i seg selv. Kan kjøres flere ganger.
-- =============================================================================
create or replace function public.ik_norm_luminaire(p text)
returns text language sql immutable set search_path = public as $$
  select btrim(regexp_replace(lower(coalesce(p, '')), '[[:space:]_.,/()-]+', ' ', 'g'));
$$;

/** Samme navn som velgeren i appen: «Eltek UniLED Enkeltsidig (290057)». */
create or replace function public.ik_luminaire_label(l public.luminaires)
returns text language sql immutable set search_path = public as $$
  select concat_ws(' ', nullif(l.produsent, ''), nullif(l.modell, ''), case when lower(l.variant) = 'standard' then null else nullif(l.variant, '') end)
      || coalesce(' (' || nullif(case when lower(l.produsent) = 'autronica' then regexp_replace(l.artnr, '^116-', '') else l.artnr end, '') || ')', '');
$$;

create or replace function public.ik_rename_luminaires(p_org uuid, p_data jsonb)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_map jsonb;
  v_rows jsonb;
begin
  if p_data is null or jsonb_typeof(p_data->'rows') is distinct from 'array' then return p_data; end if;
  select jsonb_object_agg(x.navn, x.treff) into v_map from (
    select public.ik_norm_luminaire(a.navn) as navn, (jsonb_agg(jsonb_build_object('id', l.id, 'label', public.ik_luminaire_label(l))))->0 as treff
      from public.luminaires l
      cross join lateral jsonb_array_elements_text(case when jsonb_typeof(l.data->'aliaser') = 'array' then l.data->'aliaser' else '[]'::jsonb end) a(navn)
     where l.org_id = p_org and l.deleted_at is null and public.ik_norm_luminaire(a.navn) <> ''
     group by 1 having count(distinct l.id) = 1) x;
  if v_map is null then return p_data; end if;
  select jsonb_agg(case when m.t is null then r.val
           else jsonb_set(r.val, '{values}', (r.val->'values') || jsonb_build_object('armatur', m.t->>'label', 'armatur_id', m.t->>'id')) end order by r.ord)
    into v_rows
    from jsonb_array_elements(p_data->'rows') with ordinality r(val, ord)
    cross join lateral (select case when jsonb_typeof(r.val->'values') = 'object' and coalesce(r.val->'values'->>'armatur', '') <> ''
                                    then v_map->public.ik_norm_luminaire(r.val->'values'->>'armatur') end as t) m;
  if v_rows is null or v_rows = p_data->'rows' then return p_data; end if;
  return jsonb_set(p_data, '{rows}', v_rows);
end;
$$;
revoke execute on function public.ik_rename_luminaires(uuid, jsonb) from public, anon, authenticated;

create or replace function public.ik_forms_luminaire_names()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.kind = 'table' and new.deleted_at is null and new.data::text like '%"armatur"%'
     and exists (select 1 from public.inspections i where i.id = new.inspection_id and i.org_id = new.org_id and i.status <> 'fullfort') then
    new.data := public.ik_rename_luminaires(new.org_id, new.data);
  end if;
  return new;
end;
$$;
revoke execute on function public.ik_forms_luminaire_names() from public, anon, authenticated;
drop trigger if exists ik_20_luminaire_names on public.inspection_forms;
create trigger ik_20_luminaire_names before insert or update on public.inspection_forms
  for each row execute function public.ik_forms_luminaire_names();

create or replace function public.ik_luminaire_alias_changed()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if jsonb_typeof(new.data->'aliaser') = 'array' and jsonb_array_length(new.data->'aliaser') > 0 and new.deleted_at is null
     and (tg_op = 'INSERT' or new.data->'aliaser' is distinct from old.data->'aliaser') then
    update public.inspection_forms f
       set data = public.ik_rename_luminaires(f.org_id, f.data)
      from public.inspections i
     where i.id = f.inspection_id and i.status <> 'fullfort' and i.deleted_at is null
       and f.org_id = new.org_id and f.deleted_at is null and f.kind = 'table' and f.data::text like '%"armatur"%'
       and public.ik_rename_luminaires(f.org_id, f.data) is distinct from f.data;
  end if;
  return null;
end;
$$;
revoke execute on function public.ik_luminaire_alias_changed() from public, anon, authenticated;
drop trigger if exists ik_60_alias_changed on public.luminaires;
create trigger ik_60_alias_changed after insert or update on public.luminaires
  for each row execute function public.ik_luminaire_alias_changed();
