import { describe, expect, it } from 'vitest';
import { describeCounts } from '../../offline/syncLabels';

describe('oppsummering av synk', () => {
  it('entall/flertall, viktigst først', () => {
    expect(describeCounts({ inspection_results: 20, deviations: 5, inspections: 1 })).toBe('5 avvik, 20 sjekkpunkter og 1 kontroll');
    expect(describeCounts({ inspection_measurements: 1 })).toBe('1 måling');
    expect(describeCounts({})).toBe('');
  });
  it('mange typer kortes ned', () => {
    expect(describeCounts({ deviations: 1, inspection_results: 2, inspections: 3, inspection_measurements: 4, customers: 5, buildings: 6 }))
      .toBe('1 avvik, 2 sjekkpunkter, 3 kontroller, 4 målinger og 2 andre typer');
  });
});
