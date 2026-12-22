/*
 * Forventet elementmotstand for elektrokjeler, ut fra vedlegget «Elektrokjele»:
 *   R = U² / P per element (U = spenningen over elementet, P = effekten til elementet)
 * Måles elementet uten å koble det fra i en trekant, går strømmen også gjennom de to andre:
 *   R målt = R × 2/3
 */
import { toNum } from './multiValue';
import type { InspectionForm } from './types';

export interface BoilerInfo { ohm: number; watt: number; volt: number; delta: boolean; count: number | null }

const watt = (raw: unknown): number | null => { const n = toNum(raw); return n == null || n <= 0 ? null : n < 100 ? n * 1000 : n; };

export function boilerInfo(forms: (Pick<InspectionForm, 'kind' | 'data'> & { deleted_at?: string | null })[]): BoilerInfo | null {
  for (const f of forms) {
    if (f.kind !== 'fields' || f.deleted_at) continue;
    const v = f.data?.values ?? {};
    const p = watt(v.element_effekt); const u = toNum(v.element_spenning);
    if (p == null || u == null || u <= 0) continue;
    const n = toNum(v.antall_elementer);
    return { ohm: (u * u) / p, watt: p, volt: u, delta: /trekant/i.test(v.element_kobling ?? ''), count: n != null && n >= 1 && n <= 60 ? Math.round(n) : null };
  }
  return null;
}

/** Antall elementer fra vedlegget, også når effekt og spenning mangler. */
export const elementCount = (forms: Pick<InspectionForm, 'kind' | 'data'>[]): number | null => {
  for (const f of forms) { const n = f.kind === 'fields' ? toNum(f.data?.values?.antall_elementer) : null; if (n != null && n >= 1 && n <= 60) return Math.round(n); }
  return null;
};

export const expectedOhm = (b: BoilerInfo, connected: boolean) => (connected && b.delta ? (b.ohm * 2) / 3 : b.ohm);
/** Avvik fra forventet i prosent, eller null uten tall. */
export const ohmDiff = (value: unknown, expected: number): number | null => { const n = toNum(value); return n == null ? null : ((n - expected) / expected) * 100; };
/** Større forskjell enn dette vises som et varsel. Ingen avvik lages automatisk. */
export const OHM_WARN = 10;

const f1 = (n: number) => String(Math.round(n * 10) / 10).replace('.', ',');
export const expectedText = (b: BoilerInfo, connected: boolean) =>
  `Forventet ca. ${f1(expectedOhm(b, connected))} Ω per element (${f1(b.watt / 1000)} kW, ${f1(b.volt)} V, målt ${connected ? 'tilkoblet' : 'frakoblet'}${connected && b.delta ? ' i trekant' : ''})`;
