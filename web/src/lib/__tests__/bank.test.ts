import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { searchBank } from '../bank';
import type { CheckpointBankItem } from '../types';

// Samme punkter som migrasjon 16 legger inn
const raw = JSON.parse(readFileSync(resolve(__dirname, '../../../../tools/sjekklister/sjekkpunktbank_v2.json'), 'utf8')) as { items: Record<string, never>[] };
const bank = raw.items.map((it: Record<string, unknown>, i) => ({
  id: String(it.code), code: it.code, fag: it.fag, area: it.modul, sort_order: i, text: it.text, applies_when: it.gjelder, guidance: it.guidance,
  criterion: it.kriterium, keywords: it.keywords, status: 'kandidat', deleted_at: null,
}) as unknown as CheckpointBankItem);
const top = (q: string, fag?: string) => searchBank(bank, q, fag).slice(0, 3).map((h) => h.item.code);

describe('søk i sjekkpunktbanken', () => {
  it('skiller relé/utgang fra faktisk mottak', () => {
    expect(top('Relé trekker, alarm ikke mottatt')).toEqual(expect.arrayContaining(['BA-05', 'BS-13']));
  });
  it('finner endret dekning etter ombygging, ikke bare defekt armatur', () => {
    expect(top('Nødlysarmatur utgått etter ombygging')[0]).toBe('NL-25');
  });
  it('skiller pådrag fra fysisk ytelse', () => {
    expect(top('Fullt pådrag, lite varme')[0]).toBe('AU-04');
  });
  it('skiller utløsning fra fysisk sluttstilling', () => {
    expect(top('Dørmagnet slipper, men branndør lukker ikke').slice(0, 2).sort()).toEqual(['BS-01', 'BS-15']);
  });
  it('ingen tilgang gir punktet om å beholde omfanget', () => {
    expect(top('Ingen tilgang til rommet')).toContain('FE-13');
  });
  it('kode og synonymer', () => {
    expect(top('bs-02')[0]).toBe('BS-02');
    expect(top('kac')).toContain('BS-11');
    expect(top('backup')).toContain('AD-06');
  });
  it('fagfilter tar med felles punkter', () => {
    const codes = searchBank(bank, '', 'elbillading', 999).map((h) => h.item.fag);
    expect(new Set(codes)).toEqual(new Set(['elbillading', 'felles']));
  });
  it('uten søk: sortert etter kode, tall som tall', () => {
    const codes = searchBank(bank, '', 'brannalarm', 999).map((h) => h.item.code as string);
    const ba = codes.filter((c) => c.startsWith('BA-'));
    expect(ba.slice(0, 3)).toEqual(['BA-01', 'BA-02', 'BA-03']);
    expect(codes.indexOf('BA-01')).toBeLessThan(codes.findIndex((c) => c.startsWith('FE-')));
    const mix = [{ code: 'BA-10' }, { code: null }, { code: 'BA-2' }].map((x, i) => ({ ...bank[0], ...x, id: String(i), fag: 'brannalarm' }) as unknown as CheckpointBankItem);
    expect(searchBank(mix, '', 'brannalarm').map((h) => h.item.code)).toEqual(['BA-2', 'BA-10', null]);
  });
});
