import { describe, expect, it } from 'vitest';
import { batteryLabel, columnSuggestions, copyRowValues, luminaireLabel, nextNumber, byLikeness, sortByUsage, usageScore, valuesFromLuminaire, luminaireSuggestions } from '../luminaires';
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
  it('batterikjemien er alltid med', () => {
    expect(batteryLabel(lum({ batteri: { type: 'LiFePO4', tekst: '3,2 V / 2 Ah (8 t nøddrift: 2 stk)' } }))).toBe('LiFePO4 3,2 V / 2 Ah (8 t nøddrift: 2 stk)');
    expect(batteryLabel(lum({ batteri: { type: 'NiMH', tekst: '4,8V NiMH' } }))).toBe('4,8V NiMH');
    expect(batteryLabel(lum({ batteri: { type: 'Bly', spenning_v: 12, kapasitet_mah: 7000, antall: 2 } }))).toBe('Bly 2 × 12 V 7000 mAh');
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
    expect(copyRowValues({ id: '1', status: null, values: { nr: '1-01' } }, ['1-01', '1-02', '1-03', '1-05']).nr).toBe('1-04');
  });
});

describe('armaturforslag', () => {
  const cols = [{ key: 'armatur', label: 'Armatur', type: 'text' }, { key: 'batteri', label: 'Batteri', type: 'text' }] as never;
  const now = Date.parse('2026-12-01T00:00:00Z');
  const form = (insp: string, armatur: string, at = '2026-10-01T00:00:00Z') =>
    ({ inspection_id: insp, definition: { columns: cols }, data: { rows: [{ values: { armatur, batteri: 'NiMH 3,6 V' } as Record<string, string> }, { values: { armatur } as Record<string, string> }] }, updated_at: at });
  const reg = [lum({ produsent: 'Autronica', modell: 'Easy', variant: null, artnr: null })];
  it('forslag først etter 3 kontroller siste 12 mnd, ikke for registrerte eller avviste', () => {
    const f = [form('k1', 'Beghelli Formula 65'), form('k2', 'beghelli formula-65'), form('k3', 'Autronica Easy')];
    expect(luminaireSuggestions(f, reg, [], now)).toEqual([]);
    const f2 = [...f, form('k4', 'Beghelli Formula 65')];
    expect(luminaireSuggestions(f2, reg, [], now)).toMatchObject([{ armatur: 'Beghelli Formula 65', batteri: 'NiMH 3,6 V', inspections: 3 }]);
    expect(luminaireSuggestions(f2, reg, ['Beghelli Formula 65'], now)).toEqual([]);
    expect(luminaireSuggestions([...f, form('k4', 'Beghelli Formula 65', '2025-10-01T00:00:00Z')], reg, [], now)).toEqual([]);
  });
  it('bare helt like eller koblede navn regnes som kjent', () => {
    const uni = lum({ id: 'u', produsent: 'Eltek', modell: 'UniLED', variant: 'Enkeltsidig', artnr: '290057' });
    const kombi = lum({ id: 'k', produsent: 'Eltek', modell: 'UniLED Kombi 10Y', variant: 'Standard', artnr: '138057.10' });
    const three = (n: string) => ['a', 'b', 'c'].map((k) => form(k, n));
    const found = (n: string, reg2: Luminaire[]) => luminaireSuggestions(three(n), reg2, [], now).length;
    for (const n of ['Eltek UniLED Enkeltsidig', 'eltek uniled enkeltsidig (290057)', 'Eltek UniLED Kombi 10Y']) expect(found(n, [uni, kombi])).toBe(0);
    // Mangler variant, eller små forskjeller: spør
    for (const n of ['Eltek UniLED', 'Eltek UniLED 10y', 'Eltek UniLED Kombi', 'Eltek UniLED Enkeltsidig 2']) expect(found(n, [uni, kombi])).toBe(1);
    // To med samme navn og ulikt artikkelnummer: spør
    expect(found('Eltek UniLED Enkeltsidig', [uni, { ...uni, id: 'u2', artnr: '290058' }])).toBe(1);
    expect(found('Eltek UniLED', [{ ...uni, data: { aliaser: ['Eltek UniLED'] } }, kombi])).toBe(0);
    expect(byLikeness('Eltek UniLED Kombi', [uni, kombi])[0].id).toBe('k');
    expect(byLikeness('Eltek UniLED 10y', [uni, kombi])[0].id).toBe('k');
    expect(byLikeness('Eltek UniLED', [kombi, uni])[0].id).toBe('u');
  });
});
