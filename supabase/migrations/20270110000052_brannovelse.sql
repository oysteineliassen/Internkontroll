-- =============================================================================
-- 52: Vedlegget «Brannøvelse» får 19 punkter om selve øvelsen: varsling, gjennomføring,
--     teknisk utstyr, evakueringstid og evaluering. Evakueringstid er et tekstfelt, resten Ja/Nei.
--  * Malen byttes bare hvis punktene er de opprinnelige seks. Er malen endret, står den urørt.
--  * Vedlegg uten svar på kontroller som ikke er fullført, får de nye punktene. client_updated_at
--    røres ikke der, så usynkede svar på en telefon vinner. Vedlegg med svar endres aldri.
-- Kan kjøres flere ganger.
-- =============================================================================
create or replace function public.ik_brannovelse_items()
returns jsonb language sql immutable set search_path = public as $$
  select '[
    {"key": "brannvesen_varslet", "text": "Fikk brannvesenet beskjed før øvelsen, og fungerer alarmoverføringen?"},
    {"key": "ansatte_varslet", "text": "Visste de ansatte om øvelsen på forhånd?"},
    {"key": "royk_markor", "text": "Ble røykmaskin, markører eller lignende brukt?"},
    {"key": "realistisk", "text": "Opplevdes øvelsen som realistisk?"},
    {"key": "alle_deltok", "text": "Deltok alle i øvelsen?"},
    {"key": "deltakerliste", "text": "Er det laget deltakerliste?"},
    {"key": "klokker_hort", "text": "Kunne brannklokkene høres i hele bygget med dørene lukket?"},
    {"key": "utstyr_av", "text": "Finnes det en oversikt over utstyr som skal slås av eller lukkes ved brannalarm?"},
    {"key": "dorer_romning", "text": "Ble dører og vinduer lukket, og var rømningsveiene fri for hindringer?"},
    {"key": "teknisk", "text": "Fungerte dørmagneter, nødlys, røykluker og lignende som de skulle?"},
    {"key": "opplaering", "text": "Får nyansatte og vikarer opplæring i brannvern, branninstruks og hva de skal gjøre ved brann?"},
    {"key": "instrukser", "text": "Er nødvendige branninstrukser på plass?"},
    {"key": "moteplass", "text": "Er det fast møteplass der alle telles og status meldes?"},
    {"key": "rapportering", "text": "Fungerte meldingen av status på møteplassen?"},
    {"key": "evakueringstid", "text": "Evakueringstid", "type": "text"},
    {"key": "evaluert", "text": "Ble øvelsen gjennomgått og evaluert etterpå?"},
    {"key": "rapport", "text": "Skrives det rapport fra øvelsen?"},
    {"key": "informert", "text": "Er alle ansatte informert om resultatet av evalueringen?"},
    {"key": "utbedring", "text": "Blir feil og mangler fra øvelsen utbedret?"}
  ]'::jsonb;
$$;

create or replace function public.ik_brannovelse_gamle_items()
returns jsonb language sql immutable set search_path = public as $$
  select '[{"key": "ovelse_12mnd", "text": "Er det gjennomført brannøvelse de siste 12 månedene?"}, {"key": "instruks", "text": "Er branninstruks og orienteringsplan oppslått?"}, {"key": "romningsveier", "text": "Er rømningsveier frie og godt merket?"}, {"key": "alarmorg", "text": "Kjenner ansatte/beboere til alarmorganiseringen?"}, {"key": "moteplass", "text": "Er møteplass kjent og merket?"}, {"key": "slokkeutstyr", "text": "Er slokkeutstyr tilgjengelig og kjent?"}]'::jsonb;
$$;

update public.form_templates
   set definition = jsonb_set(definition, '{items}', public.ik_brannovelse_items()), updated_at = now(), client_updated_at = clock_timestamp()
 where name = 'Brannøvelse' and kind = 'checklist' and deleted_at is null
   and definition->'items' = public.ik_brannovelse_gamle_items();

update public.inspection_forms f
   set definition = jsonb_set(f.definition, '{items}', public.ik_brannovelse_items())
  from public.inspections i
 where i.id = f.inspection_id and i.status <> 'fullfort' and i.deleted_at is null
   and f.kind = 'checklist' and f.deleted_at is null
   and f.definition->'items' = public.ik_brannovelse_gamle_items()
   and not jsonb_path_exists(coalesce(f.data, '{}'::jsonb), '$.answers.* ? (@.answer != null || @.comment != "")');

-- Nye organisasjoner: byttes rett etter at standardmalene er lagt inn (ik_40_seed_forms)
create or replace function public.ik_seed_brannovelse_new_org()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  update public.form_templates set definition = jsonb_set(definition, '{items}', public.ik_brannovelse_items())
   where org_id = new.id and name = 'Brannøvelse' and definition->'items' = public.ik_brannovelse_gamle_items();
  return null;
end;
$$;
revoke execute on function public.ik_seed_brannovelse_new_org() from public, anon, authenticated;
drop trigger if exists ik_46_seed_brannovelse on public.organizations;
create trigger ik_46_seed_brannovelse after insert on public.organizations
  for each row execute function public.ik_seed_brannovelse_new_org();
