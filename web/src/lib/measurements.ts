/**
 * Målinger føres bare i Målinger-fanen. Sjekkpunkter med måling i malen (measurement_type ≠ none) gir et
 * «planlagt» målepunkt i fanen; selve sjekkpunktet besvares med OK/Avvik. Ved avvik tas målingene med i teksten.
 */
import { readMulti, toNum, withUnit } from './multiValue';
import type { InspectionMeasurement, InspectionResult } from './types';

type R = Pick<InspectionResult, 'id' | 'item_text' | 'measurement_type' | 'measurement_unit' | 'limit_min' | 'limit_max' | 'sort_order'>;
type M = Pick<InspectionMeasurement, 'id' | 'inspection_result_id' | 'element' | 'type' | 'unit' | 'result' | 'min_result' | 'max_result' | 'sort_order'> & { result_values?: unknown; deleted_at?: string | null };

export const hasMeasurement = (r: Pick<InspectionResult, 'measurement_type'>) => !!r.measurement_type && r.measurement_type !== 'none';

/** Rekkefølgen i Målinger-fanen: målepunktene fra sjekklisten (med målinger eller «ikke målt»), deretter generelle målinger. */
export function measurementPlan<TR extends R, TM extends M>(results: TR[], measurements: TM[]): { result: TR | null; measurement: TM | null }[] {
  const live = measurements.filter((m) => !m.deleted_at);
  const byResult = new Map<string, TM[]>();
  for (const m of live) if (m.inspection_result_id) byResult.set(m.inspection_result_id, [...(byResult.get(m.inspection_result_id) ?? []), m]);
  const out: { result: TR | null; measurement: TM | null }[] = [];
  const seen = new Set<string>();
  for (const r of [...results].sort((a, b) => a.sort_order - b.sort_order)) {
    const ms = byResult.get(r.id) ?? [];
    if (!hasMeasurement(r) && ms.length === 0) continue;
    seen.add(r.id);
    if (ms.length === 0) out.push({ result: r, measurement: null });
    for (const m of ms.sort((a, b) => a.sort_order - b.sort_order)) out.push({ result: r, measurement: m });
  }
  for (const m of live) if (!m.inspection_result_id || !seen.has(m.inspection_result_id)) out.push({ result: null, measurement: m });
  return out;
}

/** Ny måling fra et sjekkpunkt: type, enhet og grenseverdier fra malen. */
export function measurementPrefill(r: R): Pick<InspectionMeasurement, 'type' | 'unit' | 'min_result' | 'max_result'> {
  const num = (n: number | null) => (n == null ? null : String(n).replace('.', ','));
  return { type: r.item_text.slice(0, 50), unit: r.measurement_unit ?? null, min_result: num(r.limit_min), max_result: num(r.limit_max) };
}

/** Verdiene i målingen som tall (én eller flere linjer). */
function values(m: M): number[] {
  const mv = readMulti(m.result_values);
  if (mv) return mv.lines.map((l) => toNum(l.value)).filter((n): n is number => n != null);
  const n = toNum(m.result);
  return n == null ? [] : [n];
}

/** Er en av verdiene utenfor min/maks? */
export function isOutside(m: M): boolean {
  const min = toNum(m.min_result);
  const max = toNum(m.max_result);
  return values(m).some((v) => (min != null && v < min) || (max != null && v > max));
}

/** «Ladespenning: 27,1 V (min 27,2, maks 27,6)» – én linje per måling med resultat. */
export function measurementLine(m: M): string {
  const what = [m.element, m.type].filter((x) => x && x.trim()).join(' · ');
  const limits = [m.min_result && `min ${m.min_result}`, m.max_result && `maks ${m.max_result}`].filter(Boolean).join(', ');
  return `${what ? `${what}: ` : ''}${withUnit(m.result, m.unit) || '–'}${limits ? ` (${limits})` : ''}`;
}

/** Linjer til avviksteksten: målingene på sjekkpunktet som har resultat. */
export function measurementLinesFor(resultId: string, measurements: M[]): string[] {
  return measurements.filter((m) => !m.deleted_at && m.inspection_result_id === resultId && m.result && m.result.trim())
    .sort((a, b) => a.sort_order - b.sort_order).map((m) => `Målt: ${measurementLine(m)}`);
}
