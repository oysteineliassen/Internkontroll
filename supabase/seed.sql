-- =============================================================================
-- SEED – organisasjon + én sjekklistemal per fag
--
-- !!! VIKTIG: INNHOLDET I SJEKKLISTENE ER ET UTGANGSPUNKT OG MÅ KVALITETSSIKRES !!!
-- !!! av fagansvarlig (Øystein) før bruk i reelle kontroller. Forskrifts-      !!!
-- !!! henvisninger, grenseverdier og standardtekster er IKKE verifisert mot    !!!
-- !!! gjeldende utgaver av forskrifter/normer.                                 !!!
--
-- Seed er idempotent: malene opprettes bare hvis de ikke finnes fra før.
-- Endre navnet på organisasjonen under før første kjøring.
-- =============================================================================

insert into public.organizations (id, name)
values ('00000000-0000-4000-8000-000000000001', 'Mitt Elektrofirma AS')
on conflict (id) do nothing;

create or replace function pg_temp.tpl(p_id uuid, p_disc text, p_name text, p_desc text)
returns boolean language plpgsql as $$
begin
  if exists (select 1 from public.checklist_templates where id = p_id) then
    return false;
  end if;
  insert into public.checklist_templates (id, org_id, discipline, name, description)
  values (p_id, '00000000-0000-4000-8000-000000000001', p_disc, p_name, p_desc);
  return true;
end $$;

create or replace function pg_temp.item(
  p_tpl uuid, p_ord int, p_section text, p_text text, p_ref text,
  p_dev_title text, p_dev_action text, p_sev smallint,
  p_mtype text default 'none', p_unit text default null,
  p_min numeric default null, p_max numeric default null, p_guidance text default null)
returns void language sql as $$
  insert into public.checklist_items (org_id, template_id, sort_order, section, text, regulation_ref,
    default_deviation_title, default_deviation_action, default_severity,
    measurement_type, measurement_unit, limit_min, limit_max, guidance)
  values ('00000000-0000-4000-8000-000000000001', p_tpl, p_ord, p_section, p_text, p_ref,
    p_dev_title, p_dev_action, p_sev, p_mtype, p_unit, p_min, p_max, p_guidance);
$$;

do $$
declare
  t uuid;
begin
  ------------------------------------------------------------------------------
  -- ELEKTRO – periodisk kontroll av elektrisk lavspenningsanlegg
  -- KVALITETSSIKRES: henvisninger til FEL/FSE/NEK 400 og grenseverdier.
  ------------------------------------------------------------------------------
  t := '00000000-0000-4000-8000-000000000101';
  if pg_temp.tpl(t, 'elektro', 'Periodisk kontroll – elektrisk anlegg',
       'Kontroll av lavspenningsanlegg (FEL/FSE, NEK 400). MÅ KVALITETSSIKRES.') then
    perform pg_temp.item(t, 10, 'Dokumentasjon',
      'Foreligger dokumentasjon av anlegget (samsvarserklæring, risikovurdering, kursfortegnelse)?',
      'FEL § 12 / NEK 400-5-514',
      'Mangelfull dokumentasjon av elektrisk anlegg',
      'Utarbeide/oppdatere dokumentasjon av anlegget', 2::smallint);
    perform pg_temp.item(t, 20, 'Dokumentasjon',
      'Er kursfortegnelsen oppdatert og i samsvar med anlegget?',
      'NEK 400-5-514.5',
      'Kursfortegnelse ikke oppdatert',
      'Oppdatere kursfortegnelse', 1::smallint);
    perform pg_temp.item(t, 30, 'Fordeling',
      'Er tilstand, merking og berøringsbeskyttelse (dekklokk/blindlokk) i fordelingstavlen i orden?',
      'FEL § 10 / NEK 400-4-41',
      'Manglende berøringsbeskyttelse i fordeling',
      'Montere blindlokk/dekklokk og utbedre skader', 3::smallint);
    perform pg_temp.item(t, 40, 'Fordeling',
      'Er vern og ledertverrsnitt riktig dimensjonert (overbelastning/kortslutning)?',
      'NEK 400-4-43 / NEK 400-5-52',
      'Feil dimensjonering av vern/ledere',
      'Skifte vern eller ledere slik at vern og tverrsnitt samsvarer', 3::smallint);
    perform pg_temp.item(t, 50, 'Fordeling',
      'Er anlegget uten tegn til varmgang, misfarging eller løse forbindelser?',
      'FEL § 10',
      'Tegn til varmgang i anlegg',
      'Ettertrekke/skifte koblinger og utstyr; vurdere termografering', 3::smallint);
    perform pg_temp.item(t, 60, 'Målinger',
      'Løser jordfeilbryteren ut innen kravet ved IΔn?',
      'NEK 400-6-61',
      'Jordfeilbryter løser ikke ut innen krav',
      'Skifte jordfeilbryter', 3::smallint,
      'number', 'ms', null, 300,
      'Grenseverdi 300 ms gjelder generell RCD type AC/A ved IΔn. Kvalitetssikres.');
    perform pg_temp.item(t, 70, 'Målinger',
      'Er isolasjonsresistansen på hovedkurs tilfredsstillende?',
      'NEK 400-6-61 (tabell 6A)',
      'For lav isolasjonsresistans',
      'Feilsøke og utbedre isolasjonsfeil', 3::smallint,
      'number', 'MΩ', 1.0, null,
      'Grense 1,0 MΩ ved 500 V prøvespenning for anlegg ≤ 500 V. Kvalitetssikres.');
    perform pg_temp.item(t, 80, 'Målinger',
      'Har beskyttelsesleder og utjevningsforbindelser kontinuitet?',
      'NEK 400-6-61',
      'Brudd/høy resistans i beskyttelsesleder',
      'Utbedre jording/utjevning', 3::smallint,
      'number', 'Ω');
    perform pg_temp.item(t, 90, 'Utstyr',
      'Er stikkontakter, brytere, armaturer og kabler uten synlige skader?',
      'FEL § 10',
      'Skadet elektrisk utstyr',
      'Skifte skadet utstyr', 2::smallint);
    perform pg_temp.item(t, 100, 'Drift',
      'Har eier rutiner for drift og vedlikehold av el-anlegget (internkontroll)?',
      'FSE § 7 / Internkontrollforskriften § 5',
      'Mangler rutiner for drift/vedlikehold av el-anlegg',
      'Etablere rutiner og utpeke ansvarlig for el-anlegget', 1::smallint);
  end if;

  ------------------------------------------------------------------------------
  -- BRANNALARM – periodisk kontroll (NS 3960)
  -- KVALITETSSIKRES: henvisninger og grenseverdier.
  ------------------------------------------------------------------------------
  t := '00000000-0000-4000-8000-000000000102';
  if pg_temp.tpl(t, 'brannalarm', 'Periodisk kontroll – brannalarmanlegg',
       'Kontroll iht. NS 3960 og forskrift om brannforebygging. MÅ KVALITETSSIKRES.') then
    perform pg_temp.item(t, 10, 'Sentral',
      'Er brannalarmsentralen uten feil eller utkoblinger, og er hendelsesloggen gjennomgått?',
      'NS 3960',
      'Feil/utkoblinger på brannalarmsentral',
      'Feilsøke og utbedre; avklare utkoblinger med eier', 3::smallint);
    perform pg_temp.item(t, 20, 'Dokumentasjon',
      'Er kontrolljournal/driftsjournal ført og tilgjengelig?',
      'NS 3960 / Forskrift om brannforebygging',
      'Kontrolljournal ikke ført',
      'Eier må føre kontrolljournal iht. NS 3960', 2::smallint);
    perform pg_temp.item(t, 30, 'Dokumentasjon',
      'Er orienteringsplaner/branntegninger ved sentralen oppdatert?',
      'NS 3960',
      'Orienteringsplaner ikke oppdatert',
      'Oppdatere orienteringsplaner', 1::smallint);
    perform pg_temp.item(t, 40, 'Detektorer',
      'Virker utvalget av detektorer ved funksjonstest (røyk/varme/multi)?',
      'NS 3960',
      'Detektor(er) feilet ved funksjonstest',
      'Skifte defekte detektorer', 3::smallint,
      'none', null, null, null,
      'Defekte detektorer registreres som avvik.');
    perform pg_temp.item(t, 50, 'Detektorer',
      'Er detektorene uten tildekking, skade eller feilplassering etter bygningsendringer?',
      'NS 3960',
      'Detektor tildekket/feilplassert',
      'Fjerne tildekking / flytte detektor', 2::smallint);
    perform pg_temp.item(t, 60, 'Manuelle meldere',
      'Virker manuelle brannmeldere ved funksjonstest, og er de godt synlige?',
      'NS 3960',
      'Manuell melder defekt eller tildekket',
      'Utbedre/skifte manuell melder', 3::smallint);
    perform pg_temp.item(t, 70, 'Alarmorganer',
      'Gir alarmorganene (sirener/blitz) tilstrekkelig lydnivå?',
      'NS 3960',
      'For lavt lydnivå fra alarmorganer',
      'Supplere/flytte alarmorganer', 3::smallint,
      'number', 'dB(A)', 65, null,
      'Typisk krav ≥ 65 dB(A) eller 5 dB over bakgrunnsstøy. Kvalitetssikres.');
    perform pg_temp.item(t, 80, 'Overføring',
      'Er overføring til alarmmottak/110-sentral testet og bekreftet?',
      'NS 3960',
      'Alarmoverføring fungerer ikke',
      'Feilsøke overføring; kontakte alarmmottak', 3::smallint);
    perform pg_temp.item(t, 90, 'Styringer',
      'Fungerer styringene ved alarm (branndører, ventilasjon, heis, adgang)?',
      'NS 3960',
      'Styringer ved brannalarm fungerer ikke',
      'Feilsøke og utbedre styringer', 3::smallint);
    perform pg_temp.item(t, 100, 'Nødstrøm',
      'Er spenning og alder på batteri/nødstrøm i orden?',
      'NS 3960',
      'Batteri for brannalarmsentral svekket/for gammelt',
      'Skifte batterier', 2::smallint);
    -- Faste målinger (samme som migrasjon 19)
    perform pg_temp.item(t, 900, 'Målinger', 'Nettspenning', 'NS 3960',
      'Nettspenning til brannalarmsentral utenfor toleranse', 'Feilsøke tilførsel/kurs til sentralen', 2::smallint,
      'number', 'V', 207, 253, 'Måles på inntaket til sentralen. 230 V ±10 % (207–253 V).');
    perform pg_temp.item(t, 910, 'Målinger', 'Batterispenning', 'NS 3960',
      'Batteri har for lav spenning', 'Skifte batterier', 2::smallint, 'number', 'V', null, null,
      'Mål spenningen over hvert batteri (Batteri 1, Batteri 2 …) med nett frakoblet eller under belastning. Sammenlign med forrige måling og produsentens verdier.');
    perform pg_temp.item(t, 930, 'Målinger', 'Ladespenning', 'NS 3960',
      'Ladespenning utenfor produsentens verdier', 'Justere eller skifte lader', 2::smallint, 'number', 'V', null, null,
      'Måles over batteriene med nett tilkoblet. Typisk 13,6–13,8 V per 12 V-batteri (27,2–27,6 V for 24 V-system) – følg produsentens verdier.');
    perform pg_temp.item(t, 940, 'Målinger', 'Strømtrekk', 'NS 3960',
      'Batterikapasitet dekker ikke strømtrekket', 'Beregne nødstrøm på nytt og skifte til større batterier', 2::smallint, 'number', 'mA', null, null,
      'Strømtrekk i hvile (I1) og i alarm (I2). Kalkulatoren regner ut nødvendig batterikapasitet etter NS 3960.');
  end if;

  ------------------------------------------------------------------------------
  -- NØDLYS – periodisk kontroll (NS-EN 50172, NS-EN 1838, NEK EN 50171)
  ------------------------------------------------------------------------------
  t := '00000000-0000-4000-8000-000000000103';
  if pg_temp.tpl(t, 'nodlys', 'Periodisk kontroll – nødlys',
       'Kontroll av ledelys og nødbelysning. MÅ KVALITETSSIKRES.') then
    perform pg_temp.item(t, 10, 'Dokumentasjon',
      'Er nødlysliste og logg for funksjonstester oppdatert?',
      'NS-EN 50172',
      'Nødlysliste/logg mangler eller er ikke oppdatert',
      'Oppdatere nødlysliste og testlogg', 1::smallint);
    perform pg_temp.item(t, 20, 'Test',
      'Virker alle armaturer ved funksjonstest?',
      'NS-EN 50172',
      'Nødlysarmatur(er) feilet ved funksjonstest',
      'Skifte defekte armaturer/batterier', 3::smallint);
    perform pg_temp.item(t, 30, 'Test',
      'Oppnår armaturene full brenntid ved fullvarighetstest?',
      'NS-EN 50172 / NS-EN 1838',
      'For kort brenntid på nødlys',
      'Skifte batterier', 3::smallint,
      'number', 'min', 60, null,
      'Krav til varighet avhenger av bygg/risikoklasse (ofte 60 min). Kvalitetssikres.');
    perform pg_temp.item(t, 35, 'Selvtest',
      'Har nødlysarmaturene selvtestfunksjon, og er alle signaler OK?',
      'NS-EN 50172',
      'Nødlysarmatur viser feil ved selvtest', null, 2::smallint);
    perform pg_temp.item(t, 36, 'Selvtest',
      'Er signaldioden for batterifeil OK?',
      'NS-EN 50172',
      'Signaldioden viser batterifeil', null, 2::smallint);
    perform pg_temp.item(t, 40, 'Ledelys',
      'Er ledelysene synlige og riktig plassert, og viser de riktig retning?',
      'NS-EN 1838 / TEK17 § 11-12',
      'Ledelys mangler eller viser feil retning',
      'Montere/snu ledelys', 2::smallint);
    perform pg_temp.item(t, 50, 'Belysning',
      'Er belysningsstyrken på senterlinjen i rømningsvei tilstrekkelig?',
      'NS-EN 1838',
      'For lav belysningsstyrke i rømningsvei',
      'Supplere med flere nødlysarmaturer', 2::smallint,
      'number', 'lux', 1, null,
      'NS-EN 1838: min. 1 lux på senterlinje i rømningsvei. Kvalitetssikres.');
    perform pg_temp.item(t, 60, 'Armaturer',
      'Er armaturene hele, rene og merket med nummer?',
      'NS-EN 50172',
      'Skadede eller umerkede armaturer',
      'Rengjøre/skifte/merke armaturer', 1::smallint);
    perform pg_temp.item(t, 70, 'Sentral',
      'Er sentralt batterisystem/nødlyssentral uten alarmer, og er batteridatoen kontrollert?',
      'NEK EN 50171',
      'Feil på nødlyssentral/sentralbatteri',
      'Feilsøke sentral; skifte batteri', 3::smallint);
  end if;

  ------------------------------------------------------------------------------
  -- INNBRUDDSALARM (NS-EN 50131, FG-regler)
  ------------------------------------------------------------------------------
  t := '00000000-0000-4000-8000-000000000104';
  if pg_temp.tpl(t, 'innbrudd', 'Periodisk kontroll – innbruddsalarm',
       'Vedlikeholdskontroll av innbruddsalarmanlegg. MÅ KVALITETSSIKRES.') then
    perform pg_temp.item(t, 10, 'Sentral',
      'Er sentralen uten feil, og er sabotasjekontakter og hendelseslogg kontrollert?',
      'NS-EN 50131-1',
      'Feil på innbruddssentral',
      'Feilsøke og utbedre sentral', 3::smallint);
    perform pg_temp.item(t, 20, 'Detektorer',
      'Gir alle bevegelsesdetektorer alarm ved gangtest?',
      'NS-EN 50131-1',
      'Detektor(er) feilet ved gangtest',
      'Justere/skifte detektorer', 3::smallint);
    perform pg_temp.item(t, 30, 'Detektorer',
      'Virker magnetkontakter på dører/vinduer ved funksjonstest?',
      'NS-EN 50131-1',
      'Magnetkontakt fungerer ikke',
      'Justere/skifte magnetkontakt', 2::smallint);
    perform pg_temp.item(t, 40, 'Sirener',
      'Virker innvendige og utvendige sirener ved test?',
      'NS-EN 50131-4',
      'Sirene fungerer ikke',
      'Skifte sirene/batteri', 2::smallint);
    perform pg_temp.item(t, 50, 'Overføring',
      'Er overføring til alarmstasjon testet og bekreftet?',
      'NS-EN 50136',
      'Alarmoverføring fungerer ikke',
      'Feilsøke overføring; kontakte alarmstasjon', 3::smallint);
    perform pg_temp.item(t, 60, 'Nødstrøm',
      'Er batteriene i sentral og sirener i orden?',
      'NS-EN 50131-6',
      'Svekket batteri',
      'Skifte batteri', 2::smallint,
      'number', 'V');
    perform pg_temp.item(t, 70, 'Brukere',
      'Er brukerkoder og brukerliste gjennomgått med kunden?',
      null,
      'Utdaterte brukerkoder',
      'Slette ubrukte koder i samråd med kunde', 1::smallint);
  end if;

  ------------------------------------------------------------------------------
  -- ADGANGSKONTROLL (NS-EN 60839-11-1)
  ------------------------------------------------------------------------------
  t := '00000000-0000-4000-8000-000000000105';
  if pg_temp.tpl(t, 'adgang', 'Periodisk kontroll – adgangskontroll',
       'Vedlikeholdskontroll av adgangskontrollanlegg. MÅ KVALITETSSIKRES.') then
    perform pg_temp.item(t, 10, 'Dører',
      'Fungerer kortlesere/kodelesere på alle dører?',
      'NS-EN 60839-11-1',
      'Kortleser fungerer ikke',
      'Feilsøke/skifte kortleser', 2::smallint);
    perform pg_temp.item(t, 20, 'Dører',
      'Lukker og låser elektrisk lås/sluttstykke og dørlukker døren?',
      'NS-EN 60839-11-1',
      'Dør lukker/låser ikke',
      'Justere dørlukker, lås eller sluttstykke', 2::smallint);
    perform pg_temp.item(t, 30, 'Rømning',
      'Åpner dører i rømningsvei ved brannalarm og strømbrudd?',
      'TEK17 § 11-14 / NS-EN 13637',
      'Dør i rømningsvei åpner ikke ved brannalarm/strømbrudd',
      'Utbedre styring/lås – kritisk for rømning', 3::smallint);
    perform pg_temp.item(t, 40, 'Nødstrøm',
      'Er nødstrøm/UPS for sentral og låser i orden?',
      'NS-EN 60839-11-1',
      'Svekket nødstrøm',
      'Skifte batteri/UPS', 2::smallint);
    perform pg_temp.item(t, 50, 'System',
      'Er brukerliste og tilgangsnivåer gjennomgått med kunden?',
      null,
      'Utdaterte brukere/tilganger',
      'Rydde brukerliste i samråd med kunde', 1::smallint);
    perform pg_temp.item(t, 60, 'System',
      'Fungerer hendelsesloggen, og er klokken synkronisert?',
      'NS-EN 60839-11-1',
      'Feil i logg/tidssynk',
      'Stille klokke / sette opp tidssynk', 1::smallint);
  end if;

  ------------------------------------------------------------------------------
  -- TERMOGRAFERING (NEK 405-1)
  ------------------------------------------------------------------------------
  t := '00000000-0000-4000-8000-000000000106';
  if pg_temp.tpl(t, 'termografi', 'Termografering – elektrisk anlegg',
       'Termografering iht. NEK 405-1. Funn registreres som avvik med IR-bilde + foto. MÅ KVALITETSSIKRES.') then
    perform pg_temp.item(t, 10, 'Forutsetninger',
      'Var belastningen på anlegget tilstrekkelig under målingen?',
      'NEK 405-1',
      'For lav belastning under termografering',
      'Gjenta termografering ved høyere belastning', 1::smallint,
      'number', '%', 40, null,
      'Anbefalt belastning ofte ≥ 40 % av merkelast. Kvalitetssikres.');
    perform pg_temp.item(t, 20, 'Forutsetninger',
      'Er omgivelsestemperaturen registrert?',
      'NEK 405-1', null, null, 1::smallint,
      'number', '°C');
    perform pg_temp.item(t, 30, 'Forutsetninger',
      'Er emissivitet og kamerainnstillinger dokumentert?',
      'NEK 405-1', null, null, 1::smallint,
      'text');
    perform pg_temp.item(t, 40, 'Måling',
      'Er alle fordelinger, vern og koblingspunkter termografert?',
      'NEK 405-1',
      'Ikke alle fordelinger termografert',
      'Termografere gjenstående fordelinger', 1::smallint);
    perform pg_temp.item(t, 50, 'Måling',
      'Er største temperaturdifferanse (ΔT) innenfor akseptabelt nivå?',
      'NEK 405-1',
      'Unormal temperaturøkning (ΔT)',
      'Ettertrekke/skifte komponent; ny termografering etter utbedring', 3::smallint,
      'number', '°C', null, null,
      'Alvorlighetsgrad etter ΔT-klasser i NEK 405-1. Kvalitetssikres.');
    perform pg_temp.item(t, 60, 'Dokumentasjon',
      'Er hvert funn dokumentert med IR-bilde og vanlig foto?',
      'NEK 405-1',
      'Mangler bildedokumentasjon av funn',
      'Ta IR-bilde og foto av alle funn', 1::smallint);
  end if;
end;
$$;

-- Standard tiltak på malpunktene over (migrasjon 48)
do $$ begin perform public.seed_default_actions(id) from public.organizations; end $$;
