import { isStillOpen } from './previousDeviations';
import { itemKey } from './carryover';
import { readMulti, toNum } from './multiValue';
import { categoryOf, devNumber, orderNumber } from './labels';
import type { Deviation, DeviationAction, Inspection, InspectionMeasurement, InspectionResult, WorkOrder } from './types';

/*
 * Anleggshistorikk og måletrend.
 *  - Historikk: tidslinje med kontroller, avvik (registrert, utbedret, lukket), utbedringer og ordre.
 *  - Trend: måleverdier fra fullførte kontroller over tid, per sjekkpunkt (måling i punktet)
 *    og per målerad (element + type). Koblet på tekst, så det virker selv om malen er endret.
 */

export type HistoryTone = 'kontroll' | 'avvik3' | 'avvik' | 'lukket' | 'utbedret' | 'ordre' | 'merknad';
export interface HistoryEvent {
  at: string; tone: HistoryTone; title: string; sub: string | null;
  link: { kind: 'inspection' | 'deviation' | 'order'; id: string };
}

export function buildHistory({ inspections, deviations, actions, orders }: {
  inspections: Inspection[]; deviations: Deviation[]; actions: DeviationAction[]; orders: WorkOrder[];
}): HistoryEvent[] {
  const ev: HistoryEvent[] = [];
  const alive = <T extends { deleted_at?: string | null }>(l: T[]) => l.filter((x) => x.deleted_at == null);
  const devById = new Map(alive(deviations).map((d) => [d.id, d]));
  const devCount = (inspectionId: string) => alive(deviations).filter((d) => d.inspection_id === inspectionId && d.kind === 'avvik').length;

  for (const k of alive(inspections)) {
    const name = `${k.number != null ? `${k.number} ` : ''}${k.title ?? 'Kontroll'}`;
    if (k.status === 'fullfort' && k.completed_at) {
      const n = devCount(k.id);
      ev.push({ at: k.completed_at, tone: 'kontroll', title: `Kontroll fullført: ${name}`, sub: n ? `${n} avvik registrert` : 'Ingen avvik', link: { kind: 'inspection', id: k.id } });
    } else if (k.status === 'utkast' && k.started_at) {
      ev.push({ at: k.started_at, tone: 'kontroll', title: `Kontroll startet: ${name}`, sub: 'Pågår', link: { kind: 'inspection', id: k.id } });
    }
  }
  for (const d of devById.values()) {
    if (d.created_at) {
      const kind = d.kind === 'anbefaling' ? 'Anbefaling' : d.kind === 'observasjon' ? 'Observasjon' : 'Avvik';
      ev.push({ at: d.created_at, tone: categoryOf(d) === '3' ? 'avvik3' : 'avvik', title: `${kind} ${devNumber(d)} registrert`, sub: d.title, link: { kind: 'deviation', id: d.id } });
    }
  }
  const closedByAction = new Set<string>();
  for (const a of alive(actions)) {
    const d = devById.get(a.deviation_id);
    if (!d) continue;
    if (a.new_status === 'lukket' || a.new_status === 'utbedret') closedByAction.add(d.id);
    const what = a.new_status === 'lukket' || a.new_status === 'utbedret' ? 'lukket' : isStillOpen(a) ? 'fortsatt åpent' : a.new_status === 'apen' ? 'gjenåpnet' : 'utbedring registrert';
    ev.push({
      at: a.performed_at, tone: a.new_status === 'lukket' || a.new_status === 'utbedret' ? 'lukket' : 'merknad',
      title: `Avvik ${devNumber(d)} ${what}`, sub: a.comment || d.title, link: { kind: 'deviation', id: d.id },
    });
  }
  // Lukket uten egen utbedringsrad (f.eks. eldre data): bruk closed_at
  for (const d of devById.values()) {
    if (d.status !== 'apen' && d.closed_at && !closedByAction.has(d.id)) {
      ev.push({ at: d.closed_at, tone: 'lukket', title: `Avvik ${devNumber(d)} lukket`, sub: d.title, link: { kind: 'deviation', id: d.id } });
    }
  }
  for (const o of alive(orders)) {
    if (o.created_at) ev.push({ at: o.created_at, tone: 'ordre', title: `Ordre ${orderNumber(o)} opprettet`, sub: o.title, link: { kind: 'order', id: o.id } });
    if (o.status !== 'apen' && o.closed_at) ev.push({ at: o.closed_at, tone: 'lukket', title: `Ordre ${orderNumber(o)} lukket`, sub: o.closing_comment || o.title, link: { kind: 'order', id: o.id } });
  }
  return ev.sort((a, b) => b.at.localeCompare(a.at));
}

// ---------------------------------------------------------------- trend

export interface TrendPoint { at: string; value: number; inspectionId: string }
export interface Trend { key: string; label: string; unit: string | null; points: TrendPoint[] }

const num = (s: string | number | null | undefined) => {
  if (s == null || s === '') return null;
  const v = typeof s === 'number' ? s : Number(String(s).replace(',', '.').replace(/[^0-9.eE+-]/g, ''));
  return Number.isFinite(v) ? v : null;
};
export const measurementKey = (m: Pick<InspectionMeasurement, 'element' | 'type'>) =>
  `m:${(m.element ?? '').trim().toLowerCase()}|${(m.type ?? '').trim().toLowerCase()}`;
/** Trend for én linje i en måling med flere verdier. */
export const lineKey = (key: string, label: string) => `${key}|${label.trim().toLowerCase()}`;
export const resultKey = (r: Pick<InspectionResult, 'item_text'>) => `r:${itemKey(r.item_text)}`;

/** Måleverdier fra fullførte kontroller, eldst først per nøkkel. */
export function buildTrends(inspections: Inspection[], results: InspectionResult[], measurements: InspectionMeasurement[]): Map<string, Trend> {
  const done = new Map(inspections.filter((k) => k.deleted_at == null && k.status === 'fullfort' && k.completed_at).map((k) => [k.id, k.completed_at!]));
  const out = new Map<string, Trend>();
  const push = (key: string, label: string, unit: string | null, at: string, value: number, inspectionId: string) => {
    let t = out.get(key);
    if (!t) out.set(key, (t = { key, label, unit, points: [] }));
    t.points.push({ at, value, inspectionId });
  };
  for (const r of results) {
    const at = done.get(r.inspection_id);
    const v = num(r.measured_value);
    if (!at || v == null || r.deleted_at != null) continue;
    push(resultKey(r), r.item_text, r.measurement_unit, at, v, r.inspection_id);
  }
  // Flere verdier: egen trend per linje (f.eks. Batteri 1 og Batteri 2 hver for seg)
  for (const r of results) {
    const at = done.get(r.inspection_id);
    const mv = readMulti(r.measured_values);
    if (!at || !mv || r.deleted_at != null) continue;
    for (const l of mv.lines) { const n = toNum(l.value); if (n != null) push(lineKey(resultKey(r), l.label), `${r.item_text} · ${l.label}`, r.measurement_unit, at, n, r.inspection_id); }
  }
  for (const m of measurements) {
    const at = done.get(m.inspection_id);
    const mv = readMulti(m.result_values);
    if (!at || !mv || m.deleted_at != null) continue;
    for (const l of mv.lines) { const n = toNum(l.value); if (n != null) push(lineKey(measurementKey(m), l.label), `${[m.element, m.type].filter(Boolean).join(' · ') || 'Måling'} · ${l.label}`, m.unit, at, n, m.inspection_id); }
  }
  for (const m of measurements) {
    const at = done.get(m.inspection_id);
    const v = num(m.result);
    if (!at || v == null || m.deleted_at != null || readMulti(m.result_values)) continue;
    push(measurementKey(m), [m.element, m.type].filter(Boolean).join(' · ') || 'Måling', m.unit, at, v, m.inspection_id);
  }
  for (const t of out.values()) t.points.sort((a, b) => a.at.localeCompare(b.at));
  return out;
}

/** Endring fra forrige til siste verdi i prosent (null ved én verdi eller forrige = 0). */
export function trendChange(t: Trend): number | null {
  const p = t.points;
  if (p.length < 2 || p[p.length - 2].value === 0) return null;
  return ((p[p.length - 1].value - p[p.length - 2].value) / Math.abs(p[p.length - 2].value)) * 100;
}
