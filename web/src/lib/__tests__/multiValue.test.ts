import { describe, expect, it } from 'vitest';
import { batteryCalc, batteryCalcSteps, lineKindFor, linesText, parseCapacityAh, readMulti, toAmps } from '../multiValue';
import { choiceOf, choicePatch, categoryInfo } from '../labels';

describe('flere verdier og batterikalkulator', () => {
  it('kjenner igjen batterispenning og strømtrekk', () => {
    expect(lineKindFor('Batterispenning')).toBe('battery');
    expect(lineKindFor('Strømtrekk fra batteri (hvile)')).toBe('current');
    expect(lineKindFor('Nettspenning')).toBeNull();
  });
  it('leser kapasitet fra skjemaet og regner om mA', () => {
    expect(parseCapacityAh('12V/7,5Ah')).toBe(7.5);
    expect(parseCapacityAh('ukjent')).toBeNull();
    expect(toAmps(190, 'mA')).toBeCloseTo(0.19);
    expect(toAmps(0.19, 'A')).toBeCloseTo(0.19);
  });
  it('NS 3960: C20 > 30 × I1 + 0,5 × I2 (24 t)', () => {
    const c = batteryCalc({ lines: [{ label: 'Hvile', value: 190 }, { label: 'Alarm', value: 600 }] }, 'mA', 7.5)!;
    expect(c.rest).toBeCloseTo(5.7);
    expect(c.alarm).toBeCloseTo(0.3);
    expect(c.required).toBeCloseTo(6.0);
    expect(c.ok).toBe(true);
    expect(batteryCalcSteps(c).at(-1)).toBe('Krav: C20 > 5,7 + 0,3 = 6 Ah');
  });
  it('alarm ikke målt → samme som hvile; 12 t bruker 15', () => {
    const c = batteryCalc({ lines: [{ label: 'Hvile', value: '190' }, { label: 'Alarm', value: null }], hours: 12 }, 'mA', null)!;
    expect(c.i2FromI1).toBe(true);
    expect(c.required).toBeCloseTo(15 * 0.19 + 0.5 * 0.19);
    expect(c.ok).toBeNull();
    expect(batteryCalc({ lines: [{ label: 'Hvile', value: 400 }] }, 'mA', 7.5)!.ok).toBe(false);
  });
  it('tekst og eldre lagringsformat', () => {
    expect(linesText([{ label: 'Batteri 1', value: 13.82 }, { label: 'Batteri 2', value: '13,84' }], 'V')).toBe('Batteri 1: 13,82 V · Batteri 2: 13,84 V');
    expect(readMulti([{ label: 'A', value: 1 }])?.lines).toHaveLength(1);
  });
});

describe('AG/TG henger sammen med tallgraden', () => {
  it('AG2 = grad 2, TG3 = grad 3, 0 = observasjon, IU = uten grad', () => {
    expect(choicePatch('AG2')).toEqual({ kind: 'avvik', severity: 2, grade_code: 'AG2' });
    expect(choicePatch('TG0')).toEqual({ kind: 'observasjon', severity: null, grade_code: 'TG0' });
    expect(choicePatch('AGIU')).toEqual({ kind: 'avvik', severity: null, grade_code: 'AGIU' });
    expect(categoryInfo({ kind: 'avvik', severity: 3, grade_code: 'TG3' }).value).toBe('3'); // filter på 3 treffer TG3
    expect(categoryInfo({ kind: 'avvik', severity: 3, grade_code: 'TG3' }).label).toBe('TG3 – Alvorlig avvik');
    expect(choiceOf({ kind: 'avvik', severity: 2, grade_code: null })).toBe('2');
  });
  it('sender ikke grade_code når den ikke brukes og raden ikke har feltet', () => {
    expect(choicePatch('2')).toEqual({ kind: 'avvik', severity: 2 });
    expect(choicePatch('2', { grade_code: 'AG2' })).toEqual({ kind: 'avvik', severity: 2, grade_code: null });
  });
});
