import { describe, expect, it } from 'vitest';
import type { InspectionMeasurement, InspectionResult } from "../types";
import { isOutside, measurementLinesFor, measurementPlan, measurementPrefill } from '../measurements';

const r = (id: string, sort: number, mt = 'number') => ({ id, item_text: `Punkt ${id}`, measurement_type: mt, measurement_unit: 'V', limit_min: 207, limit_max: 253, sort_order: sort }) as unknown as InspectionResult;
const m = (id: string, rid: string | null, result: string | null, extra = {}) =>
  ({ id, inspection_result_id: rid, element: null, type: 'Nettspenning', unit: 'V', result, min_result: '207', max_result: '253', sort_order: 0, ...extra }) as unknown as InspectionMeasurement;

describe('målinger', () => {
  it('planlagte målepunkter i sjekklisterekkefølge, deretter generelle', () => {
    const plan = measurementPlan([r('b', 20), r('a', 10), r('x', 5, 'none')], [m('m1', 'b', '230'), m('g', null, '1')]);
    expect(plan.map((p) => `${p.result?.id ?? '-'}:${p.measurement?.id ?? '-'}`)).toEqual(['a:-', 'b:m1', '-:g']);
  });
  it('utenfor grense, også for flere verdier', () => {
    expect(isOutside(m('1', null, '199'))).toBe(true);
    expect(isOutside(m('1', null, '230'))).toBe(false);
    expect(isOutside(m('1', null, 'x', { min_result: '12,4', max_result: null, result_values: { lines: [{ label: 'Batteri 1', value: 13 }, { label: 'Batteri 2', value: '11,9' }] } }))).toBe(true);
  });
  it('avvikstekst og forhåndsutfylling', () => {
    expect(measurementLinesFor('b', [m('m1', 'b', '199'), m('m2', 'b', null)])).toEqual(['Målt: Nettspenning: 199 V (min 207, maks 253)']);
    expect(measurementPrefill(r('a', 1))).toEqual({ type: 'Punkt a', unit: 'V', min_result: '207', max_result: '253' });
  });
});
