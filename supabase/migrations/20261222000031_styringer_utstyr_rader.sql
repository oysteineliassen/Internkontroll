-- =============================================================================
-- Vedlegg med ferdige rader (faget brannalarm):
--   * «Utstyr» får ferdige rader med vanlige utstyrstyper.
--   * Ny mal «Styringer»: testliste Styring | Adresse | Utløses av | Resultat | Kommentar.
--     Resultat bruker radstatus med egne navn: OK / Feil / Ikke testet.
-- Rader der bare de forhåndsutfylte kolonnene (preset_keys) har verdi, og som ikke har
-- resultat/status, regnes som «ikke relevant» og kommer ikke med i rapporten.
-- Endrer bare malene. Vedlegg som allerede ligger på kontroller, røres ikke.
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

  insert into public.form_templates (org_id, name, kind, disciplines, auto_add, definition, sort_order)
  select p_org, 'Styringer', 'table', '{brannalarm}'::text[], true, jsonb_build_object(
      'columns', '[
        {"key": "styring", "label": "Styring", "type": "text"},
        {"key": "adresse", "label": "Adresse", "type": "text"},
        {"key": "utlost_av", "label": "Utløses av", "type": "text"},
        {"key": "kommentar", "label": "Kommentar", "type": "text"}
      ]'::jsonb,
      'preset_keys', '["styring"]'::jsonb,
      'status_label', 'Resultat',
      'status_labels', '{"ok": "OK", "avvik": "Feil", "ia": "Ikke testet"}'::jsonb,
      'status_after', 'utlost_av',
      'preset_rows', (
        select jsonb_agg(jsonb_build_object('styring', t) order by o)
        from unnest(array[
          'Branndører/holdemagneter', 'Ventilasjon (stopp/røykspjeld)', 'Heis (nedkjøring)', 'Adgangskontroll (åpne dører)',
          'Rømningsdører (låsfri)', 'Røykluker/røykventilasjon', 'Porter', 'Stopp av lyd/musikk', 'Gass (avstenging)',
          'Talevarsling (start)', 'Sprinkler (signal inn)', 'Alarmoverføring'
        ]) with ordinality as x(t, o))),
    45
  where not exists (select 1 from public.form_templates t where t.org_id = p_org and t.name = 'Styringer' and t.deleted_at is null);
end;
$$;
revoke execute on function public.seed_styringer_utstyr(uuid) from public, anon, authenticated;

select public.seed_styringer_utstyr(id) from public.organizations;

create or replace function public.ik_seed_styringer_utstyr_new_org()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public.seed_styringer_utstyr(new.id);
  return null;
end;
$$;
drop trigger if exists ik_43_seed_styringer_utstyr on public.organizations;
create trigger ik_43_seed_styringer_utstyr after insert on public.organizations
  for each row execute function public.ik_seed_styringer_utstyr_new_org();
