import { describe, expect, it } from 'vitest';
import { buildHistory, buildTrends, measurementKey, resultKey, trendChange } from '../history';
import type { Deviation, DeviationAction, Inspection, InspectionMeasurement, InspectionResult, WorkOrder } from '../types';

const k = (id: string, completed: string | null, status = 'fullfort') => ({ id, number: 1, title: 'Brannalarm', status, completed_at: completed, started_at: completed, deleted_at: null }) as unknown as Inspection;
const d = (o: Partial<Deviation>) => ({ id: 'd1', number: 12, title: 'Detektor feilet', kind: 'avvik', severity: 3, status: 'apen', inspection_id: 'a', created_at: '2026-03-12T10:00:00Z', closed_at: null, deleted_at: null, ...o }) as Deviation;

describe('anleggshistorikk', () => {
  it('samler kontroller, avvik, utbedringer og ordre, nyeste først', () => {
    const ev = buildHistory({
      inspections: [k('a', '2026-03-12T12:00:00Z'), k('b', null, 'planlagt')],
      deviations: [d({}), d({ id: 'd2', number: 13, severity: 1, status: 'lukket', closed_at: '2026-05-01T08:00:00Z' })],
      actions: [{ id: 'x', deviation_id: 'd1', performed_at: '2026-04-01T09:00:00Z', comment: 'Byttet detektor', new_status: 'lukket', deleted_at: null } as unknown as DeviationAction],
      orders: [{ id: 'o', number: 7, title: 'Utbedring', status: 'apen', created_at: '2026-03-20T08:00:00Z', closed_at: null, deleted_at: null } as unknown as WorkOrder],
    });
    expect(ev.map((e) => e.title)).toEqual([
      'Avvik #13 lukket', 'Avvik #12 lukket', 'Ordre O-7 opprettet', 'Kontroll fullført: 1 Brannalarm', 'Avvik #12 registrert', 'Avvik #13 registrert',
    ]);
    expect(ev.find((e) => e.title === 'Kontroll fullført: 1 Brannalarm')?.sub).toBe('2 avvik registrert');
    expect(ev.find((e) => e.title === 'Avvik #12 lukket')?.sub).toBe('Byttet detektor');
  });
});

describe('måletrend', () => {
  it('samler verdier fra fullførte kontroller per punkt og per målerad', () => {
    const insp = [k('a', '2025-03-01T10:00:00Z'), k('b', '2026-03-01T10:00:00Z'), k('c', null, 'utkast')];
    const r = (i: string, v: number | null) => ({ id: i + 'r', inspection_id: i, item_text: 'Isolasjonsresistans', measured_value: v, measurement_unit: 'MΩ', deleted_at: null }) as unknown as InspectionResult;
    const m = (i: string, v: string) => ({ id: i + 'm', inspection_id: i, element: 'Sentral', type: 'Spenning', unit: 'V', result: v, deleted_at: null }) as unknown as InspectionMeasurement;
    const t = buildTrends(insp, [r('a', 200), r('b', 120), r('c', 5)], [m('a', '27,4'), m('b', '26,1')]);
    const iso = t.get(resultKey({ item_text: 'Isolasjonsresistans' }))!;
    expect(iso.points.map((p) => p.value)).toEqual([200, 120]);
    expect(trendChange(iso)).toBe(-40);
    expect(t.get(measurementKey({ element: 'sentral', type: 'spenning' }))!.points.map((p) => p.value)).toEqual([27.4, 26.1]);
  });
});
