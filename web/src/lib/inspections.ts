import { insertRow, newId, nowIso } from './db';
import { q } from './queries';
import { supabase } from './supabase';
import type { ChecklistItem, ChecklistTemplate, Inspection } from './types';

export interface PlanValues {
  /** Vårt saksnr./ordrenr. (migrasjon 34) */
  case_number?: string | null;
  installation_id: string;
  template_id: string;
  title: string;
  planned_year: number;
  planned_month: number;
  planned_date: string | null;
  performed_by: string | null;
  responsible_id: string | null;
  observer_id: string | null;
  hour_estimate: number | null;
  is_self_check: boolean;
  comment: string | null;
  declaration: string | null;
  schedule_task_id: string | null;
  interval_months?: number | null;
}

/**
 * Planlegg kontroll fra nettsiden: oppretter kontrollen (status «planlagt») og alle
 * sjekkpunktene (øyeblikksbilde av malen), slik appen gjør ved start. Teknikeren får
 * kontrollen i appen ved neste synk og starter den der.
 */
export async function createPlannedInspection(orgId: string, v: PlanValues): Promise<Inspection> {
  const template = await q<ChecklistTemplate>(supabase.from('checklist_templates').select('*').eq('id', v.template_id).single());
  const items = await q<ChecklistItem[]>(
    supabase.from('checklist_items').select('*').eq('template_id', v.template_id).is('deleted_at', null).order('sort_order'),
  );
  const inspection = await insertRow<Inspection>('inspections', orgId, {
    ...v,
    // Sendes bare når satt, så planlegging virker også før migrasjon 17 er kjørt
    interval_months: v.interval_months || undefined,
    case_number: v.case_number || undefined,
    title: v.title || template.name,
    status: 'planlagt',
    started_at: null,
  });
  if (items.length) {
    const now = nowIso();
    const rows = items.map((it) => ({
      id: newId(), org_id: orgId, created_at: now, client_updated_at: now,
      inspection_id: inspection.id, checklist_item_id: it.id, bank_item_id: it.bank_item_id ?? null, sort_order: it.sort_order, section: it.section,
      item_text: it.text, regulation_ref: it.regulation_ref, measurement_type: it.measurement_type,
      measurement_unit: it.measurement_unit, limit_min: it.limit_min, limit_max: it.limit_max,
    }));
    const { error } = await supabase.from('inspection_results').insert(rows);
    if (error) throw new Error(`Kontrollen ble opprettet, men sjekkpunktene feilet: ${error.message}`);
  }
  return inspection;
}
