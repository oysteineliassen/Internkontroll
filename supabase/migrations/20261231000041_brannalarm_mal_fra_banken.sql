-- =============================================================================
-- 41: «Periodisk kontroll – brannalarmanlegg» bygges fra sjekkpunktbanken.
--  * checklist_items.bank_item_id: malpunktet kommer fra banken (kode, hake i «Legg til sjekkpunkt»).
--  * Nye bankpunkter (brannalarm) for det startmalen hadde og banken manglet, pluss noen
--    vanlige kontrollpunkter: BA-17 – BA-33. Egen tekst, status «kandidat» (til godkjenning).
--  * Målepunktene Nettspenning, Batterispenning, Ladespenning og Strømtrekk blir bankpunkter
--    BA-30 – BA-33 (samme tekst som før, så Målinger-fanen og kalkulatoren virker som før).
--    BA-12 (ladespenning som spørsmål) settes til utgått – erstattes av BA-32.
--  * Malen: startmalens punkter fjernes (myk sletting) og erstattes av bankpunktene i fast
--    rekkefølge. Punkter dere har lagt til selv i malen, blir stående (sist).
--    Aspirasjon, talevarsling og linjedetektor er ikke med (legges til ved behov). Sprinkler er med.
--  * Kontroller som allerede er startet, røres ikke.
-- =============================================================================

alter table public.checklist_items add column if not exists bank_item_id uuid references public.checkpoint_bank(id);

create or replace function public.seed_brannalarm_bank_41(p_org uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  insert into public.checkpoint_bank (org_id, code, fag, area, sort_order, text, applies_when, guidance, criterion, regulation_ref,
    default_deviation_title, default_deviation_action, default_severity, measurement_type, measurement_unit, limit_min, limit_max,
    keywords, origin, source, status)
  select p_org, v.code, 'brannalarm', v.area, v.ord, v.text, v.applies, v.guidance, v.criterion, v.ref,
         v.dev, v.act, v.sev, v.mtype, v.unit, v.lmin, v.lmax, v.kw, 'N', 'Avitell – startmal brannalarm (omskrevet)', 'kandidat'
  from (values
    ('BA-17', 'Detektorer og meldere', 1100, 'Gir detektorene alarm ved funksjonstest?', null::text,
     'Test med testgass, varme eller produsentens testmetode. Registrer antall testede. Detektorer som ikke gir alarm føres som avvik. Testdekningen følges i detektorlisten.',
     null::text, 'NS 3960', 'Detektor(er) gir ikke alarm ved funksjonstest', 'Skifte eller utbedre detektorene', 3::smallint, 'number', 'stk testet', null::numeric, null::numeric,
     'detektor røyk varme multi funksjonstest testgass'),
    ('BA-18', 'Detektorer og meldere', 1110, 'Er detektorene uten tildekking, skade, tilsmussing og feil plassering etter endringer i bygget?', null,
     null, null, 'NS 3960', 'Detektor tildekket, skadet eller feilplassert', 'Fjerne tildekking, skifte eller flytte detektoren', 2::smallint, 'none', null, null, null,
     'detektor tildekket skadet plassering ombygging'),
    ('BA-19', 'Detektorer og meldere', 1120, 'Gir de manuelle brannmelderne alarm ved funksjonstest?', null,
     'Registrer hvilke som er testet. Meldere som ikke gir alarm føres som avvik.', null, 'NS 3960', 'Manuell melder gir ikke alarm', 'Skifte eller utbedre melderen', 3::smallint, 'none', null, null, null,
     'manuell melder brannmelder knapp funksjonstest'),
    ('BA-20', 'Detektorer og meldere', 1130, 'Er de manuelle brannmelderne synlige, merket og fri for hindringer?', null,
     null, null, 'NS 3960', 'Manuell melder tildekket eller utilgjengelig', 'Fjerne hindring eller merke melderen', 2::smallint, 'none', null, null, null,
     'manuell melder synlig tilgjengelig skilt'),
    ('BA-21', 'Alarmorganer', 1140, 'Starter alarmorganene i alle varslingssoner ved brannalarm?', null,
     null, null, 'NS 3960', 'Alarmorgan starter ikke ved brannalarm', 'Feilsøke og utbedre alarmorganer', 3::smallint, 'none', null, null, null,
     'sirene klokke alarmorgan varsling soner'),
    ('BA-22', 'Alarmorganer', 1150, 'Gir alarmorganene tilstrekkelig lydnivå der personer skal varsles?', null,
     'Mål der nivået ventes å være lavest, med dører lukket.', 'Prosjektert krav. Typisk minst 65 dB(A), eller 5 dB over bakgrunnsstøyen (kvalitetssikres).',
     'NS 3960', 'For lavt lydnivå fra alarmorganer', 'Supplere eller flytte alarmorganer', 3::smallint, 'number', 'dB(A)', 65, null,
     'lydnivå db sirene alarmorgan hørbarhet'),
    ('BA-23', 'Alarmorganer', 1160, 'Virker de optiske varslerne der de er prosjektert?', 'Anlegg med optisk varsling (blitz)',
     null, null, 'NS 3960', 'Optisk varsler virker ikke', 'Skifte eller utbedre optisk varsler', 2::smallint, 'none', null, null, null,
     'blitz optisk varsler flash hørselshemmede'),
    ('BA-24', 'Sentral og deteksjon', 1170, 'Virker indikatorer, display og summer på sentralen (lampetest)?', null,
     null, null, 'NS 3960', 'Indikator, display eller summer på sentralen virker ikke', 'Utbedre betjeningspanelet', 2::smallint, 'none', null, null, null,
     'lampetest display summer indikator betjeningspanel'),
    ('BA-25', 'Sentral og deteksjon', 1180, 'Er alarmorganiseringen (forsinkelser, dag/natt, personalalarm) i samsvar med brannkonseptet og avtalt drift?', null,
     'Noter innstilte forsinkelser og når de gjelder.', 'Brannkonsept og avtale med eier.', 'NS 3960', 'Alarmorganisering avviker fra brannkonsept', 'Avklare med eier og justere programmeringen', 2::smallint, 'none', null, null, null,
     'alarmorganisering forsinkelse dag natt personalalarm'),
    ('BA-26', 'Sentral og deteksjon', 1190, 'Er nettilførselen til sentralen egen kurs, merket og sikret mot utilsiktet utkobling?', null,
     null, null, 'NS 3960', 'Nettilførsel til sentralen ikke merket eller sikret', 'Merke og sikre kursen', 2::smallint, 'none', null, null, null,
     'nettilførsel kurs sikring merking strøm'),
    ('BA-27', 'Sentral og deteksjon', 1200, 'Virker brannvesenets betjeningspanel, og er nøkkelsafen i orden?', 'Anlegg med BBP eller nøkkelsafe',
     'Kontroller nøkler og tilgang sammen med eier.', null, 'NS 3960', 'Feil på brannvesenets betjeningspanel eller nøkkelsafe', 'Utbedre panel eller nøkkelsafe', 2::smallint, 'none', null, null, null,
     'bbp betjeningspanel brannvesen nøkkelsafe'),
    ('BA-28', 'Dokumentasjon', 1210, 'Er kontrolljournalen ført og tilgjengelig ved sentralen?', null,
     null, null, 'NS 3960 / Forskrift om brannforebygging', 'Kontrolljournal ikke ført', 'Eier må føre kontrolljournal', 2::smallint, 'none', null, null, null,
     'kontrolljournal driftsjournal logg dokumentasjon'),
    ('BA-29', 'Nødstrøm', 1220, 'Er batteriene innenfor levetiden og merket med dato?', null,
     'Les dato på batteriene. Kapasiteten vurderes mot strømtrekket i Målinger.', 'Produsentens levetid for batteritypen.', 'NS 3960',
     'Batteriene er for gamle eller umerket', 'Skifte batterier', 2::smallint, 'none', null, null, null,
     'batteri alder levetid dato nødstrøm'),
    ('BA-30', 'Målinger', 1230, 'Nettspenning', null,
     'Måles på inntaket til sentralen. 230 V ±10 % (207–253 V).', null, 'NS 3960', 'Nettspenning til brannalarmsentral utenfor toleranse', 'Feilsøke tilførsel/kurs til sentralen', 2::smallint, 'number', 'V', 207, 253,
     'nettspenning 230 inntak'),
    ('BA-31', 'Målinger', 1240, 'Batterispenning', null,
     'Mål spenningen over hvert batteri (Batteri 1, Batteri 2 …) med nett frakoblet eller under belastning. Sammenlign med forrige måling og produsentens verdier.', null, 'NS 3960',
     'Batteri har for lav spenning', 'Skifte batterier', 2::smallint, 'number', 'V', null, null,
     'batterispenning batteri volt'),
    ('BA-32', 'Målinger', 1250, 'Ladespenning', null,
     'Måles over batteriene med nett tilkoblet. Typisk 13,6–13,8 V per 12 V-batteri (27,2–27,6 V for 24 V-system) – følg produsentens verdier.', null, 'NS 3960',
     'Ladespenning utenfor produsentens verdier', 'Justere eller skifte lader', 2::smallint, 'number', 'V', null, null,
     'ladespenning lader batteri'),
    ('BA-33', 'Målinger', 1260, 'Strømtrekk', null,
     'Strømtrekk i hvile (I1) og i alarm (I2). Kalkulatoren regner ut nødvendig batterikapasitet etter NS 3960.', null, 'NS 3960',
     'Batterikapasitet dekker ikke strømtrekket', 'Beregne nødstrøm på nytt og skifte til større batterier', 2::smallint, 'number', 'mA', null, null,
     'strømtrekk hvile alarm batterikapasitet kalkulator')
  ) as v(code, area, ord, text, applies, guidance, criterion, ref, dev, act, sev, mtype, unit, lmin, lmax, kw)
  where not exists (select 1 from public.checkpoint_bank b where b.org_id = p_org and b.code = v.code and b.deleted_at is null);

  -- BA-12 (spørsmål om ladespenning) erstattes av målepunktet BA-32
  update public.checkpoint_bank set status = 'utgatt', updated_at = now(), client_updated_at = clock_timestamp()
   where org_id = p_org and code = 'BA-12' and status in ('forslag', 'kandidat', 'verifiseres') and deleted_at is null;
end;
$$;
revoke execute on function public.seed_brannalarm_bank_41(uuid) from public, anon, authenticated;

/** Bygger «Periodisk kontroll – brannalarmanlegg» fra banken. Startmalens punkter erstattes; egne punkter beholdes. */
create or replace function public.rebuild_brannalarm_template_41(p_org uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  t record;
begin
  for t in select id from public.checklist_templates
            where org_id = p_org and name = 'Periodisk kontroll – brannalarmanlegg' and deleted_at is null
              and not exists (select 1 from public.checklist_items i where i.template_id = checklist_templates.id and i.bank_item_id is not null and i.deleted_at is null)
  loop
    -- Startmalens punkter (slik de står etter migrasjon 37) fjernes
    update public.checklist_items set deleted_at = now(), updated_at = now(), client_updated_at = clock_timestamp()
     where template_id = t.id and deleted_at is null and text in (
       'Er brannalarmsentralen uten feil eller utkoblinger, og er hendelsesloggen gjennomgått?',
       'Er kontrolljournal/driftsjournal ført og tilgjengelig?',
       'Er orienteringsplaner/branntegninger ved sentralen oppdatert?',
       'Virker utvalget av detektorer ved funksjonstest (røyk/varme/multi)?',
       'Er detektorene uten tildekking, skade eller feilplassering etter bygningsendringer?',
       'Virker manuelle brannmeldere ved funksjonstest, og er de godt synlige?',
       'Gir alarmorganene (sirener/blitz) tilstrekkelig lydnivå?',
       'Er overføring til alarmmottak/110-sentral testet og bekreftet?',
       'Fungerer styringene ved alarm (branndører, ventilasjon, heis, adgang)?',
       'Er spenning og alder på batteri/nødstrøm i orden?',
       'Nettspenning', 'Batterispenning', 'Ladespenning', 'Strømtrekk');

    -- Egne punkter dere har lagt til, flyttes bak de nye
    update public.checklist_items set sort_order = 2000 + sort_order, updated_at = now(), client_updated_at = clock_timestamp()
     where template_id = t.id and deleted_at is null and sort_order < 2000;

    insert into public.checklist_items (org_id, template_id, sort_order, section, text, regulation_ref, guidance,
      default_deviation_title, default_deviation_action, default_severity, measurement_type, measurement_unit, limit_min, limit_max, bank_item_id)
    select p_org, t.id, v.ord * 10, v.section, b.text, b.regulation_ref,
           nullif(concat_ws(E'\n', 'Gjelder: ' || b.applies_when, b.guidance, 'Vurderes mot: ' || b.criterion), ''),
           b.default_deviation_title, b.default_deviation_action, b.default_severity, b.measurement_type, b.measurement_unit, b.limit_min, b.limit_max, b.id
    from (values
      (1, 'Oppstart', 'FE-01'), (2, 'Oppstart', 'FE-02'), (3, 'Oppstart', 'FE-03'), (4, 'Oppstart', 'FE-04'),
      (5, 'Oppstart', 'FE-05'), (6, 'Oppstart', 'FE-06'), (7, 'Oppstart', 'FE-11'),
      (10, 'Dokumentasjon', 'BA-28'), (11, 'Dokumentasjon', 'BA-13'),
      (20, 'Sentral', 'BA-24'), (21, 'Sentral', 'BA-15'), (22, 'Sentral', 'BA-01'), (23, 'Sentral', 'BA-16'),
      (24, 'Sentral', 'BA-25'), (25, 'Sentral', 'BA-26'), (26, 'Sentral', 'BA-27'), (27, 'Sentral', 'BA-02'), (28, 'Sentral', 'BA-14'),
      (30, 'Overføring', 'BA-05'), (31, 'Overføring', 'BA-04'),
      (35, 'Sprinkler', 'BA-10'), (36, 'Sprinkler', 'BA-11'),
      (40, 'Detektorer og meldere', 'BA-17'), (41, 'Detektorer og meldere', 'BA-18'), (42, 'Detektorer og meldere', 'BA-19'), (43, 'Detektorer og meldere', 'BA-20'),
      (50, 'Alarmorganer', 'BA-21'), (51, 'Alarmorganer', 'BA-22'), (52, 'Alarmorganer', 'BA-23'),
      (60, 'Styringer', 'BS-13'), (61, 'Styringer', 'BS-14'),
      (70, 'Nødstrøm', 'BA-29'),
      (90, 'Målinger', 'BA-30'), (91, 'Målinger', 'BA-31'), (92, 'Målinger', 'BA-32'), (93, 'Målinger', 'BA-33'),
      (150, 'Avslutning', 'FE-07'), (151, 'Avslutning', 'FE-08'), (152, 'Avslutning', 'FE-09'),
      (153, 'Avslutning', 'FE-10'), (154, 'Avslutning', 'FE-12'), (155, 'Avslutning', 'FE-13')
    ) as v(ord, section, code)
    join public.checkpoint_bank b on b.org_id = p_org and b.code = v.code and b.deleted_at is null and b.status <> 'utgatt';

    update public.checklist_templates set updated_at = now(), client_updated_at = clock_timestamp() where id = t.id;
  end loop;
end;
$$;
revoke execute on function public.rebuild_brannalarm_template_41(uuid) from public, anon, authenticated;

select public.seed_brannalarm_bank_41(id) from public.organizations;
select public.rebuild_brannalarm_template_41(id) from public.organizations;

create or replace function public.ik_seed_brannalarm_bank_41_new_org()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public.seed_brannalarm_bank_41(new.id);
  return null;
end;
$$;
drop trigger if exists ik_48_seed_brannalarm_bank on public.organizations;
create trigger ik_48_seed_brannalarm_bank after insert on public.organizations
  for each row execute function public.ik_seed_brannalarm_bank_41_new_org();
