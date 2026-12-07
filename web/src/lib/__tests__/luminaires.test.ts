import { describe, expect, it } from 'vitest';
import { batteryLabel, columnSuggestions, copyRowValues, luminaireLabel, nextNumber, sortByUsage, usageScore, valuesFromLuminaire } from '../luminaires';
import type { Luminaire } from '../types';

const lum = (o: Partial<Luminaire>): Luminaire => ({
  id: 'x', org_id: 'o', produsent: 'Autronica', merke: null, modell: 'Easy LED Light Intelligent', variant: '4P', artnr: '116-SV-37104',
  beskrivelse: null, lystype: ['Ledelys'], batteri: { type: 'LiFePO4', spenning_v: 6.4, kapasitet_mah: 1500 }, data: {}, active: true, ...o,
} as Luminaire);

describe('armaturregister', () => {
  it('Autronica-artnr uten 116-, og «Standard» vises ikke', () => {
    expect(luminaireLabel(lum({}))).toBe('Autronica Easy LED Light Intelligent 4P (SV-37104)');
    expect(luminaireLabel(lum({ produsent: 'Eltek', modell: 'OmniLED', variant: 'Standard', artnr: '290061' }))).toBe('Eltek OmniLED (290061)');
  });
  it('batteri og utfylling', () => {
    expect(batteryLabel(lum({}))).toBe('LiFePO4 6,4 V 1500 mAh');
    const cols = [{ key: 'lystype', label: 'Lystype', type: 'select' as const, options: ['Ledelys', 'Markeringslys'] }];
    expect(valuesFromLuminaire(lum({}), cols, { nr: '3' })).toMatchObject({ nr: '3', lystype: 'Ledelys', armatur_id: 'x' });
    expect(valuesFromLuminaire(lum({ lystype: ['Ledelys', 'Markeringslys'] }), cols, {}).lystype).toBeUndefined();
  });
  it('nylig bruk veier tyngst', () => {
    const now = Date.UTC(2026, 11, 1);
    const day = 86_400_000;
    // A: 200 ganger for 4 år siden. B: 15 ganger siste måned.
    const usage = { a: Array(200).fill(now - 4 * 365 * day), b: Array(15).fill(now - 20 * day) };
    expect(usageScore(usage.a, now)).toBeLessThan(usageScore(usage.b, now));
    const sorted = sortByUsage([{ id: 'a', l: 'Alfa' }, { id: 'c', l: 'Charlie' }, { id: 'b', l: 'Beta' }, { id: 'd', l: 'Bravo' }], (x) => [x.id], (x) => x.l, usage, now);
    expect(sorted.map((x) => x.id)).toEqual(['b', 'a', 'd', 'c']);
  });
  it('forslag og +1 lik', () => {
    const rows = [{ id: '1', status: null, values: { armatur: 'X' } }, { id: '2', status: null, values: { armatur: 'Y' } }, { id: '3', status: null, values: { armatur: 'Y' } }];
    expect(columnSuggestions(rows, 'armatur')).toEqual(['Y', 'X']);
    expect(nextNumber('12')).toBe('13');
    expect(nextNumber('A-07')).toBe('A-08');
    expect(nextNumber('1.09')).toBe('1.10');
    expect(copyRowValues({ id: '1', status: 'ok', values: { nr: '9', armatur: 'X', plassering: 'Gang' } })).toEqual({ nr: '10', armatur: 'X' });
  });
});
