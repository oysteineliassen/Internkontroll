-- =============================================================================
-- 41: Malene bygges fra sjekkpunktbanken: «Periodisk kontroll – brannalarmanlegg» og nødlys
--     (delt i «… (sentralisert)» og «… (desentralisert)», nye bankpunkter NL-28 – NL-30)
--     og «Periodisk kontroll – elektrisk anlegg» (nye bankpunkter EL-43, EL-44).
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

-- Fyller en mal fra banken: p_old = startmalens punkter som fjernes, p_items = [[rekkefølge, gruppe, kode], …].
-- Egne punkter i malen beholdes (sist). Hoppes over hvis malen allerede har bankpunkter.
create or replace function public.ik_template_from_bank_41(p_tpl uuid, p_old text[], p_items jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_org uuid;
begin
  select org_id into v_org from public.checklist_templates where id = p_tpl;
  if exists (select 1 from public.checklist_items i where i.template_id = p_tpl and i.bank_item_id is not null and i.deleted_at is null) then
    return;
  end if;
  update public.checklist_items set deleted_at = now(), updated_at = now(), client_updated_at = clock_timestamp()
   where template_id = p_tpl and deleted_at is null and text = any(p_old);
  update public.checklist_items set sort_order = 2000 + sort_order, updated_at = now(), client_updated_at = clock_timestamp()
   where template_id = p_tpl and deleted_at is null and sort_order < 2000;
  insert into public.checklist_items (org_id, template_id, sort_order, section, text, regulation_ref, guidance,
    default_deviation_title, default_deviation_action, default_severity, measurement_type, measurement_unit, limit_min, limit_max, bank_item_id)
  select v_org, p_tpl, (x->>0)::int * 10, x->>1, b.text, b.regulation_ref,
         nullif(concat_ws(E'\n', 'Gjelder: ' || b.applies_when, b.guidance, 'Vurderes mot: ' || b.criterion), ''),
         b.default_deviation_title, b.default_deviation_action, b.default_severity, b.measurement_type, b.measurement_unit, b.limit_min, b.limit_max, b.id
  from jsonb_array_elements(p_items) x
  join public.checkpoint_bank b on b.org_id = v_org and b.code = x->>2 and b.deleted_at is null and b.status <> 'utgatt';
  update public.checklist_templates set updated_at = now(), client_updated_at = clock_timestamp() where id = p_tpl;
end;
$$;
revoke execute on function public.ik_template_from_bank_41(uuid, text[], jsonb) from public, anon, authenticated;

/** Bygger «Periodisk kontroll – brannalarmanlegg» fra banken. */
create or replace function public.rebuild_brannalarm_template_41(p_org uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  t record;
begin
  for t in select id from public.checklist_templates
            where org_id = p_org and name = 'Periodisk kontroll – brannalarmanlegg' and deleted_at is null
  loop
    perform public.ik_template_from_bank_41(t.id, array[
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
       'Nettspenning', 'Batterispenning', 'Ladespenning', 'Strømtrekk'],
      '[[1,"Oppstart","FE-01"],[2,"Oppstart","FE-02"],[3,"Oppstart","FE-03"],[4,"Oppstart","FE-04"],[5,"Oppstart","FE-05"],[6,"Oppstart","FE-06"],[7,"Oppstart","FE-11"],
        [10,"Dokumentasjon","BA-28"],[11,"Dokumentasjon","BA-13"],
        [20,"Sentral","BA-24"],[21,"Sentral","BA-15"],[22,"Sentral","BA-01"],[23,"Sentral","BA-16"],[24,"Sentral","BA-25"],[25,"Sentral","BA-26"],[26,"Sentral","BA-27"],[27,"Sentral","BA-02"],[28,"Sentral","BA-14"],
        [30,"Overføring","BA-05"],[31,"Overføring","BA-04"],
        [35,"Sprinkler","BA-10"],[36,"Sprinkler","BA-11"],
        [40,"Detektorer og meldere","BA-17"],[41,"Detektorer og meldere","BA-18"],[42,"Detektorer og meldere","BA-19"],[43,"Detektorer og meldere","BA-20"],
        [50,"Alarmorganer","BA-21"],[51,"Alarmorganer","BA-22"],[52,"Alarmorganer","BA-23"],
        [60,"Styringer","BS-13"],[61,"Styringer","BS-14"],
        [70,"Nødstrøm","BA-29"],
        [90,"Målinger","BA-30"],[91,"Målinger","BA-31"],[92,"Målinger","BA-32"],[93,"Målinger","BA-33"],
        [150,"Avslutning","FE-07"],[151,"Avslutning","FE-08"],[152,"Avslutning","FE-09"],[153,"Avslutning","FE-10"],[154,"Avslutning","FE-12"],[155,"Avslutning","FE-13"]]'::jsonb);
  end loop;
end;
$$;
revoke execute on function public.rebuild_brannalarm_template_41(uuid) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- Nødlys: to maler – desentralisert (armaturer med eget batteri, selvtest) og sentralisert
-- (sentralt batterisystem / nødlyssentral). Dagens mal blir «(desentralisert)», og
-- «(sentralisert)» lages som kopi av den. Bare sentralisert har sentralpunktene.
-- -----------------------------------------------------------------------------
create or replace function public.seed_nodlys_bank_41(p_org uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  insert into public.checkpoint_bank (org_id, code, fag, area, sort_order, text, applies_when, guidance, criterion, regulation_ref,
    default_deviation_title, default_deviation_action, default_severity, measurement_type, keywords, origin, source, status)
  select p_org, v.code, 'nodlys', v.area, v.ord, v.text, v.applies, v.guidance, null, 'NS-EN 50172',
         v.dev, v.act, v.sev, 'none', v.kw, 'N', 'Avitell – startmal nødlys (omskrevet)', 'kandidat'
  from (values
    ('NL-28', 'Visuell kontroll', 2800, 'Er armaturene merket med nummer som i nødlyslisten?', null::text, null::text,
     'Armaturer mangler nummer', 'Merke armaturene som i nødlyslisten', 1::smallint, 'nummer merking armaturliste'),
    ('NL-29', 'Sentral', 2810, 'Er nødlyssentralen uten alarmer og feil?', 'Sentralisert nødlysanlegg (sentralt batterisystem)', 'Gå gjennom status og hendelseslogg på sentralen.',
     'Alarm eller feil på nødlyssentralen', 'Feilsøke og utbedre', 2::smallint, 'nødlyssentral sentral batterisystem alarm feil'),
    ('NL-30', 'Sentral', 2820, 'Er batteriene i nødlyssentralen innenfor levetiden og merket med dato?', 'Sentralisert nødlysanlegg (sentralt batterisystem)', 'Les dato på batteriene.',
     'Batteriene i nødlyssentralen er for gamle eller umerket', 'Skifte batterier', 2::smallint, 'batteri alder levetid dato sentral')
  ) as v(code, area, ord, text, applies, guidance, dev, act, sev, kw)
  where not exists (select 1 from public.checkpoint_bank b where b.org_id = p_org and b.code = v.code and b.deleted_at is null);
end;
$$;
revoke execute on function public.seed_nodlys_bank_41(uuid) from public, anon, authenticated;

create or replace function public.rebuild_nodlys_templates_41(p_org uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  t record;
  v_sent uuid;
  v_old text[] := array[
    'Er nødlysliste og logg for funksjonstester oppdatert?',
    'Virker alle armaturer ved funksjonstest?',
    'Oppnår armaturene full brenntid ved fullvarighetstest?',
    'Har nødlysarmaturene selvtestfunksjon, og er alle signaler OK?',
    'Er signaldioden for batterifeil OK?',
    'Er ledelysene synlige og riktig plassert, og viser de riktig retning?',
    'Er belysningsstyrken på senterlinjen i rømningsvei tilstrekkelig?',
    'Er armaturene hele, rene og merket med nummer?',
    'Er sentralt batterisystem/nødlyssentral uten alarmer, og er batteridatoen kontrollert?'];
  v_common jsonb := '[[1,"Oppstart","FE-01"],[2,"Oppstart","FE-02"],[3,"Oppstart","FE-03"],[4,"Oppstart","FE-04"],[5,"Oppstart","FE-05"],[6,"Oppstart","FE-06"],[7,"Oppstart","FE-11"],
    [10,"Dokumentasjon","NL-01"],[11,"Dokumentasjon","NL-02"],[12,"Dokumentasjon","NL-03"],[13,"Dokumentasjon","NL-04"],
    [20,"Visuell kontroll","NL-05"],[21,"Visuell kontroll","NL-20"],[22,"Visuell kontroll","NL-06"],[23,"Visuell kontroll","NL-28"],[24,"Visuell kontroll","NL-24"],
    [25,"Visuell kontroll","NL-07"],[26,"Visuell kontroll","NL-16"],[27,"Visuell kontroll","NL-19"],[28,"Visuell kontroll","NL-25"],
    [40,"Funksjon","NL-09"],[41,"Funksjon","NL-10"],[42,"Funksjon","NL-11"],[43,"Funksjon","NL-12"],[44,"Funksjon","NL-13"],[45,"Funksjon","NL-14"],[46,"Funksjon","NL-22"],
    [150,"Avslutning","FE-07"],[151,"Avslutning","FE-08"],[152,"Avslutning","FE-09"],[153,"Avslutning","FE-10"],[154,"Avslutning","FE-12"],[155,"Avslutning","FE-13"]]'::jsonb;
begin
  for t in select * from public.checklist_templates
            where org_id = p_org and name = 'Periodisk kontroll – nødlys' and discipline = 'nodlys' and deleted_at is null
  loop
    -- Sentralisert: kopi av malen (uten punkter)
    if not exists (select 1 from public.checklist_templates where org_id = p_org and name = 'Periodisk kontroll – nødlys (sentralisert)' and deleted_at is null) then
      insert into public.checklist_templates (org_id, discipline, name, description, is_active)
      values (p_org, 'nodlys', 'Periodisk kontroll – nødlys (sentralisert)',
              coalesce(t.description || E'\n', '') || 'Sentralisert anlegg: sentralt batterisystem / nødlyssentral.', t.is_active)
      returning id into v_sent;
      perform public.ik_template_from_bank_41(v_sent, v_old,
        v_common || '[[60,"Sentral","NL-29"],[61,"Sentral","NL-30"],[62,"Sentral","NL-15"],[63,"Sentral","NL-23"]]'::jsonb);
    end if;
    -- Desentralisert: dagens mal, med selvtest
    update public.checklist_templates set name = 'Periodisk kontroll – nødlys (desentralisert)', updated_at = now(), client_updated_at = clock_timestamp()
     where id = t.id;
    perform public.ik_template_from_bank_41(t.id, v_old,
      v_common || '[[50,"Selvtest","NL-26"],[51,"Selvtest","NL-27"]]'::jsonb);
  end loop;
end;
$$;
revoke execute on function public.rebuild_nodlys_templates_41(uuid) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- Elektro: «Periodisk kontroll – elektrisk anlegg». Nye bankpunkter EL-43, EL-44.
-- Bolig/hotellrom, elektrokjele, snøsmelting og nødstopp holdes utenfor (legges til ved behov).
-- -----------------------------------------------------------------------------
create or replace function public.seed_elektro_bank_41(p_org uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  insert into public.checkpoint_bank (org_id, code, fag, area, sort_order, text, regulation_ref,
    default_deviation_title, default_deviation_action, default_severity, measurement_type, keywords, origin, source, status)
  select p_org, v.code, 'elektro', v.area, v.ord, v.text, 'FEL / NEK 400', v.dev, v.act, v.sev, 'none', v.kw, 'N', 'Avitell – startmal elektro (omskrevet)', 'kandidat'
  from (values
    ('EL-43', 'Dokumentasjon', 4300, 'Foreligger risikovurdering for el-anlegget?', 'Risikovurdering for el-anlegget mangler', 'Eier må få utarbeidet risikovurdering', 2::smallint, 'risikovurdering dokumentasjon fel'),
    ('EL-44', 'Drift', 4310, 'Har eier rutiner for drift og vedlikehold av el-anlegget?', 'Rutiner for drift og vedlikehold mangler', 'Eier må etablere rutiner (internkontroll)', 2::smallint, 'internkontroll drift vedlikehold rutiner eier')
  ) as v(code, area, ord, text, dev, act, sev, kw)
  where not exists (select 1 from public.checkpoint_bank b where b.org_id = p_org and b.code = v.code and b.deleted_at is null);
end;
$$;
revoke execute on function public.seed_elektro_bank_41(uuid) from public, anon, authenticated;

create or replace function public.rebuild_elektro_template_41(p_org uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  t record;
begin
  for t in select id from public.checklist_templates
            where org_id = p_org and name = 'Periodisk kontroll – elektrisk anlegg' and deleted_at is null
  loop
    perform public.ik_template_from_bank_41(t.id, array[
      'Foreligger dokumentasjon av anlegget (samsvarserklæring, risikovurdering, kursfortegnelse)?',
      'Er kursfortegnelsen oppdatert og i samsvar med anlegget?',
      'Er tilstand, merking og berøringsbeskyttelse (dekklokk/blindlokk) i fordelingstavlen i orden?',
      'Er vern og ledertverrsnitt riktig dimensjonert (overbelastning/kortslutning)?',
      'Er anlegget uten tegn til varmgang, misfarging eller løse forbindelser?',
      'Løser jordfeilbryteren ut innen kravet ved IΔn?',
      'Er isolasjonsresistansen på hovedkurs tilfredsstillende?',
      'Har beskyttelsesleder og utjevningsforbindelser kontinuitet?',
      'Er stikkontakter, brytere, armaturer og kabler uten synlige skader?',
      'Har eier rutiner for drift og vedlikehold av el-anlegget (internkontroll)?'],
      '[[1,"Oppstart","FE-01"],[2,"Oppstart","FE-02"],[3,"Oppstart","FE-03"],[4,"Oppstart","FE-04"],[5,"Oppstart","FE-05"],[6,"Oppstart","FE-06"],[7,"Oppstart","FE-11"],
        [10,"Dokumentasjon","EL-01"],[11,"Dokumentasjon","EL-02"],[12,"Dokumentasjon","EL-43"],[13,"Dokumentasjon","EL-03"],
        [20,"Fordelinger","EL-34"],[21,"Fordelinger","EL-04"],[22,"Fordelinger","EL-30"],[23,"Fordelinger","EL-05"],[24,"Fordelinger","EL-06"],[25,"Fordelinger","EL-07"],[26,"Fordelinger","EL-31"],[27,"Fordelinger","EL-32"],
        [40,"Installasjon","EL-08"],[41,"Installasjon","EL-09"],[42,"Installasjon","EL-33"],[43,"Installasjon","EL-10"],[44,"Installasjon","EL-11"],[45,"Installasjon","EL-12"],[46,"Installasjon","EL-35"],[47,"Installasjon","EL-36"],
        [60,"Måling og vern","EL-13"],[61,"Måling og vern","EL-14"],[62,"Måling og vern","EL-15"],[63,"Måling og vern","EL-37"],[64,"Måling og vern","EL-16"],[65,"Måling og vern","EL-38"],[66,"Måling og vern","EL-17"],
        [80,"Drift","EL-44"],
        [150,"Avslutning","FE-07"],[151,"Avslutning","FE-08"],[152,"Avslutning","FE-09"],[153,"Avslutning","FE-10"],[154,"Avslutning","FE-12"],[155,"Avslutning","FE-13"]]'::jsonb);
  end loop;
end;
$$;
revoke execute on function public.rebuild_elektro_template_41(uuid) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- Innbrudd: «Periodisk kontroll – innbruddsalarm». Nye bankpunkter IA-11–IA-13.
-- -----------------------------------------------------------------------------
create or replace function public.seed_innbrudd_bank_41(p_org uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  insert into public.checkpoint_bank (org_id, code, fag, area, sort_order, text,
    default_deviation_title, default_deviation_action, default_severity, measurement_type, keywords, origin, source, status)
  select p_org, v.code, 'innbrudd', 'Innbruddsalarm', v.ord, v.text, v.dev, v.act, v.sev, 'none', v.kw, 'N', 'Avitell – startmal innbrudd (omskrevet)', 'kandidat'
  from (values
    ('IA-11', 1540, 'Er sentralen uten feil, og er hendelsesloggen gjennomgått?', 'Feil på sentral eller uavklarte hendelser i loggen', 'Feilsøk og utbedre', 2::smallint, 'sentral feil hendelseslogg logg'),
    ('IA-12', 1550, 'Er brukerliste og brukerkoder gjennomgått med kunden, og er sluttede brukere fjernet?', 'Brukerlisten er ikke oppdatert', 'Gjennomgå brukere med kunden og fjern sluttede', 2::smallint, 'brukere brukerkoder brukerliste koder'),
    ('IA-13', 1560, 'Finnes det oppdatert soneliste/tegninger for anlegget?', 'Soneliste/tegninger mangler eller er utdatert', 'Oppdater dokumentasjonen', 3::smallint, 'soneliste tegninger dokumentasjon')
  ) as v(code, ord, text, dev, act, sev, kw)
  where not exists (select 1 from public.checkpoint_bank b where b.org_id = p_org and b.code = v.code and b.deleted_at is null);
end;
$$;
revoke execute on function public.seed_innbrudd_bank_41(uuid) from public, anon, authenticated;

create or replace function public.rebuild_innbrudd_template_41(p_org uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  t record;
begin
  for t in select id from public.checklist_templates
            where org_id = p_org and name = 'Periodisk kontroll – innbruddsalarm' and deleted_at is null
  loop
    perform public.ik_template_from_bank_41(t.id, array[
      'Er sentralen uten feil, og er sabotasjekontakter og hendelseslogg kontrollert?',
      'Gir alle bevegelsesdetektorer alarm ved gangtest?',
      'Virker magnetkontakter på dører/vinduer ved funksjonstest?',
      'Virker innvendige og utvendige sirener ved test?',
      'Er overføring til alarmstasjon testet og bekreftet?',
      'Er batteriene i sentral og sirener i orden?',
      'Er brukerkoder og brukerliste gjennomgått med kunden?'],
      '[[1,"Oppstart","FE-01"],[2,"Oppstart","FE-02"],[3,"Oppstart","FE-03"],[4,"Oppstart","FE-04"],[5,"Oppstart","FE-05"],[6,"Oppstart","FE-06"],[7,"Oppstart","FE-11"],
        [10,"Dokumentasjon","IA-13"],
        [20,"Sentral og betjening","IA-11"],[21,"Sentral og betjening","IA-01"],[22,"Sentral og betjening","IA-03"],
        [30,"Deteksjon","IA-02"],[31,"Deteksjon","IA-08"],
        [40,"Alarmorgan og overføring","IA-07"],[41,"Alarmorgan og overføring","IA-05"],
        [50,"Nødstrøm","IA-10"],[51,"Nødstrøm","IA-04"],[52,"Nødstrøm","IA-09"],
        [60,"Brukere","IA-12"],
        [140,"Avslutning","IA-06"],
        [150,"Avslutning","FE-07"],[151,"Avslutning","FE-08"],[152,"Avslutning","FE-09"],[153,"Avslutning","FE-10"],[154,"Avslutning","FE-12"],[155,"Avslutning","FE-13"]]'::jsonb);
  end loop;
end;
$$;
revoke execute on function public.rebuild_innbrudd_template_41(uuid) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- Adgangskontroll: «Periodisk kontroll – adgangskontroll». Nye bankpunkter AD-13–AD-15.
-- -----------------------------------------------------------------------------
create or replace function public.seed_adgang_bank_41(p_org uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  insert into public.checkpoint_bank (org_id, code, fag, area, sort_order, text,
    default_deviation_title, default_deviation_action, default_severity, measurement_type, keywords, origin, source, status)
  select p_org, v.code, 'adgang', 'Adgangskontroll', v.ord, v.text, v.dev, v.act, v.sev, 'none', v.kw, 'N', 'Avitell – startmal adgangskontroll (omskrevet)', 'kandidat'
  from (values
    ('AD-13', 1660, 'Låses dører i rømningsvei opp ved brannalarm?', 'Dør i rømningsvei låses ikke opp ved brannalarm', 'Utbedre styring fra brannalarm', 1::smallint, 'rømning brannalarm opplåsing styring'),
    ('AD-14', 1670, 'Er brukerliste og tilgangsnivåer gjennomgått med kunden, og er sluttede brukere fjernet?', 'Brukerlisten er ikke oppdatert', 'Gjennomgå brukere med kunden og fjern sluttede', 2::smallint, 'brukere tilgangsnivå brukerliste kort'),
    ('AD-15', 1680, 'Går klokken i systemet riktig (synkronisert)?', 'Feil klokke i systemet', 'Still/synkroniser klokken', 3::smallint, 'klokke tid synkronisering')
  ) as v(code, ord, text, dev, act, sev, kw)
  where not exists (select 1 from public.checkpoint_bank b where b.org_id = p_org and b.code = v.code and b.deleted_at is null);
end;
$$;
revoke execute on function public.seed_adgang_bank_41(uuid) from public, anon, authenticated;

create or replace function public.rebuild_adgang_template_41(p_org uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  t record;
begin
  for t in select id from public.checklist_templates
            where org_id = p_org and name = 'Periodisk kontroll – adgangskontroll' and deleted_at is null
  loop
    perform public.ik_template_from_bank_41(t.id, array[
      'Fungerer kortlesere/kodelesere på alle dører?',
      'Lukker og låser elektrisk lås/sluttstykke og dørlukker døren?',
      'Åpner dører i rømningsvei ved brannalarm og strømbrudd?',
      'Er nødstrøm/UPS for sentral og låser i orden?',
      'Er brukerliste og tilgangsnivåer gjennomgått med kunden?',
      'Fungerer hendelsesloggen, og er klokken synkronisert?'],
      '[[1,"Oppstart","FE-01"],[2,"Oppstart","FE-02"],[3,"Oppstart","FE-03"],[4,"Oppstart","FE-04"],[5,"Oppstart","FE-05"],[6,"Oppstart","FE-06"],[7,"Oppstart","FE-11"],
        [10,"Dokumentasjon","AD-11"],
        [20,"Dører","AD-01"],[21,"Dører","AD-02"],[22,"Dører","AD-10"],[23,"Dører","AD-03"],
        [30,"Rømning","AD-13"],[31,"Rømning","AD-07"],
        [40,"System","AD-04"],[41,"System","AD-15"],[42,"System","AD-14"],[43,"System","AD-06"],[44,"System","AD-12"],
        [50,"Nødstrøm","AD-05"],
        [150,"Avslutning","FE-07"],[151,"Avslutning","FE-08"],[152,"Avslutning","FE-09"],[153,"Avslutning","FE-10"],[154,"Avslutning","FE-12"],[155,"Avslutning","FE-13"]]'::jsonb);
  end loop;
end;
$$;
revoke execute on function public.rebuild_adgang_template_41(uuid) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- Termografering: «Termografering – elektrisk anlegg». Nye bankpunkter TG-07–TG-09.
-- -----------------------------------------------------------------------------
create or replace function public.seed_termografi_bank_41(p_org uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  insert into public.checkpoint_bank (org_id, code, fag, area, sort_order, text, regulation_ref,
    default_deviation_title, default_deviation_action, default_severity, measurement_type, measurement_unit, keywords, origin, source, status)
  select p_org, v.code, 'termografi', 'Termografering', v.ord, v.text, 'NEK 405-1', v.dev, v.act, v.sev, v.mt, v.unit, v.kw, 'N', 'Avitell – startmal termografering (omskrevet)', 'kandidat'
  from (values
    ('TG-07', 620, 'Er omgivelsestemperaturen registrert?', 'Omgivelsestemperatur mangler', 'Registrer omgivelsestemperatur', 3::smallint, 'number', '°C', 'omgivelsestemperatur temperatur'),
    ('TG-08', 630, 'Er kamerainnstillingene (emissivitet, reflektert temperatur) dokumentert?', 'Kamerainnstillinger mangler', 'Dokumenter kamerainnstillinger', 3::smallint, 'text', null, 'emissivitet kamera reflektert temperatur'),
    ('TG-09', 640, 'Er alle tavler i avtalt omfang termografert?', 'Ikke alle tavler i omfanget er termografert', 'Termografer gjenstående tavler', 2::smallint, 'none', null, 'omfang tavler fordelinger')
  ) as v(code, ord, text, dev, act, sev, mt, unit, kw)
  where not exists (select 1 from public.checkpoint_bank b where b.org_id = p_org and b.code = v.code and b.deleted_at is null);
end;
$$;
revoke execute on function public.seed_termografi_bank_41(uuid) from public, anon, authenticated;

create or replace function public.rebuild_termografi_template_41(p_org uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  t record;
begin
  for t in select id from public.checklist_templates
            where org_id = p_org and name = 'Termografering – elektrisk anlegg' and deleted_at is null
  loop
    perform public.ik_template_from_bank_41(t.id, array[
      'Var belastningen på anlegget tilstrekkelig under målingen?',
      'Er omgivelsestemperaturen registrert?',
      'Er emissivitet og kamerainnstillinger dokumentert?',
      'Er alle fordelinger, vern og koblingspunkter termografert?',
      'Er største temperaturdifferanse (ΔT) innenfor akseptabelt nivå?',
      'Er hvert funn dokumentert med IR-bilde og vanlig foto?'],
      '[[1,"Oppstart","FE-01"],[2,"Oppstart","FE-02"],[3,"Oppstart","FE-03"],[4,"Oppstart","FE-04"],[5,"Oppstart","FE-05"],[6,"Oppstart","FE-06"],[7,"Oppstart","FE-11"],
        [10,"Forutsetninger","TG-06"],[11,"Forutsetninger","TG-07"],[12,"Forutsetninger","TG-08"],[13,"Forutsetninger","TG-01"],
        [20,"Måling","TG-09"],[21,"Måling","TG-03"],[22,"Måling","TG-05"],[23,"Måling","TG-04"],
        [30,"Dokumentasjon","TG-02"],
        [150,"Avslutning","FE-07"],[151,"Avslutning","FE-08"],[152,"Avslutning","FE-09"],[153,"Avslutning","FE-10"],[154,"Avslutning","FE-12"],[155,"Avslutning","FE-13"]]'::jsonb);
  end loop;
end;
$$;
revoke execute on function public.rebuild_termografi_template_41(uuid) from public, anon, authenticated;

select public.seed_brannalarm_bank_41(id) from public.organizations;
select public.rebuild_brannalarm_template_41(id) from public.organizations;
select public.seed_nodlys_bank_41(id) from public.organizations;
select public.rebuild_nodlys_templates_41(id) from public.organizations;
select public.seed_elektro_bank_41(id) from public.organizations;
select public.rebuild_elektro_template_41(id) from public.organizations;
select public.seed_innbrudd_bank_41(id) from public.organizations;
select public.rebuild_innbrudd_template_41(id) from public.organizations;
select public.seed_adgang_bank_41(id) from public.organizations;
select public.rebuild_adgang_template_41(id) from public.organizations;
select public.seed_termografi_bank_41(id) from public.organizations;
select public.rebuild_termografi_template_41(id) from public.organizations;

create or replace function public.ik_seed_brannalarm_bank_41_new_org()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public.seed_brannalarm_bank_41(new.id);
  perform public.seed_nodlys_bank_41(new.id);
  perform public.seed_elektro_bank_41(new.id);
  perform public.seed_innbrudd_bank_41(new.id);
  perform public.seed_adgang_bank_41(new.id);
  perform public.seed_termografi_bank_41(new.id);
  return null;
end;
$$;
drop trigger if exists ik_48_seed_brannalarm_bank on public.organizations;
create trigger ik_48_seed_brannalarm_bank after insert on public.organizations
  for each row execute function public.ik_seed_brannalarm_bank_41_new_org();
