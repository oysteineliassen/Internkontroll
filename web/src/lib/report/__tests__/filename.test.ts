import { describe, expect, it } from 'vitest';
import { reportFilename, uniqueName } from '../generate';

describe('reportFilename', () => {
  it('kontrollnr bygg - fag', () => {
    expect(reportFilename('2611', 'Blokk A', 'brannalarm')).toBe('2611 Blokk A - Brannalarm.pdf');
  });
  it('beholder æøå og mellomrom, fjerner ugyldige tegn', () => {
    expect(reportFilename('2612', 'Bjørnstjerne/Ærlig: «Øst»?', 'nodlys')).toMatch(/^2612 Bjørnstjerne Ærlig «Øst» - .+\.pdf$/);
  });
  it('like navn får (2), (3)', () => {
    const taken = new Set<string>();
    expect(uniqueName('2611 Blokk A - Brannalarm.pdf', taken)).toBe('2611 Blokk A - Brannalarm.pdf');
    expect(uniqueName('2611 Blokk A - Brannalarm.pdf', taken)).toBe('2611 Blokk A - Brannalarm (2).pdf');
    expect(uniqueName('2611 Blokk A - Brannalarm.pdf', taken)).toBe('2611 Blokk A - Brannalarm (3).pdf');
  });
});
