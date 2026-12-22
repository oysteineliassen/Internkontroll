import { describe, expect, it } from 'vitest';
import { dataForNewInspection, displayValue, isAnswered, isFormEmpty, makeKey, normalizeFlexDate, rowSummary, templatesFor } from '../forms';
import type { FormTemplate } from '../types';

describe('vedlegg', () => {
  it('sjekkliste: tekstspørsmål er besvart når teksten er fylt inn, Ja/Nei når svaret er valgt', () => {
    const d = { answers: { tid: { answer: null, comment: '1:30' }, a: { answer: null, comment: 'Merknad' }, b: { answer: 'nei' as const, comment: '' } } };
    expect([isAnswered({ key: 'tid', type: 'text' }, d), isAnswered({ key: 'a' }, d), isAnswered({ key: 'b' }, d), isAnswered({ key: 'x' }, d)]).toEqual([true, false, true, false]);
  });
  it('nøkkel fra etikett, unik', () => {
    expect(makeKey('Antall sløyfer', [])).toBe('antall_sloyfer');
    expect(makeKey('Type', ['type'])).toBe('type_2');
    expect(makeKey('ΔT (°C)', [])).toBe('t_c');
  });
  it('kopi til ny kontroll beholder verdier og rader, nullstiller status og svar', () => {
    expect(dataForNewInspection('fields', { values: { a: '1' } })).toEqual({ values: { a: '1' } });
    const t = dataForNewInspection('table', { rows: [{ id: 'r1', values: { type: 'Port' }, status: 'avvik' }] });
    expect(t.rows![0].values).toEqual({ type: 'Port' });
    expect(t.rows![0].status).toBeNull();
    expect(t.rows![0].id).not.toBe('r1');
    expect(dataForNewInspection('checklist', { answers: { x: { answer: 'ja', comment: '' } } })).toEqual({ answers: {} });
  });
  it('tomme vedlegg', () => {
    expect(isFormEmpty({ kind: 'fields', data: { values: { a: ' ' } } })).toBe(true);
    expect(isFormEmpty({ kind: 'fields', data: { values: { a: 'x' } } })).toBe(false);
    expect(isFormEmpty({ kind: 'table', data: { rows: [] } })).toBe(true);
    expect(isFormEmpty({ kind: 'checklist', data: { answers: { q: { answer: null, comment: '' } } } })).toBe(true);
    expect(isFormEmpty({ kind: 'checklist', data: { answers: { q: { answer: 'nei', comment: '' } } } })).toBe(false);
  });
  it('radsammendrag og visning', () => {
    const cols = [{ key: 'type', label: 'Type', type: 'text' as const }, { key: 'merke', label: 'Merke', type: 'text' as const }];
    expect(rowSummary(cols, { id: 'r', values: { type: 'Port', merke: 'Test' }, status: null })).toBe('Port · Test');
    expect(displayValue({ key: 'x', label: 'x', type: 'yesno' }, 'ja')).toBe('Ja');
    expect(displayValue({ key: 'x', label: 'x', type: 'date' }, '2026-11-29')).toBe('29.11.2026');
  });
  it('maler for fag', () => {
    const t = (d: string[], active = true) => ({ disciplines: d, is_active: active }) as FormTemplate;
    expect(templatesFor([t([]), t(['brannalarm']), t(['nodlys']), t(['brannalarm'], false)], 'brannalarm')).toHaveLength(2);
  });
});

describe('datofelt: år, måned og år, eller full dato', () => {
  it('normaliserer', () => {
    expect(normalizeFlexDate('2023')).toBe('2023');
    expect(normalizeFlexDate('3.2023')).toBe('03.2023');
    expect(normalizeFlexDate('03/2023')).toBe('03.2023');
    expect(normalizeFlexDate('15.3.2023')).toBe('2023-03-15');
    expect(normalizeFlexDate('15.03.23')).toBe('2023-03-15');
    expect(normalizeFlexDate('2023-03-15')).toBe('2023-03-15');
    expect(normalizeFlexDate(' ')).toBe('');
    expect(normalizeFlexDate('ukjent')).toBe('ukjent');
    expect(normalizeFlexDate('13.2023')).toBe('13.2023');
  });
});
