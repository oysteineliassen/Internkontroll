import { describe, expect, it } from 'vitest';
import { coverage, detectorIdentity, fromSheet, mergeImport, sortDetectors, toSheet, toggleTested } from '../detectors';
import { parseCsv, parseXlsx, toCsv, toXlsx } from '../sheet';
import { dataForNewInspection } from '../forms';
import type { DetectorRow, FormData, FormField } from '../types';

const COLS: FormField[] = [
  { key: 'sloyfe', label: 'Sløyfe', type: 'text' }, { key: 'adresse', label: 'Adresse', type: 'text' }, { key: 'type', label: 'Type', type: 'select' },
  { key: 'sone', label: 'Sone', type: 'text' }, { key: 'plassering', label: 'Plassering', type: 'text' },
];
const row = (adresse: string, type: string, last: string | null = null, tested = false): DetectorRow =>
  ({ id: adresse, values: { adresse, type }, tested, last_tested: last });

describe('detektorliste', () => {
  it('sorterer naturlig etter adresse, og etter sist testet (aldri først)', () => {
    const rows = [row('1.010', 'Røyk', '2025-01-01'), row('1.002', 'Røyk', '2024-01-01'), row('2.001', 'Røyk')];
    expect(sortDetectors(rows, 'adresse').map((r) => r.id)).toEqual(['1.002', '1.010', '2.001']);
    // Sløyfe sorteres først: sløyfe 2 før sløyfe 10
    const looped = [{ ...row('a', 'Røyk'), values: { sloyfe: '10', adresse: '001' } }, { ...row('b', 'Røyk'), values: { sloyfe: '2', adresse: '050' } }];
    expect(sortDetectors(looped, 'adresse').map((r) => r.id)).toEqual(['b', 'a']);
    expect(sortDetectors(rows, 'sist_testet').map((r) => r.id)).toEqual(['2.001', '1.002', '1.010']);
  });
  it('telling mot mål: manuelle 100 %, detektorer 10 % eller 25 %', () => {
    const rows = [row('1', 'Manuell melder', null, true), row('2', 'Manuell melder'),
      ...Array.from({ length: 10 }, (_, i) => row(`d${i}`, 'Røyk', null, i === 0)), row('s', 'Sirene/klokke')];
    const c = coverage({ rows });
    expect(c.manual).toMatchObject({ tested: 1, total: 2, target: 100, ok: false });
    expect(c.detectors).toMatchObject({ tested: 1, total: 10, target: 10, ok: true });
    expect(coverage({ rows, cannot_scan: true }).detectors).toMatchObject({ target: 25, ok: false });
  });
  it('avkrysning setter dato, og gjenoppretter forrige ved angring', () => {
    const r = toggleTested(row('1', 'Røyk', '2024-05-01'), '2026-12-03');
    expect(r).toMatchObject({ tested: true, last_tested: '2026-12-03', prev_tested: '2024-05-01' });
    expect(toggleTested(r, '2026-12-03')).toMatchObject({ tested: false, last_tested: '2024-05-01' });
  });
  it('neste kontroll: liste og sist testet beholdes, avkrysning nullstilles', () => {
    const next = dataForNewInspection('detectors', { rows: [row('1', 'Røyk', '2026-12-03', true)], cannot_scan: true } as unknown as FormData);
    expect(next.rows?.[0]).toMatchObject({ tested: false, last_tested: '2026-12-03' });
    expect(next.cannot_scan).toBe(true);
  });
  it('eksport og import (CSV og Excel) gir samme liste; import slår sammen på adresse', () => {
    const rows = [{ ...row('1.001', 'Røyk', '2026-01-15'), values: { sloyfe: '1', adresse: '1.001', type: 'Røyk', sone: '3', plassering: 'Gang; 2. etg' } }];
    const sheet = toSheet(COLS, rows);
    for (const back of [parseCsv(toCsv(sheet)), parseXlsx(toXlsx(sheet))]) {
      const { rows: imp, unknown } = fromSheet(COLS, back);
      expect(unknown).toEqual([]);
      expect(imp[0].values).toEqual(rows[0].values);
      expect(imp[0].last_tested).toBe('2026-01-15');
    }
    const merged = mergeImport([row('1.001', 'Varme', '2025-01-01')], [row('1.001', 'Røyk'), row('1.002', 'Røyk')]);
    expect(merged.map((r) => [r.values.adresse, r.values.type, r.last_tested])).toEqual([['1.001', 'Røyk', '2025-01-01'], ['1.002', 'Røyk', null]]);
    // Ny innlesing med Autronica-adresse «A1 001» oppdaterer «1.001» (beholder testet-dato) i stedet for å lage dobbelt
    const again = mergeImport(merged, [row('A1 001', 'Røyk')]);
    expect(again.map((r) => [r.values.adresse, r.last_tested])).toEqual([['A1 001', '2025-01-01'], ['1.002', null]]);
  });
  describe('én sone per detektor og samme adresse på alle', () => {
    const z = (sone: string, plassering: string, last: string | null = null): DetectorRow => ({ id: `s${sone}`, values: { adresse: '1', type: 'Røyk', sone, plassering }, tested: false, last_tested: last });
    const rows = [z('10', 'Kontor'), z('2', 'Korridor', '2025-01-01'), z('1', 'Gang')];
    it('bruker sonen, i naturlig rekkefølge', () => {
      expect(detectorIdentity(rows)).toBe('sone');
      expect(sortDetectors(rows, 'sone').map((r) => r.values.sone)).toEqual(['1', '2', '10']);
      expect(sortDetectors(rows, 'sist_testet').map((r) => r.values.sone)).toEqual(['1', '10', '2']);
      expect(toSheet(COLS, rows).slice(1).map((r) => r[3])).toEqual(['1', '2', '10']);
    });
    it('vanlige anlegg med flere detektorer per sone bruker fortsatt adressen', () => {
      expect(detectorIdentity([row('1.001', 'Røyk'), row('1.002', 'Røyk')].map((r) => ({ ...r, values: { ...r.values, sone: 'BUTIKK' } })))).toBe('adresse');
      expect(detectorIdentity([])).toBe('adresse');
    });
    it('ny innlesing oppdaterer riktig rad og beholder dato, uten å overskrive de andre', () => {
      const merged = mergeImport(rows, [z('1', 'Gang ved toalett'), z('2', 'Korridor'), z('10', 'Kontor'), z('11', 'Lager')]);
      expect(sortDetectors(merged, 'sone').map((r) => [r.values.sone, r.values.plassering, r.last_tested])).toEqual([
        ['1', 'Gang ved toalett', null], ['2', 'Korridor', '2025-01-01'], ['10', 'Kontor', null], ['11', 'Lager', null]]);
    });
    it('første innlesing i en liste med én slik detektor lager ikke feil treff', () => {
      const merged = mergeImport([z('2', 'Korridor', '2025-01-01')], [z('1', 'Gang'), z('2', 'Korridor')]);
      expect(sortDetectors(merged, 'sone').map((r) => [r.values.sone, r.last_tested])).toEqual([['1', null], ['2', '2025-01-01']]);
    });
  });
  it('deler felles «Sone/sløyfe» ved import', () => {
    const { rows, unknown } = fromSheet(COLS, [['Adresse', 'Type', 'Sone/sløyfe', 'Plassering', 'Sist testet'],
      ['1', 'Røykdetektor', 'SAKRISTIET / Sløyfe 1', 'SAKRISTIET', ''], ['12', 'Manuell melder', 'MANUELLE MELDERE / Sløyfe 1', 'M.M SAKRISTIET', '14.03.2025']]);
    expect(unknown).toEqual([]);
    expect(rows[0].values).toEqual({ adresse: '1', type: 'Røykdetektor', sone: 'SAKRISTIET', sloyfe: '1', plassering: 'SAKRISTIET' });
    expect(rows[1].last_tested).toBe('2025-03-14');
  });
  it('kjenner igjen vanlige overskrifter fra sentraleksport', () => {
    const { rows } = fromSheet(COLS, [['Loop', 'Address', 'Type', 'Zone', 'Location'], ['2', '2.014', 'Optisk røyk', '7', 'Kjøkken']]);
    expect(rows[0].values).toEqual({ sloyfe: '2', adresse: '2.014', type: 'Optisk røyk', sone: '7', plassering: 'Kjøkken' });
  });
});
