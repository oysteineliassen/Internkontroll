import { describe, expect, it } from 'vitest';
import { applyImport, importRows, panelImportTarget } from '../panelImport/apply';
import type { PanelImport } from '../panelImport/types';
import type { FormField } from '../types';

const f = (...keys: string[]) => keys.map((key) => ({ key, label: key, type: 'text' })) as FormField[];
const result = {
  format: 'Test', site: '', notes: [],
  panel: { fabrikat: 'Autronica', sentraltype: 'BS-200', antall_detektorer: '94' },
  detectors: [{ sloyfe: '1', adresse: '1.001', type: 'Røyk', sone: '1', plassering: 'Gang' }],
  controls: [{ styring: 'Heis', adresse: '3.012', utlost_av: 'Alle soner' }],
} as unknown as PanelImport;

describe('sentralfil til flere vedlegg', () => {
  it('finner mål og forhåndsvalg', () => {
    expect(panelImportTarget('detectors', [])).toBe('detectors');
    expect(panelImportTarget('table', f('styring', 'utlost_av'))).toBe('controls');
    expect(panelImportTarget('fields', f('fabrikat', 'sentraltype', 'antall_detektorer'))).toBe('panel');
    expect(panelImportTarget('table', f('type'))).toBeNull();
    const p = importRows('panel', result, f('fabrikat', 'sentraltype', 'antall_detektorer'), { antall_detektorer: '90' });
    expect(p.filter((r) => r.__on).map((r) => r.key)).toEqual(['fabrikat', 'sentraltype']); // antall bare når tomt
  });
  it('fyller styringer på adresse og legger til nye', () => {
    const d = applyImport('controls', { rows: [{ id: 'a', values: { styring: 'Branndører', adresse: '3.012' }, status: 'ok' }] }, [
      { styring: 'Heis', adresse: '3.012', utlost_av: 'Alle soner' }, { styring: 'Vent', adresse: '4.001', utlost_av: 'Sone 2' },
    ]);
    expect(d.rows).toHaveLength(2);
    expect(d.rows![0]).toMatchObject({ id: 'a', status: 'ok', values: { styring: 'Heis', utlost_av: 'Alle soner' } });
  });
});
