-- =============================================================================
-- Periodisk kontroll – brannalarmanlegg: faste målinger som egne målepunkter
-- i gruppen «Målinger» (nettspenning, batterispenning batteri 1 og 2,
-- ladespenning, strømtrekk). De vises i sjekklisten med eget felt for verdien,
-- forrige verdi og trend, og kommer med i rapporten – uten å måtte kobles til
-- et annet sjekkpunkt.
--
-- Legges inn i malen (alle organisasjoner) og i kontroller fra malen som ikke er
-- fullført. Punkter med samme tekst finnes fra før → hoppes over.
-- Grenseverdier: bare nettspenning (230 V ±10 %). Øvrige avhenger av anlegget
-- (12/24 V, batteristørrelse) og kan settes i malen. KVALITETSSIKRES.
-- =============================================================================

create temporary table ik_malinger (ord int, text text, unit text, lmin numeric, lmax numeric, guidance text,
                                    dev_title text, dev_action text, sev smallint);
insert into ik_malinger values
  (900, 'Nettspenning', 'V', 207, 253,
   'Måles på inntaket til sentralen. 230 V ±10 % (207–253 V).',
   'Nettspenning til brannalarmsentral utenfor toleranse', 'Feilsøke tilførsel/kurs til sentralen', 2::smallint),
  (910, 'Batterispenning batteri 1', 'V', null, null,
   'Måles over batteriet med nett frakoblet eller under belastning. Sammenlign med forrige måling og produsentens verdier.',
   'Batteri 1 har for lav spenning', 'Skifte batterier', 2::smallint),
  (920, 'Batterispenning batteri 2', 'V', null, null,
   'Måles over batteriet med nett frakoblet eller under belastning. Sammenlign med forrige måling og produsentens verdier.',
   'Batteri 2 har for lav spenning', 'Skifte batterier', 2::smallint),
  (930, 'Ladespenning', 'V', null, null,
   'Måles over batteriene med nett tilkoblet. Typisk 13,6–13,8 V per 12 V-batteri (27,2–27,6 V for 24 V-system) – følg produsentens verdier.',
   'Ladespenning utenfor produsentens verdier', 'Justere eller skifte lader', 2::smallint),
  (940, 'Strømtrekk', 'mA', null, null,
   'Strømtrekk i hvile. Brukes til å kontrollere at batterikapasiteten dekker kravet til drift uten nett.',
   'Batterikapasitet dekker ikke strømtrekket', 'Beregne nødstrøm på nytt og skifte til større batterier', 2::smallint);

-- Malen
insert into public.checklist_items (org_id, template_id, sort_order, section, text, guidance, regulation_ref,
  default_deviation_title, default_deviation_action, default_severity, measurement_type, measurement_unit, limit_min, limit_max)
select t.org_id, t.id, m.ord, 'Målinger', m.text, m.guidance, 'NS 3960',
       m.dev_title, m.dev_action, m.sev, 'number', m.unit, m.lmin, m.lmax
  from public.checklist_templates t cross join ik_malinger m
 where t.name = 'Periodisk kontroll – brannalarmanlegg' and t.deleted_at is null
   and not exists (select 1 from public.checklist_items i
                    where i.template_id = t.id and i.deleted_at is null and lower(i.text) = lower(m.text));

-- Kontroller fra malen som ikke er fullført (planlagt eller pågår)
insert into public.inspection_results (org_id, inspection_id, checklist_item_id, sort_order, section, item_text, regulation_ref,
  measurement_type, measurement_unit, limit_min, limit_max)
select k.org_id, k.id, i.id, i.sort_order, i.section, i.text, i.regulation_ref, i.measurement_type, i.measurement_unit, i.limit_min, i.limit_max
  from public.inspections k
  join public.checklist_templates t on t.id = k.template_id and t.name = 'Periodisk kontroll – brannalarmanlegg'
  join public.checklist_items i on i.template_id = t.id and i.deleted_at is null and i.section = 'Målinger'
  join ik_malinger m on lower(m.text) = lower(i.text)
 where k.status <> 'fullfort' and k.deleted_at is null
   and not exists (select 1 from public.inspection_results r
                    where r.inspection_id = k.id and r.deleted_at is null and lower(r.item_text) = lower(i.text));

drop table ik_malinger;
