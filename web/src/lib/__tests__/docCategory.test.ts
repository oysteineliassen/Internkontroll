import { describe, expect, it } from 'vitest';
import { guessCategory } from '../docCategory';

describe('guessCategory', () => {
  it.each([
    ['Plantegning 2. etg.pdf', 'Plantegning'],
    ['tegning_kjeller.png', 'Plantegning'],
    ['Orienteringsplan-bygg-A.pdf', 'Orienteringsplan'],
    ['Brannkonsept rev C.pdf', 'Brannkonsept'],
    ['brannteknisk_konsept.pdf', 'Brannkonsept'],
    ['Styringsmatrise.xlsx', 'Styringsmatrise'],
    ['FDV Autronica BS-420.pdf', 'FDV/datablad'],
    ['datablad røykdetektor.pdf', 'FDV/datablad'],
    ['hendelseslogg 2026.txt', 'Loggfil/konfig'],
    ['Config_20261101.xml', 'Loggfil/konfig'],
    ['anlegg.gfd', 'Loggfil/konfig'],
    ['bilde123.jpg', null],
  ])('%s → %s', (n, c) => expect(guessCategory(n)).toBe(c));
});
