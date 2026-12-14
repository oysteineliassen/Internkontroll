-- =============================================================================
-- To sjekkpunkter fra startmalen for brannalarm var satt opp som måling, men er
-- vanlige Ja/Nei-punkter (de havnet derfor under «Målinger» i appen):
--  * «Virker utvalget av detektorer ved funksjonstest (røyk/varme/multi)?» (var «stk testet»)
--  * «Er spenning og alder på batteri/nødstrøm i orden?» (var V – spenningen måles
--    allerede i egne målepunkter; alder er ikke en måling)
-- Rettes i malene og i kontroller som ikke er fullført (der punktet ikke er målt ennå).
-- =============================================================================

update public.checklist_items
   set measurement_type = 'none', measurement_unit = null, limit_min = null, limit_max = null,
       guidance = case when guidance = 'Registrer antall testede. Defekte detektorer registreres som avvik.'
                       then 'Defekte detektorer registreres som avvik.' else guidance end,
       updated_at = now(), client_updated_at = clock_timestamp()
 where deleted_at is null and measurement_type <> 'none'
   and text in ('Virker utvalget av detektorer ved funksjonstest (røyk/varme/multi)?',
                'Er spenning og alder på batteri/nødstrøm i orden?');

update public.inspection_results r
   set measurement_type = 'none', measurement_unit = null, limit_min = null, limit_max = null,
       updated_at = now(), client_updated_at = clock_timestamp()
  from public.inspections i
 where i.id = r.inspection_id and i.status <> 'fullfort' and i.deleted_at is null
   and r.deleted_at is null and r.measurement_type <> 'none'
   and r.measured_value is null and r.measured_text is null and r.measured_values is null
   and r.item_text in ('Virker utvalget av detektorer ved funksjonstest (røyk/varme/multi)?',
                       'Er spenning og alder på batteri/nødstrøm i orden?');
