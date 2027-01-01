import { describe, expect, it } from 'vitest';
import { hoursPatch } from '../completion';
import { defaultYear, groupTotals, totals, yearInspections, yearSheet, yearsWith, type YearInspection } from '../yearReport';

const k = (id: string, at: string | null, over: Record<string, unknown> = {}) => ({
  id, status: 'fullfort', deleted_at: null, title: `Kontroll ${id}`, performed_by: 'ola', completed_at: at && new Date(at).toISOString(), planned_year: 2026, planned_month: 5, number: 1,
  installations: { id: 'i', discipline: 'elektro', name: null, buildings: { id: 'b1', name: 'Blokk A', customer_id: 'c', customers: { id: 'c', name: 'Testkunde' } } }, ...over,
}) as unknown as YearInspection;
const brann = { installations: { ...k('x', null).installations, discipline: 'brannalarm' } };
const all = [
  k('b', '2026-12-31T23:30:00', { hours_spent: 7.5 }), k('a', '2026-01-01T00:30:00', { hours_spent: 2.3 }), k('c', '2026-06-01T12:00:00', { hours_spent: null, ...brann }),
  k('kari', '2026-06-02T12:00:00', { performed_by: 'kari', hours_spent: 4 }), k('ingen', '2026-06-03T12:00:00', { performed_by: null }),
  k('ifjor', '2025-12-31T23:30:00', { hours_spent: 9 }), k('pagar', null, { status: 'utkast' }), k('gjenapnet', '2026-04-01T12:00:00', { status: 'utkast' }), k('slettet', '2026-04-01T12:00:00', { deleted_at: 'x' }),
];

describe('årsrapport', () => {
  it('teller fullførte kontroller i året (norsk tid), på den som utførte dem', () => {
    expect(yearInspections(all, { year: 2026, person: 'ola' }).map((x) => x.id)).toEqual(['a', 'c', 'b']);
    expect(yearInspections(all, { year: 2025, person: 'ola' }).map((x) => x.id)).toEqual(['ifjor']);
    expect(yearInspections(all, { year: 2026, person: 'ola', disciplines: ['elektro'] }).map((x) => x.id)).toEqual(['a', 'b']);
    expect(yearsWith(all, 2027)).toEqual([2027, 2026, 2025]);
  });
  it('summerer timer og sier hvor mange som mangler', () => {
    expect(totals(yearInspections(all, { year: 2026, person: 'ola' }))).toEqual({ count: 3, hours: 9.8, missing: 1 });
    expect(groupTotals(yearInspections(all, { year: 2026 }), (x) => x.performed_by)).toEqual([
      { key: 'ola', count: 3, hours: 9.8, missing: 1 }, { key: 'kari', count: 1, hours: 4, missing: 0 }, { key: null, count: 1, hours: 0, missing: 1 }]);
  });
  it('januar til mars foreslår fjoråret', () => {
    expect([new Date(2027, 0, 1), new Date(2027, 2, 31), new Date(2027, 3, 1)].map((d) => defaultYear(d))).toEqual([2026, 2026, 2027]);
  });
  it('Excel: én linje per kontroll med adresse, og sum nederst', () => {
    const s = yearSheet(yearInspections(all, { year: 2026, person: 'ola' }), () => 'Ola', new Map([['b1', { address: 'Testveien 1', postal_code: '0001', city: 'Oslo' }]]));
    expect(s).toHaveLength(5);
    expect(s[1]).toEqual(['01.01.2026', expect.any(String), 'Kontroll a', 'Elektro', 'Testkunde', 'Blokk A', 'Testveien 1, 0001 Oslo', 'Ola', '2,3']);
    expect(s[2][8]).toBe('');
    expect([s[4][0], s[4][1], s[4][8]]).toEqual(['Sum', '3 kontroller', '9,8']);
  });
  it('timer sendes bare når tallet er endret', () => {
    expect(hoursPatch({}, null)).toEqual({});
    expect(hoursPatch({ hours_spent: 4 }, 4)).toEqual({});
    expect(hoursPatch({ hours_spent: 4 }, null)).toEqual({ hours_spent: null });
    expect(hoursPatch({}, 0)).toEqual({ hours_spent: 0 });
  });
});
