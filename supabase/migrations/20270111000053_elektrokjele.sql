-- =============================================================================
-- 53: Elektrokjele – sjekklistemal «Periodisk kontroll – elektrokjele» (fag Elektro) og vedlegg «Elektrokjele».
--  * Nye bankpunkter EL-45 – EL-61, egen tekst, til godkjenning. EL-22, EL-23, EL-24 og EL-39 fantes fra før.
--  * Ekspansjonstank og sikkerhetsventil er bare visuell kontroll.
--  * definition.with_templates: vedlegget følger med når kontrollen lages med denne malen.
-- Kontroller, maler og vedlegg som finnes, røres ikke. Kan kjøres flere ganger; er malen eller
-- vedlegget slettet, legges det ikke inn igjen.
-- =============================================================================
create or replace function public.seed_elektrokjele_53(p_org uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  c_tpl  constant text := 'Periodisk kontroll – elektrokjele';
  c_form constant text := 'Elektrokjele';
  v_tpl uuid;
begin
  insert into public.checkpoint_bank (org_id, code, fag, area, sort_order, text, guidance, regulation_ref,
    default_deviation_title, default_deviation_action, default_severity, measurement_type, measurement_unit, keywords, origin, source, status)
  select p_org, v.code, 'elektro', 'Elektrokjele', v.ord, v.text, v.guidance, v.ref, v.dev, v.act, v.sev,
         case when v.unit is null then 'none' else 'number' end, v.unit, 'elkjel elkjele elektrokjele kjel ' || v.kw, 'N', 'Avitell – egen tekst', 'kandidat'
  from (values
    ('EL-45', 471, 'Passer forankoblet vern og kabel til effekten på elektrokjelen?', 'Strøm i 3-fase = effekt / (1,73 × spenning). 30 kW gir ca. 75 A ved 230 V og 43 A ved 400 V. Kjelen kan ha flere tilførsler.', 'FEL · NEK 400', 'Vern eller kabel passer ikke til elektrokjelens effekt', 'Bytt til riktig vern eller kabel', 3::smallint, null, 'vern sikring kabel tverrsnitt effekt'),
    ('EL-46', 472, 'Er koblingene i elektrokjelen ettertrukket med riktig moment?', 'Gjøres spenningsløst. Bruk momentet produsenten oppgir.', null, 'Løse koblinger i elektrokjelen', 'Trekk til koblingene med riktig moment', 2::smallint, null, 'ettertrekking moment kobling klemme'),
    ('EL-47', 473, 'Er elektrokjelen uten varmgang, misfarging og skadede ledninger?', null, 'FEL', 'Tegn til varmgang eller skade i elektrokjelen', 'Finn årsaken og bytt skadede deler', 3::smallint, null, 'varmgang misfarging ledning skade'),
    ('EL-48', 474, 'Er kablene til elektrokjelen forsvarlig festet og beskyttet?', null, 'NEK 400', 'Kabel til elektrokjelen er dårlig festet eller ubeskyttet', 'Fest og beskytt kabelen', 2::smallint, null, 'kabel feste'),
    ('EL-49', 475, 'Er elektrokjelen forsvarlig jordet?', null, 'FEL · NEK 400', 'Mangelfull jording av elektrokjelen', 'Utbedre jordingen', 3::smallint, null, 'jording utjevning'),
    ('EL-50', 476, 'Er kjelen, elementene og rørkoblingene uten lekkasje?', 'Se særlig rundt elementene.', null, 'Lekkasje ved elektrokjelen', 'Tilkall rørlegger og tett lekkasjen', 2::smallint, null, 'lekkasje vann element rør'),
    ('EL-51', 477, 'Er trykket på anlegget riktig?', 'Les av manometeret og sammenlign med driftstrykket for anlegget.', null, 'Feil trykk på anlegget', 'Tilkall rørlegger og juster trykket', 2::smallint, 'bar', 'trykk manometer bar'),
    ('EL-52', 478, 'Er ekspansjonstanken uten synlige feil?', 'Bare visuell kontroll. Kontroll av fortrykk avklares med rørlegger.', null, 'Synlig feil på ekspansjonstanken', 'Tilkall rørlegger', 2::smallint, null, 'ekspansjonstank ekspansjonskar'),
    ('EL-53', 479, 'Er sikkerhetsventilen uten synlige feil, og har den fritt avløp?', 'Bare visuell kontroll. Prøving av ventilen avklares med rørlegger.', null, 'Synlig feil på sikkerhetsventil eller avløp', 'Tilkall rørlegger og utbedre ventil eller avløp', 3::smallint, null, 'sikkerhetsventil avløp overløp'),
    ('EL-54', 4791, 'Er teknisk rom ryddig, med fri plass for service foran kjelen?', null, null, 'Teknisk rom er ikke ryddig eller tilgjengelig', 'Rydd rommet og hold serviceplassen fri', 1::smallint, null, 'teknisk rom rydding serviceplass'),
    ('EL-55', 4792, 'Er temperaturen i teknisk rom normal?', null, null, 'For høy eller lav temperatur i teknisk rom', 'Utbedre ventilasjon eller oppvarming i rommet', 1::smallint, null, 'romtemperatur omgivelse ventilasjon'),
    ('EL-56', 4793, 'Finnes bruksanvisning og koblingsskjema for elektrokjelen?', null, null, 'Dokumentasjon for elektrokjelen mangler', 'Skaff bruksanvisning og koblingsskjema', 1::smallint, null, 'dokumentasjon fdv koblingsskjema'),
    ('EL-57', 4794, 'Elementmotstand', 'Måles spenningsløst, helst med elementet frakoblet. Velg «frakoblet» eller «tilkoblet» på målingen. Forventet verdi regnes ut fra vedlegget «Elektrokjele».', null, 'Element med feil motstand', 'Bytt elementet', 2::smallint, 'Ω', 'element motstand ohm kolbe'),
    ('EL-58', 4795, 'Isolasjonsmotstand elementer', 'Måles mot jord, spenningsløst. Noter prøvespenning. Fukt i elementet kan gi lav verdi.', 'NEK 400-6', 'Lav isolasjonsmotstand i elektrokjelen', 'Finn elementet med feil og bytt det', 3::smallint, 'MΩ', 'isolasjon megger element'),
    ('EL-59', 4796, 'Strøm per fase', 'Måles med alle trinn inne. Fasene bør være omtrent like.', null, 'Ujevn eller unormal strøm i elektrokjelen', 'Kontroller elementer, trinn og sikringer', 2::smallint, 'A', 'strøm fase tang last'),
    ('EL-60', 4797, 'Temperatur på kjelvannet', 'Sammenlign med innstilt temperatur.', null, 'Kjelvannet har feil temperatur', 'Kontroller termostat og styring', 1::smallint, '°C', 'temperatur vann'),
    ('EL-61', 4798, 'Lekkasjestrøm elektrokjele', 'Ved behov, f.eks. når jordfeilvernet løser ut.', null, 'For høy lekkasjestrøm fra elektrokjelen', 'Finn elementet eller kabelen med feil', 2::smallint, 'mA', 'lekkasjestrøm jordfeil')
  ) as v(code, ord, text, guidance, ref, dev, act, sev, unit, kw)
  where not exists (select 1 from public.checkpoint_bank b where b.org_id = p_org and b.code = v.code);

  if not exists (select 1 from public.checklist_templates where org_id = p_org and name = c_tpl) then
    insert into public.checklist_templates (org_id, discipline, name, description)
    values (p_org, 'elektro', c_tpl, 'Elektrokjele: elektrisk, styring, kjel og rør (visuelt), rom og målinger.')
    returning id into v_tpl;
    perform public.ik_template_from_bank_41(v_tpl, array[]::text[],
      '[[1,"Oppstart","FE-01"],[2,"Oppstart","FE-02"],[3,"Oppstart","FE-03"],[4,"Oppstart","FE-04"],[5,"Oppstart","FE-05"],[6,"Oppstart","FE-06"],[7,"Oppstart","FE-11"],
        [10,"Dokumentasjon","EL-56"],
        [20,"Elektrisk","EL-22"],[21,"Elektrisk","EL-45"],[22,"Elektrisk","EL-46"],[23,"Elektrisk","EL-47"],[24,"Elektrisk","EL-48"],[25,"Elektrisk","EL-49"],
        [30,"Styring","EL-23"],[31,"Styring","EL-24"],[32,"Styring","EL-39"],
        [40,"Kjel og rør","EL-50"],[41,"Kjel og rør","EL-51"],[42,"Kjel og rør","EL-52"],[43,"Kjel og rør","EL-53"],
        [50,"Teknisk rom","EL-54"],[51,"Teknisk rom","EL-55"],
        [90,"Målinger","EL-57"],[91,"Målinger","EL-58"],[92,"Målinger","EL-59"],[93,"Målinger","EL-60"],[94,"Målinger","EL-61"],
        [150,"Avslutning","FE-07"],[151,"Avslutning","FE-08"],[152,"Avslutning","FE-09"],[153,"Avslutning","FE-10"],[154,"Avslutning","FE-12"],[155,"Avslutning","FE-13"]]'::jsonb);
  else
    select id into v_tpl from public.checklist_templates where org_id = p_org and name = c_tpl and deleted_at is null limit 1;
  end if;

  if not exists (select 1 from public.form_templates where org_id = p_org and name = c_form) then
    insert into public.form_templates (org_id, name, kind, disciplines, auto_add, definition, sort_order)
    values (p_org, c_form, 'fields', '{elektro}'::text[], false,
      jsonb_build_object('fields', '[
        {"key": "h_kjel", "label": "Kjel", "type": "heading"},
        {"key": "fabrikat", "label": "Fabrikat", "type": "text"},
        {"key": "modell", "label": "Type/modell", "type": "text"},
        {"key": "serienr", "label": "Serienummer", "type": "text"},
        {"key": "produksjonsar", "label": "Produksjonsår", "type": "text"},
        {"key": "plassering", "label": "Plassering", "type": "text"},
        {"key": "bruk", "label": "Bruk", "type": "select", "options": ["Oppvarming", "Tappevann", "Oppvarming og tappevann"]},
        {"key": "volum", "label": "Volum", "type": "number", "unit": "liter"},
        {"key": "maks_trykk", "label": "Maks driftstrykk", "type": "number", "unit": "bar"},
        {"key": "h_effekt", "label": "Effekt og elementer", "type": "heading"},
        {"key": "total_effekt", "label": "Total effekt", "type": "number", "unit": "kW"},
        {"key": "antall_elementer", "label": "Antall elementer", "type": "number"},
        {"key": "element_effekt", "label": "Effekt per element", "type": "number", "unit": "kW"},
        {"key": "element_spenning", "label": "Spenning over elementet", "type": "number", "unit": "V"},
        {"key": "element_kobling", "label": "Kobling av elementene", "type": "select", "options": ["Trekant", "Stjerne", "1-fase"]},
        {"key": "antall_trinn", "label": "Antall trinn", "type": "number"},
        {"key": "styring", "label": "Styring", "type": "select", "options": ["Termostat", "Trinnkobler", "Tyristor", "SD-anlegg", "Annet"]},
        {"key": "effektbegrensning", "label": "Effektbegrensning (f.eks. fjernede lasker)", "type": "text"},
        {"key": "h_tilforsel", "label": "Tilførsel", "type": "heading"},
        {"key": "nettsystem", "label": "Spenning og nettsystem", "type": "select", "options": ["230 V IT", "230 V TT", "400 V TN"]},
        {"key": "fordeling", "label": "Fordeling", "type": "text"},
        {"key": "kurs", "label": "Kurs", "type": "text"},
        {"key": "antall_tilforsler", "label": "Antall tilførsler", "type": "number"},
        {"key": "vern_type", "label": "Forankoblet vern: type", "type": "text"},
        {"key": "vern_strom", "label": "Forankoblet vern: merkestrøm", "type": "text", "unit": "A"},
        {"key": "vern_innstilling", "label": "Forankoblet vern: karakteristikk/innstilling", "type": "text"},
        {"key": "kabel", "label": "Kabeltype og tverrsnitt", "type": "text"},
        {"key": "jordfeilvern", "label": "Jordfeilvern", "type": "text"},
        {"key": "sikkerhetsbryter", "label": "Sikkerhetsbryter", "type": "yesno"},
        {"key": "h_sikkerhet", "label": "Sikkerhet", "type": "heading"},
        {"key": "innstilt_temp", "label": "Innstilt temperatur", "type": "number", "unit": "°C"},
        {"key": "overtemp", "label": "Overtemperaturvern", "type": "number", "unit": "°C"},
        {"key": "sikkerhetsventil", "label": "Sikkerhetsventil: åpningstrykk", "type": "number", "unit": "bar"},
        {"key": "sikkerhetsventil_dato", "label": "Sikkerhetsventil: dato", "type": "text"},
        {"key": "ekspansjonstank", "label": "Ekspansjonstank: volum", "type": "number", "unit": "liter"},
        {"key": "fortrykk", "label": "Ekspansjonstank: fortrykk", "type": "number", "unit": "bar"},
        {"key": "moment", "label": "Tiltrekkingsmoment fra produsenten", "type": "text", "unit": "Nm"},
        {"key": "vannsikring", "label": "Vannsikring i rommet", "type": "select", "options": ["Sluk", "Vannstoppventil", "Sluk og vannstoppventil", "Mangler"]},
        {"key": "kommentar", "label": "Kommentar", "type": "textarea"}
      ]'::jsonb) || case when v_tpl is null then '{}'::jsonb else jsonb_build_object('with_templates', jsonb_build_array(v_tpl)) end,
      55);
  end if;
end;
$$;
revoke execute on function public.seed_elektrokjele_53(uuid) from public, anon, authenticated;

select public.seed_elektrokjele_53(id) from public.organizations;

create or replace function public.ik_seed_elektrokjele_53_new_org()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public.seed_elektrokjele_53(new.id);
  return null;
end;
$$;
revoke execute on function public.ik_seed_elektrokjele_53_new_org() from public, anon, authenticated;
drop trigger if exists ik_52_seed_elektrokjele on public.organizations;
create trigger ik_52_seed_elektrokjele after insert on public.organizations
  for each row execute function public.ik_seed_elektrokjele_53_new_org();

-- Viser resultatet: punktene i den nye malen
select i.sort_order, i.section as gruppe, i.text as sjekkpunkt, i.default_deviation_action as tiltak
  from public.checklist_items i join public.checklist_templates t on t.id = i.template_id
 where t.name = 'Periodisk kontroll – elektrokjele' and i.deleted_at is null
 order by 1;
