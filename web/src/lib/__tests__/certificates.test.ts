import { describe, expect, it } from 'vitest';
import { certState, reportCertificate, type Certificate } from '../certificates';

const certs: Certificate[] = [
  { id: '1', name: 'NEMKO', number: '80-1', disciplines: ['elektro', 'termografi'] },
  { id: '2', name: 'FG', disciplines: ['brannalarm'], valid_from: '2025-01-01', valid_to: '2026-06-30' },
  { id: '3', name: 'Felles', disciplines: [] },
];
const p = { certificates: certs, certificate_no: 'gammel' };

describe('sertifikater', () => {
  it('velger etter fag og gyldighet på kontrolldagen', () => {
    expect(reportCertificate(p, 'elektro', '2026-05-01T10:00:00Z')).toBe('NEMKO nr. 80-1, Felles');
    expect(reportCertificate(p, 'brannalarm', '2026-06-30T20:00:00Z')).toBe('FG, Felles');
    expect(reportCertificate(p, 'brannalarm', '2026-06-30T22:30:00Z')).toBe('Felles');
    expect(reportCertificate(p, 'brannalarm', '2024-06-30T10:00:00Z')).toBe('Felles');
  });
  it('gammelt felt brukes bare før migrasjonen', () => {
    expect(reportCertificate({ certificate_no: 'gammel' }, 'elektro', null)).toBe('gammel');
    expect(reportCertificate({ certificate_no: 'gammel', certificates: [] }, 'elektro', null)).toBeNull();
  });
  it('varsler før utløp', () => {
    const s = (valid_to: string | null) => certState({ id: 'x', name: 'X', valid_to }, '2026-01-01');
    expect([s(null), s('2025-12-31'), s('2026-01-01'), s('2026-04-01'), s('2026-04-02')]).toEqual(['ok', 'utlopt', 'snart', 'snart', 'ok']);
  });
});
