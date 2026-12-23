import type { Discipline, Profile } from './types';

/** Sertifikat på en bruker (migrasjon 57). Tom `disciplines` = gjelder alle fag. */
export interface Certificate {
  id: string; name: string; number?: string | null; valid_from?: string | null; valid_to?: string | null; disciplines?: Discipline[];
}

export const certText = (c: Certificate) => (c.number ? `${c.name} nr. ${c.number}` : c.name);

const day = (x: string) => new Date(x).toLocaleDateString('sv-SE', { timeZone: 'Europe/Oslo' });

/** Sertifikatene som skal stå i rapporten: riktig fag og gyldige den dagen kontrollen ble utført. */
export function reportCertificate(p: Pick<Profile, 'certificates' | 'certificate_no'>, discipline: string, at: string | null): string | null {
  if (!p.certificates) return p.certificate_no; // før migrasjon 57
  const d = day(at ?? new Date().toISOString());
  return p.certificates.filter((c) => (!c.disciplines?.length || c.disciplines.includes(discipline as Discipline))
    && (!c.valid_from || c.valid_from <= d) && (!c.valid_to || c.valid_to >= d)).map(certText).join(', ') || null;
}

/** Utløpt, utløper innen 90 dager eller i orden. */
export function certState(c: Certificate, today = day(new Date().toISOString())): 'utlopt' | 'snart' | 'ok' {
  if (!c.valid_to) return 'ok';
  if (c.valid_to < today) return 'utlopt';
  return (Date.parse(c.valid_to) - Date.parse(today)) / 86400000 <= 90 ? 'snart' : 'ok';
}
