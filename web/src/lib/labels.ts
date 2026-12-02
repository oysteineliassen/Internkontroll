import dayjs from 'dayjs';
import type { Deviation, DeviationStatus, Discipline, ResultValue, Role } from './types';

export const DISCIPLINES: { value: Discipline; label: string }[] = [
  { value: 'elektro', label: 'Elektro' },
  { value: 'brannalarm', label: 'Brannalarm' },
  { value: 'nodlys', label: 'Nødlys' },
  { value: 'innbrudd', label: 'Innbruddsalarm' },
  { value: 'adgang', label: 'Adgangskontroll' },
  { value: 'termografi', label: 'Termografering' },
  { value: 'elbillading', label: 'Elbillading' },
  { value: 'solcelle', label: 'Solcelleanlegg' },
  { value: 'reservekraft', label: 'Reservekraft / UPS' },
  { value: 'dorautomatikk', label: 'Dørautomatikk' },
  { value: 'kamera', label: 'Kamera (ITV)' },
  { value: 'porttelefon', label: 'Porttelefon' },
  { value: 'automasjon', label: 'SD-anlegg og automasjon' },
  { value: 'nettverk', label: 'Nettverk og AV' },
];
/** Fag i sjekkpunktbanken. */
export const BANK_FAG: { value: string; label: string }[] = [
  { value: 'felles', label: 'Felles (alle fag)' }, ...DISCIPLINES, { value: 'internkontroll', label: 'Internkontroll (eier/drift)' },
];
export const bankFagLabel = (f: string) => BANK_FAG.find((x) => x.value === f)?.label ?? f;
export const BANK_STATUS: Record<string, { label: string; color: string }> = {
  forslag: { label: 'Forslag', color: 'grape' },
  kandidat: { label: 'Til godkjenning', color: 'yellow' },
  verifiseres: { label: 'Må verifiseres', color: 'orange' },
  godkjent: { label: 'Godkjent', color: 'green' },
  utgatt: { label: 'Utgått', color: 'gray' },
};
export const disciplineLabel = (d: string) => DISCIPLINES.find((x) => x.value === d)?.label ?? d;

export const STATUSES: { value: DeviationStatus; label: string; color: string }[] = [
  { value: 'apen', label: 'Åpen', color: 'red' },
  { value: 'utbedret', label: 'Utbedret', color: 'yellow' },
  { value: 'lukket', label: 'Lukket', color: 'green' },
];
export const statusLabel = (s: string) => STATUSES.find((x) => x.value === s)?.label ?? s;
export const statusColor = (s: string) => STATUSES.find((x) => x.value === s)?.color ?? 'gray';

/** Grad for avvik: 3 = haster (mest alvorlig) … 1 = bør utbedres. null = «Annet» (ikke gradert). */
export const SEVERITIES = [
  { value: '3', label: '3 – Haster', color: 'red' },
  { value: '2', label: '2 – Må utbedres', color: 'orange' },
  { value: '1', label: '1 – Bør utbedres', color: 'yellow' },
];

/**
 * Kategori = type + grad i ett valg (som i Norik):
 * avvik med grad 3/2/1, avvik uten grad («Annet»), observasjon og anbefaling.
 */
export const CATEGORIES = [
  { value: '3', label: '3 – Haster', short: 'Haster', color: 'red', kind: 'avvik', severity: 3 },
  { value: '2', label: '2 – Må utbedres', short: 'Må utbedres', color: 'orange', kind: 'avvik', severity: 2 },
  { value: '1', label: '1 – Bør utbedres', short: 'Bør utbedres', color: 'yellow', kind: 'avvik', severity: 1 },
  { value: 'annet', label: 'Annet (ikke gradert)', short: 'Annet', color: 'gray', kind: 'avvik', severity: null },
  { value: 'observasjon', label: 'Observasjon', short: 'Observasjon', color: 'blue', kind: 'observasjon', severity: null },
  { value: 'anbefaling', label: 'Anbefaling', short: 'Anbefaling', color: 'teal', kind: 'anbefaling', severity: null },
] as const;
export type CategoryValue = (typeof CATEGORIES)[number]['value'];

export function categoryOf(d: { kind?: string | null; severity: number | null }): CategoryValue {
  if (d.kind === 'observasjon' || d.kind === 'anbefaling') return d.kind;
  return d.severity === 3 ? '3' : d.severity === 2 ? '2' : d.severity === 1 ? '1' : 'annet';
}
export const categoryInfo = (d: { kind?: string | null; severity: number | null }) => CATEGORIES.find((c) => c.value === categoryOf(d))!;
export const categoryPatch = (v: CategoryValue) => {
  const c = CATEGORIES.find((x) => x.value === v)!;
  return { kind: c.kind, severity: c.severity };
};
/** Sortering: haster først, observasjon/anbefaling sist. */
export const categoryRank = (d: { kind?: string | null; severity: number | null }) =>
  ({ '3': 6, '2': 5, '1': 4, annet: 3, anbefaling: 2, observasjon: 1 })[categoryOf(d)];

export const severityLabel = (n: number | null) => SEVERITIES.find((x) => x.value === String(n))?.label ?? 'Annet';
export const INSPECTION_STATUS: Record<string, { label: string; color: string }> = {
  planlagt: { label: 'Planlagt', color: 'blue' },
  utkast: { label: 'Pågår', color: 'orange' },
  fullfort: { label: 'Fullført', color: 'green' },
};
/** Intervall for gjentakende kontroller. */
export const INTERVALS = [
  { value: '1', label: 'Hver måned' }, { value: '3', label: 'Hver 3. måned' }, { value: '6', label: 'Hver 6. måned' },
  { value: '12', label: 'Hvert år (12 mnd)' }, { value: '24', label: 'Hvert 2. år (24 mnd)' }, { value: '36', label: 'Hvert 3. år (36 mnd)' },
  { value: '60', label: 'Hvert 5. år (60 mnd)' },
];
export const intervalLabel = (m: number | null | undefined) =>
  !m ? null : m === 12 ? 'hvert år' : m % 12 === 0 ? `hvert ${m / 12}. år` : m === 1 ? 'hver måned' : `hver ${m}. mnd`;

export const MONTHS = ['januar', 'februar', 'mars', 'april', 'mai', 'juni', 'juli', 'august', 'september', 'oktober', 'november', 'desember'];
export const plannedLabel = (k: { planned_month: number | null; planned_year: number | null; planned_date?: string | null }) =>
  k.planned_date ? dayjs(k.planned_date).format('DD.MM.YYYY')
    : k.planned_year ? `${k.planned_month ? MONTHS[k.planned_month - 1] + ' ' : ''}${k.planned_year}` : '–';
type NumberSource = {
  number: number | null; planned_year?: number | null; planned_month?: number | null; planned_date?: string | null;
  completed_at?: string | null; started_at?: string | null; created_at?: string | null;
};

/**
 * Kontrollnummer som i Norik: ÅÅMM for kontrollmåneden (2611 = november 2026).
 * Bruker planlagt måned/år, ellers planlagt dato, utført/startet/opprettet dato.
 */
export function controlNumber(k: NumberSource): string {
  let y = k.planned_year ?? null;
  let m = k.planned_month ?? null;
  if (y == null || m == null) {
    const src = k.planned_date ?? k.completed_at ?? k.started_at ?? k.created_at;
    if (!src) return '–';
    const dd = dayjs(src);
    y = y ?? dd.year();
    m = m ?? dd.month() + 1;
  }
  return `${String(y % 100).padStart(2, '0')}${String(m).padStart(2, '0')}`;
}

/** «2611 (id 12)» – kontrollnummer + unik id (løpenummer fra server). */
export const inspectionNumber = (k: NumberSource) => `${controlNumber(k)} (id ${k.number ?? 'ny'})`;

export const RESULTS: Record<ResultValue, { label: string; color: string }> = {
  ok: { label: 'OK', color: 'green' },
  avvik: { label: 'Avvik', color: 'red' },
  ia: { label: 'IA', color: 'gray' },
  ik: { label: 'Ikke kontrollert', color: 'yellow' },
};

export const ROLES: { value: Role; label: string }[] = [
  { value: 'admin', label: 'Admin' },
  { value: 'tekniker', label: 'Tekniker' },
  { value: 'utbedrer', label: 'Utbedrer (bare egne ordre, i appen)' },
];
export const roleLabel = (r: string) => ({ admin: 'Admin', tekniker: 'Tekniker', utbedrer: 'Utbedrer', kunde: 'Kunde' } as Record<string, string>)[r] ?? r;

export const MEASUREMENT_TYPES = [
  { value: 'none', label: 'Ingen måling' },
  { value: 'number', label: 'Tall' },
  { value: 'text', label: 'Tekst' },
];

export const fmtDate = (d: string | null | undefined) => (d ? dayjs(d).format('DD.MM.YYYY') : '–');
export const fmtDateTime = (d: string | null | undefined) => (d ? dayjs(d).format('DD.MM.YYYY HH:mm') : '–');
export const fmtMoney = (n: number | null | undefined) =>
  n == null ? '–' : new Intl.NumberFormat('nb-NO', { style: 'currency', currency: 'NOK', maximumFractionDigits: 0 }).format(n);

/** Avvik med frist passert og ikke lukket. */
export function isOverdue(d: Pick<Deviation, 'due_date' | 'status'>, today = dayjs().format('YYYY-MM-DD')): boolean {
  return d.status !== 'lukket' && d.due_date != null && d.due_date < today;
}

/** Forfallsstatus for årshjul. */
export function dueState(nextDue: string | null, today = dayjs().format('YYYY-MM-DD'), soonDays = 30): 'overdue' | 'soon' | 'later' | 'none' {
  if (!nextDue) return 'none';
  if (nextDue < today) return 'overdue';
  if (nextDue <= dayjs(today).add(soonDays, 'day').format('YYYY-MM-DD')) return 'soon';
  return 'later';
}

export const devNumber = (d: Pick<Deviation, 'number'>) => (d.number != null ? `#${d.number}` : 'Ny');

export const orderNumber = (w: { number: number | null }) => (w.number != null ? `O-${w.number}` : 'Ny');
export const ORDER_STATUS: Record<string, { label: string; color: string }> = {
  apen: { label: 'Åpen', color: 'orange' },
  lukket: { label: 'Lukket', color: 'green' },
};
