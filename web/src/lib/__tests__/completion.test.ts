import { describe, expect, it } from 'vitest';
import { completionTimes, dayOf, suggestedDay } from '../completion';

const now = new Date('2026-12-27T09:30:00');
const iso = (s: string) => new Date(s).toISOString();

describe('kontrolldato ved fullføring', () => {
  it('første gang: i dag, med klokkeslettet nå', () => {
    const k = { started_at: iso('2026-12-26T08:00:00'), completed_at: null };
    expect(suggestedDay(k, now)).toBe('2026-12-27');
    expect(completionTimes(k, suggestedDay(k, now), now)).toEqual({ completed_at: now.toISOString(), started_at: k.started_at });
  });
  it('gjenåpnet: beholder nøyaktig samme tidspunkt som sist', () => {
    const k = { started_at: iso('2024-03-12T08:00:00'), completed_at: iso('2024-03-12T14:10:00') };
    expect(suggestedDay(k, now)).toBe('2024-03-12');
    expect(completionTimes(k, '2024-03-12', now)).toEqual({ completed_at: k.completed_at, started_at: k.started_at });
    expect(completionTimes(k, null, now).completed_at).toBe(k.completed_at);
  });
  it('datoen kan rettes, og start kan ikke være etter fullført', () => {
    const k = { started_at: iso('2026-12-26T08:00:00'), completed_at: null };
    const r = completionTimes(k, '2026-12-20', now);
    expect(dayOf(r.completed_at)).toBe('2026-12-20');
    expect(r.started_at).toBe(r.completed_at);
    const same = completionTimes({ started_at: iso('2026-12-26T15:00:00'), completed_at: null }, '2026-12-26', now);
    expect(same).toEqual({ completed_at: iso('2026-12-26T15:00:00'), started_at: iso('2026-12-26T15:00:00') });
  });
});
