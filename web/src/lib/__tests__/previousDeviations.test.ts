import { describe, expect, it } from 'vitest';
import { belongsTo, isStillOpen, previousDeviations, stillOpenText } from '../previousDeviations';
import type { Deviation, DeviationAction, Inspection } from '../types';

const k = { id: 'k', started_at: '2026-11-10T08:00:00Z', created_at: '2026-01-01T08:00:00Z', completed_at: null, planned_year: 2026, planned_month: 11, number: 7 } as unknown as Inspection;
const dev = (id: string, x: object = {}) => ({ id, inspection_id: 'gammel', status: 'apen', kind: 'avvik', severity: 1, number: 1, created_at: '2025-11-10T08:00:00Z', closed_at: null, deleted_at: null, ...x }) as unknown as Deviation;
const act = (id: string, d: string, x: object = {}) => ({ id, deviation_id: d, new_status: 'apen', comment: stillOpenText(k), performed_at: '2026-11-10T09:00:00+00:00', deleted_at: null, ...x }) as unknown as DeviationAction;
const now = '2026-11-10T12:00:00Z';
const answers = (devs: Deviation[], acts: DeviationAction[], insp = k) => previousDeviations(insp, devs, acts, now).map((x) => [x.deviation.id, x.answer]);

describe('avvik fra før i en kontroll', () => {
  it('tar med åpne avvik fra før, ikke avvik fra denne kontrollen, slettede eller de som var utbedret fra før', () => {
    expect(answers([
      dev('gammel'), dev('uten kontroll', { inspection_id: null }), dev('denne', { inspection_id: 'k' }), dev('underveis', { inspection_id: null, created_at: '2026-11-10T10:00:00Z' }),
      dev('slettet', { deleted_at: now }), dev('lukket før', { status: 'utbedret', closed_at: '2026-05-01T08:00:00Z' }),
    ], [])).toEqual([['gammel', null], ['uten kontroll', null]]);
  });
  it('høyeste grad først, observasjoner sist', () => {
    expect(answers([dev('obs', { kind: 'observasjon' }), dev('lav'), dev('haster', { severity: 3 }), dev('ugradert', { severity: null })], []).map((x) => x[0])).toEqual(['haster', 'lav', 'ugradert', 'obs']);
  });
  it('svaret gjelder bare denne kontrollen, og kan angres', () => {
    const d = [dev('d')];
    expect(answers(d, [act('a', 'd')])).toEqual([['d', 'apen']]);
    expect(answers(d, [act('a', 'd', { performed_at: '2025-12-01T09:00:00Z' })])).toEqual([['d', null]]);
    expect(answers(d, [act('a', 'd', { deleted_at: now })])).toEqual([['d', null]]);
    // Gjenåpnet på nettsiden, eller en vanlig utbedring, er ikke et svar i kontrollen
    expect(answers(d, [act('a', 'd', { comment: null }), act('b', 'd', { new_status: null, comment: 'Bestilt deler' })])).toEqual([['d', null]]);
    expect(answers([dev('d', { status: 'utbedret', closed_at: '2026-11-10T09:30:00+00:00' })], [])).toEqual([['d', 'utbedret']]);
  });
  it('planlagt kontroll: alt er fra før og ubesvart', () => {
    const planned = { ...k, started_at: null } as Inspection;
    expect(answers([dev('d'), dev('uten kontroll', { inspection_id: null, created_at: '2026-06-01T08:00:00Z' }), dev('lukket', { status: 'utbedret', closed_at: '2026-06-01T08:00:00Z' })], [act('a', 'd', { performed_at: '2026-06-01T08:00:00Z' })], planned))
      .toEqual([['d', null], ['uten kontroll', null]]);
  });
  it('teksten på handlingen kjennes igjen', () => {
    expect(stillOpenText(k)).toMatch(/^Fortsatt åpent ved kontroll \S+$/);
    expect(isStillOpen({ new_status: 'apen', comment: stillOpenText(k) })).toBe(true);
    expect(isStillOpen({ new_status: 'utbedret', comment: stillOpenText(k) })).toBe(false);
    expect(belongsTo({ inspection_id: 'k', created_at: null as unknown as string }, k)).toBe(true);
  });
});
