import { describe, expect, it } from 'vitest';
import { subLine } from '../../components/DetectorList';

describe('detektorliste – linja under adressen', () => {
  it('viser bare sonenavnet når sløyfen står i adressen', () => {
    expect(subLine({ sloyfe: '1', adresse: '1.001', sone: 'BUTIKK 2.ETG' })).toBe('BUTIKK 2.ETG');
  });
  it('Autronica: sløyfen står i adressen «A1 004»', () => {
    expect(subLine({ sloyfe: 'A1', adresse: 'A1 004', sone: 'BUTIKK' })).toBe('BUTIKK');
  });
  it('viser sløyfen når adressen ikke har den, og plassering når den er noe annet enn sonen', () => {
    expect(subLine({ sloyfe: '2', adresse: '17', sone: 'LAGER', plassering: 'Over døra' })).toBe('Sløyfe 2 · LAGER · Over døra');
    expect(subLine({ sloyfe: '1', adresse: '1.002', sone: 'LAGER', plassering: 'LAGER' })).toBe('LAGER');
  });
});
