import { describe, expect, it } from 'vitest';
import { blanksToNull, editable, statusPatch } from '../db';
import { targetSize } from '../images';
import { controlNumber, dueState, isOverdue } from '../labels';

describe('statusPatch', () => {
  const open = { status: 'apen' as const, closed_at: null, closed_by: null };
  it('lukking setter closed_at og closed_by', () => {
    expect(statusPatch(open, 'lukket', 'u1', '2026-11-29T10:00:00Z')).toEqual({ status: 'lukket', closed_at: '2026-11-29T10:00:00Z', closed_by: 'u1' });
  });
  it('gjenåpning fjerner closed_at', () => {
    const closed = { status: 'lukket' as const, closed_at: '2026-01-01T00:00:00Z', closed_by: 'u0' };
    expect(statusPatch(closed, 'apen', 'u1')).toEqual({ status: 'apen', closed_at: null, closed_by: null });
  });
  it('allerede lukket beholder opprinnelig lukketid', () => {
    const closed = { status: 'lukket' as const, closed_at: '2026-01-01T00:00:00Z', closed_by: 'u0' };
    expect(statusPatch(closed, 'lukket', 'u1').closed_at).toBe('2026-01-01T00:00:00Z');
  });
});

describe('frister', () => {
  it('forfalt avvik', () => {
    expect(isOverdue({ status: 'apen', due_date: '2026-11-01' }, '2026-11-29')).toBe(true);
    expect(isOverdue({ status: 'lukket', due_date: '2026-11-01' }, '2026-11-29')).toBe(false);
    expect(isOverdue({ status: 'apen', due_date: '2026-11-29' }, '2026-11-29')).toBe(false);
    expect(isOverdue({ status: 'apen', due_date: null }, '2026-11-29')).toBe(false);
  });
  it('årshjul-status', () => {
    expect(dueState('2026-11-01', '2026-11-29')).toBe('overdue');
    expect(dueState('2026-12-15', '2026-11-29')).toBe('soon');
    expect(dueState('2027-06-01', '2026-11-29')).toBe('later');
    expect(dueState(null, '2026-11-29')).toBe('none');
  });
});

describe('skjemahjelpere', () => {
  it('tomme strenger blir null', () => {
    expect(blanksToNull({ a: '', b: ' ', c: 'x', d: 0 })).toEqual({ a: null, b: null, c: 'x', d: 0 });
  });
  it('serverfelt fjernes før lagring', () => {
    const out = editable({ id: '1', org_id: 'o', number: 5, updated_at: 'x', title: 'T' } as Record<string, unknown>);
    expect(out).toEqual({ title: 'T' });
  });
});

describe('bildestørrelse', () => {
  it('lengste side maks 2000', () => {
    expect(targetSize(4000, 3000)).toEqual({ width: 2000, height: 1500 });
    expect(targetSize(800, 600)).toEqual({ width: 800, height: 600 });
  });
});

describe('kontrollnummer (ÅÅMM som i Norik)', () => {
  it('fra planlagt måned/år', () => expect(controlNumber({ number: 1, planned_year: 2026, planned_month: 11 })).toBe('2611'));
  it('fra dato når plan mangler', () => expect(controlNumber({ number: 1, completed_at: '2027-03-05T10:00:00Z' })).toBe('2703'));
  it('ensifret måned får null foran', () => expect(controlNumber({ number: 1, planned_year: 2030, planned_month: 1 })).toBe('3001'));
});
