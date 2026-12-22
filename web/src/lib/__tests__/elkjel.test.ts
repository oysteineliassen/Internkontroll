import { describe, expect, it } from 'vitest';
import { boilerInfo, elementCount, expectedOhm, expectedText, ohmDiff } from '../elkjel';
import { initialTemplates } from '../forms';
import { defaultLines, lineKindFor, nextLabel } from '../multiValue';
import type { FormTemplate } from '../types';

const form = (values: Record<string, string>) => ({ kind: 'fields' as const, data: { values } });

describe('elektrokjele', () => {
  it('regner forventet motstand, frakoblet og i trekant', () => {
    const b = boilerInfo([form({}), form({ element_effekt: '5', element_spenning: '230', element_kobling: 'Trekant', antall_elementer: '6' })])!;
    expect(expectedOhm(b, false)).toBeCloseTo(10.58, 2);
    expect(expectedOhm(b, true)).toBeCloseTo(7.05, 2);
    expect(expectedText(b, true)).toBe('Forventet ca. 7,1 Ω per element (5 kW, 230 V, målt tilkoblet i trekant)');
    expect(ohmDiff('7,4', expectedOhm(b, true))!).toBeCloseTo(4.9, 1);
    expect(ohmDiff('', 7)).toBeNull();
  });
  it('stjerne gir samme verdi tilkoblet, watt godtas, og uten tall vises ingenting', () => {
    const b = boilerInfo([form({ element_effekt: '5000', element_spenning: '230', element_kobling: 'Stjerne' })])!;
    expect(expectedOhm(b, true)).toBeCloseTo(10.58, 2);
    expect(boilerInfo([form({ element_effekt: '5' })])).toBeNull();
    expect(elementCount([form({ antall_elementer: '6' })])).toBe(6);
  });
  it('én linje per element', () => {
    expect(lineKindFor('Elementmotstand')).toBe('element');
    expect(lineKindFor('Isolasjonsmotstand elementer')).toBeNull();
    expect(defaultLines('element', 6).map((l) => l.label)).toEqual(['K1', 'K2', 'K3', 'K4', 'K5', 'K6']);
    expect(nextLabel('element', defaultLines('element', 6))).toBe('K7');
    expect(defaultLines('phase').map((l) => l.label)).toEqual(['L1', 'L2', 'L3']);
  });
  it('vedlegget følger malen, også når andre vedlegg kopieres', () => {
    const t = (id: string, x: Partial<FormTemplate>) => ({ id, name: id, kind: 'fields', disciplines: ['elektro'], auto_add: false, is_active: true, definition: {}, ...x }) as FormTemplate;
    const list = [t('Info', { auto_add: true }), t('Elektrokjele', { definition: { with_templates: ['mal'] } }), t('Annet', {})];
    const ids = (x: FormTemplate[]) => x.map((y) => y.id);
    expect(ids(initialTemplates(list, 'elektro', 'mal', null))).toEqual(['Info', 'Elektrokjele']);
    expect(ids(initialTemplates(list, 'elektro', 'annen', null))).toEqual(['Info']);
    expect(ids(initialTemplates(list, 'elektro', 'mal', [{ template_id: 'Info', title: 'Info' }]))).toEqual(['Elektrokjele']);
    expect(ids(initialTemplates(list, 'elektro', 'mal', [{ template_id: 'Elektrokjele', title: 'Elektrokjele' }]))).toEqual([]);
  });
});
