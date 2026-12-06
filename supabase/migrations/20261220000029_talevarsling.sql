-- =============================================================================
-- Talevarsling etter NS 3961:2024 (faget brannalarm):
--   * vedleggsmalene «Talevarslingssentral», «Høyttalerkurser» og «Lydmålinger»
--   * sjekklisten «Årlig kontroll – talevarsling (NS 3961)»
-- Egne formuleringer. Henvisningene peker til punkter i NS 3961:2024.
-- Vedleggene legges ikke til automatisk (ville ellers kommet på alle brannalarmkontroller);
-- velg dem under «Legg til vedlegg» på kontrollen.
-- MÅ KVALITETSSIKRES av fagansvarlig før bruk i reelle kontroller.
-- =============================================================================

create or replace function public.seed_talevarsling(p_org uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_tpl uuid;
begin
  insert into public.form_templates (org_id, name, kind, disciplines, auto_add, definition, sort_order)
  select p_org, v.name, v.kind, v.disciplines, v.auto_add, v.definition, v.sort_order
  from (values
      ('Talevarslingssentral', 'fields', '{brannalarm}'::text[], false, '{"fields": [{"key": "fabrikat", "label": "Fabrikat", "type": "text"}, {"key": "type", "label": "Sentraltype", "type": "text"}, {"key": "plassering", "label": "Plassering av sentral", "type": "text"}, {"key": "eget_skap", "label": "Eget skap for talevarsling/brannalarm", "type": "yesno"}, {"key": "en54_16", "label": "Sentral sertifisert etter EN 54-16", "type": "yesno"}, {"key": "antall_forsterkere", "label": "Antall forsterkere", "type": "text"}, {"key": "reserveforsterker", "label": "Reserveforsterker", "type": "select", "options": ["Ja", "Nei", "Ikke krav"]}, {"key": "antall_kurser", "label": "Antall høyttalerkurser", "type": "text"}, {"key": "kurslosning", "label": "Kursløsning", "type": "select", "options": ["Maks 20 høyttalere per kurs", "Kurs A + B", "Ringsløyfe", "Blandet"]}, {"key": "antall_hoyttalere", "label": "Antall høyttalere", "type": "text"}, {"key": "en54_24", "label": "Høyttalere sertifisert etter EN 54-24", "type": "select", "options": ["Ja", "Nei", "Installert før 2008"]}, {"key": "antall_mikrofoner", "label": "Antall kommandomikrofoner", "type": "text"}, {"key": "mikrofon_plassering", "label": "Plassering av kommandomikrofon", "type": "text"}, {"key": "mikrofon_sikring", "label": "Tilgang til mikrofon sikret med", "type": "select", "options": ["Nøkkel", "Kode", "Ikke sikret"]}, {"key": "alarmsoner", "label": "Antall alarmsoner", "type": "text"}, {"key": "pasoner", "label": "Antall PA-soner", "type": "text"}, {"key": "utendors", "label": "Utendørs høyttalere", "type": "select", "options": ["Nei", "Ja – egen kurs/PA-sone", "Ja – ikke egen kurs"]}, {"key": "sprak", "label": "Språk i talemeldingene", "type": "text"}, {"key": "batteritype", "label": "Batteritype", "type": "text"}, {"key": "batterikapasitet", "label": "Batterikapasitet", "type": "text"}, {"key": "batteridato", "label": "Batteridato", "type": "date"}, {"key": "sammenkobling", "label": "Sammenkobling med andre sentraler", "type": "select", "options": ["Ingen", "Innenfor samme brannseksjon", "Over flere brannseksjoner"]}, {"key": "kommentar", "label": "Kommentar", "type": "textarea"}]}'::jsonb, 180),
      ('Høyttalerkurser', 'table', '{brannalarm}'::text[], false, '{"columns": [{"key": "kurs", "label": "Kurs nr", "type": "text"}, {"key": "sone", "label": "Sone", "type": "text"}, {"key": "omrade", "label": "Etg/område", "type": "text"}, {"key": "antall", "label": "Ant. høyttalere", "type": "number"}, {"key": "belastning", "label": "Belastning (W)", "type": "number"}, {"key": "ab", "label": "A/B", "type": "select", "options": ["–", "A", "B"]}, {"key": "testet", "label": "Testet", "type": "yesno"}, {"key": "kommentar", "label": "Kommentar", "type": "text"}]}'::jsonb, 190),
      ('Lydmålinger', 'table', '{brannalarm}'::text[], false, '{"columns": [{"key": "punkt", "label": "Målepunkt", "type": "text"}, {"key": "rom", "label": "Rom", "type": "text"}, {"key": "omrade", "label": "Område", "type": "select", "options": ["Primær", "Sekundær"]}, {"key": "sover", "label": "Sover", "type": "yesno"}, {"key": "stoy", "label": "Bakgrunnsstøy dB(A)", "type": "number"}, {"key": "lydtrykk", "label": "Lydtrykk dB(A)", "type": "number"}, {"key": "sti", "label": "STI", "type": "number"}, {"key": "ok", "label": "OK", "type": "yesno"}, {"key": "kommentar", "label": "Kommentar", "type": "text"}]}'::jsonb, 200)
    ) as v(name, kind, disciplines, auto_add, definition, sort_order)
  where not exists (select 1 from public.form_templates t where t.org_id = p_org and t.name = v.name and t.deleted_at is null);

  if not exists (select 1 from public.checklist_templates where org_id = p_org and name = 'Årlig kontroll – talevarsling (NS 3961)' and deleted_at is null) then
    insert into public.checklist_templates (org_id, discipline, name, description)
    values (p_org, 'brannalarm', 'Årlig kontroll – talevarsling (NS 3961)',
      'Årlig kontroll av talevarslingsanlegg som er alarmorgan for brannalarmanlegget (NS 3961:2024). Bruk sammen med vedleggene Talevarslingssentral, Høyttalerkurser og Lydmålinger.')
    returning id into v_tpl;
    insert into public.checklist_items (org_id, template_id, sort_order, section, text, regulation_ref, guidance,
      default_deviation_title, default_deviation_action, default_severity, measurement_type, measurement_unit, limit_min, limit_max)
    select p_org, v_tpl, v.* from (values
      (10, 'Dokumentasjon og ansvar', 'Plan for alarmorganisering finnes og stemmer med det som er installert', 'NS 3961 5.1 · 10', null, 'Plan for alarmorganisering mangler eller stemmer ikke med anlegget', 'Utarbeid/oppdater plan for alarmorganisering', 2, 'none', null, null, null),
      (20, 'Dokumentasjon og ansvar', 'Kontrolljournalen er felles med brannalarm, oppdatert og har navn på ansvarlige', 'NS 3961 9.2 · 9.4', null, 'Kontrolljournal for talevarsling mangler eller er ikke oppdatert', 'Før hendelser og ansvarlige i felles kontrolljournal', 1, 'none', null, null, null),
      (30, 'Dokumentasjon og ansvar', 'Dokumentasjon foreligger: kursoversikt, tegninger med høyttalere, programmering, idriftsettelse og brukermanual', 'NS 3961 10 tab. 2', null, 'Dokumentasjon for talevarslingsanlegget er mangelfull', 'Fremskaff manglende dokumentasjon', 1, 'none', null, null, null),
      (40, 'Dokumentasjon og ansvar', 'Bygningsendringer siden forrige kontroll er vurdert, og dokumentasjonen er oppdatert', 'NS 3961 9.2', 'Spør eier om ombygging, nye rom eller endret bruk.', 'Endringer i bygget er ikke vurdert for talevarsling', 'Vurder endringene og oppdater talevarsling og dokumentasjon', 2, 'none', null, null, null),
      (50, 'Dokumentasjon og ansvar', 'Egenkontroll er utført, og ansatte har fått opplæring i bruk av kommandomikrofonen', 'NS 3961 9.2 · 9.3', null, 'Egenkontroll eller opplæring er ikke dokumentert', 'Gjennomfør og dokumenter egenkontroll og opplæring', 1, 'none', null, null, null),
      (60, 'Sentral og kraftforsyning', 'Sentralen står i eget skap, er lett å betjene, har god ventilasjon og er fastmontert', 'NS 3961 5.3.1', null, 'Sentralutstyr er feil plassert eller montert', 'Flytt/sikre sentralutstyret', 1, 'none', null, null, null),
      (70, 'Sentral og kraftforsyning', 'Ingen feil vises på talevarslingssentralen eller brannsentralen', 'NS 3961 6.10', null, 'Feil på talevarslingsanlegget', 'Feilsøk og utbedre', 2, 'none', null, null, null),
      (80, 'Sentral og kraftforsyning', 'Feil på talevarslingen kommer fram som feil på brannsentralen – feil på PA-delen gjør det ikke', 'NS 3961 5.3.1 · 6.10', null, 'Feil på talevarsling overføres ikke riktig til brannsentralen', 'Rett opp feiloverføringen mellom sentralene', 2, 'none', null, null, null),
      (90, 'Sentral og kraftforsyning', 'Grensesnittet mot brannsentralen er overvåket (bryt forbindelsen – feil skal komme fram)', 'NS 3961 5.3.1', null, 'Grensesnittet mot brannsentralen er ikke overvåket', 'Etabler overvåket grensesnitt', 2, 'none', null, null, null),
      (100, 'Sentral og kraftforsyning', 'Batteriene er i orden: alder, spenning og test på batteridrift', 'NS 3961 5.3.2 · NS 3960', 'Før batterispenning ved målt verdi.', 'Batterier for talevarsling er ikke i orden', 'Skift batterier', 2, 'number', 'V', null, null),
      (110, 'Sentral og kraftforsyning', 'Reserveforsterker kobler inn automatisk der det kreves (over 250 høyttalere per sentral)', 'NS 3961 6.8', 'Ikke krav der kurs A og B drives av hver sin forsterker.', 'Reserveforsterker mangler eller kobler ikke inn', 'Monter/rett reserveforsterker', 2, 'none', null, null, null),
      (120, 'Høyttalere og kurser', 'Høyttalerkursene er overvåket (frakoble siste høyttaler – feil skal komme fram)', 'NS 3961 5.3.4 · 6.7', null, 'Høyttalerkurs er ikke overvåket', 'Rett overvåkingen av høyttalerkursen', 3, 'none', null, null, null),
      (130, 'Høyttalere og kurser', 'Kursene følger én av tre løsninger: maks 20 høyttalere, A+B uten felles kabel, eller ringsløyfe', 'NS 3961 6.7', null, 'Høyttalerkurs følger ikke tillatt utforming', 'Del opp kursen eller bygg om til A+B/ringsløyfe', 2, 'none', null, null, null),
      (140, 'Høyttalere og kurser', 'Høyttalerne er hele, ikke tildekket og merket med kurs og nummer', 'NS 3961 7.4 · 9.2', null, 'Høyttaler skadet, tildekket eller umerket', 'Skift, frigjør eller merk høyttaleren', 1, 'none', null, null, null),
      (150, 'Høyttalere og kurser', 'Kabler og koblingsbokser er merket, og kablene til høyttalerkursene er funksjonssikre', 'NS 3961 7.2 · 7.4', 'Brannsikker kabel, innstøpt rør eller sprinklet område.', 'Kabler mangler merking eller funksjonssikker utførelse', 'Merk kabler / legg funksjonssikker kabel', 2, 'none', null, null, null),
      (160, 'Høyttalere og kurser', 'Utendørs høyttalere ligger på egen kurs og egen PA-sone', 'NS 3961 6.2', null, 'Utendørs høyttalere ligger ikke på egen kurs', 'Legg utendørs høyttalere på egen kurs og PA-sone', 1, 'none', null, null, null),
      (170, 'Funksjon og meldinger', 'Utløst detektor ga evakueringsmelding i riktig sone', 'NS 3961 9.3', 'Noter hvilken detektor som ble brukt.', 'Evakueringsmelding kommer ikke i riktig sone', 'Rett programmeringen av styringene', 3, 'none', null, null, null),
      (180, 'Funksjon og meldinger', 'Meldingen starter med 3×3-tonen, talen er under 15 sek per språk, og tonen gjentas minst hvert 30. sek', 'NS 3961 6.11', null, 'Talemeldingen har feil oppbygging', 'Juster meldingen og tonen', 2, 'none', null, null, null),
      (190, 'Funksjon og meldinger', 'Meldingen er på norsk (maks 3 språk), er tydelig, stemmer med alarmorganiseringen og bruker ikke ordet «falsk alarm»', 'NS 3961 6.11', null, 'Innholdet i talemeldingen er ikke i orden', 'Spill inn meldingen på nytt', 2, 'none', null, null, null),
      (200, 'Funksjon og meldinger', 'Kommandomikrofonen står ved brannvesenets angrepspunkt, er sikret, testet og overstyrer alle andre meldinger', 'NS 3961 5.3.5 · 9.3', null, 'Kommandomikrofon mangler, er usikret eller virker ikke', 'Monter, sikre eller reparer kommandomikrofonen', 3, 'none', null, null, null),
      (210, 'Funksjon og meldinger', 'PA og bakgrunnsmusikk dempes eller slås av ved alarm og ved batteridrift', 'NS 3961 5.3.5', null, 'PA/musikk dempes ikke ved alarm', 'Rett prioriteten i sentralen', 2, 'none', null, null, null),
      (220, 'Funksjon og meldinger', '«Faren over» og testmelding virker', 'NS 3961 6.11', null, '«Faren over» eller testmelding virker ikke', 'Legg inn/rett meldingene', 1, 'none', null, null, null),
      (230, 'Funksjon og meldinger', 'Ingen andre lydgivere i samme rom som talevarslingen, og meldingene høres ikke over til feil soner', 'NS 3961 6.2', null, 'Konflikt mellom alarmorganer eller overhøring mellom soner', 'Fjern andre lydgivere / juster sonene', 2, 'none', null, null, null),
      (240, 'Funksjon og meldinger', 'Sammenkoblede sentraler gir lik og samtidig varsling der det er krav', 'NS 3961 6.9', 'Bare der flere sentraler er koblet sammen.', 'Sammenkoblede sentraler gir ikke lik varsling', 'Rett sammenkoblingen', 2, 'none', null, null, null),
      (250, 'Lyd og taletydelighet', 'Lydtrykk minst 65 dB(A), minst 75 dB(A) der folk sover, og aldri over 110 dB(A)', 'NS 3961 6.3.2', 'Før laveste målte verdi. Flere punkter føres i vedlegget «Lydmålinger».', 'For lavt eller for høyt lydtrykk', 'Juster effekt eller supplere med høyttalere', 2, 'number', 'dB(A)', 65, 110),
      (260, 'Lyd og taletydelighet', 'Lyden ligger minst 9 dB over bakgrunnsstøyen (sekundærområder: tonen 6 dB over og minst 55 dB(A))', 'NS 3961 6.3', 'Før laveste målte differanse.', 'For liten avstand til bakgrunnsstøy', 'Øk lydtrykket eller supplere med høyttalere', 2, 'number', 'dB', 6, null),
      (270, 'Lyd og taletydelighet', 'Talen oppfattes tydelig. Ved tvil måles STI: minst 0,50, og ingen steder under 0,45', 'NS 3961 6.3.2 · tillegg A', 'Før laveste målte STI.', 'For dårlig taletydelighet', 'Juster høyttalerplassering/nivå eller romakustikk', 2, 'number', 'STI', 0.45, null)
    ) as v(sort_order, section, text, regulation_ref, guidance, default_deviation_title, default_deviation_action,
           default_severity, measurement_type, measurement_unit, limit_min, limit_max);
  end if;
end;
$$;
revoke execute on function public.seed_talevarsling(uuid) from public, anon, authenticated;

select public.seed_talevarsling(id) from public.organizations;

create or replace function public.ik_seed_talevarsling_new_org()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public.seed_talevarsling(new.id);
  return null;
end;
$$;
drop trigger if exists ik_42_seed_talevarsling on public.organizations;
create trigger ik_42_seed_talevarsling after insert on public.organizations
  for each row execute function public.ik_seed_talevarsling_new_org();
