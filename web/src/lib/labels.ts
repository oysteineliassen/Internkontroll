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
  { value: 'utbedret', label: 'Utbedret', color: 'green' },
];
/** «Lukket» (eldre data) vises som Utbedret – samme status. */
const normStatus = (s: string) => (s === 'lukket' ? 'utbedret' : s);
export const statusLabel = (s: string) => STATUSES.find((x) => x.value === normStatus(s))?.label ?? s;
export const statusColor = (s: string) => STATUSES.find((x) => x.value === normStatus(s))?.color ?? 'gray';
export const isClosedDev = (d: { status: string }) => d.status !== 'apen';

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

/**
 * AG/TG-gradering (AG brukes i FG-kontroller, TG = tilstandsgrad). Henger sammen med tallgraden:
 * 3/2/1 = samme som «3 Haster / 2 Må utbedres / 1 Bør utbedres» (frist, farge og filter følger tallet),
 * 0 = observasjon (merknad), IU = avvik uten grad («Ikke undersøkt»).
 */
export const GRADES = [
  { code: 'AG3', label: 'AG3 – Alvorlig avvik', kind: 'avvik', severity: 3 },
  { code: 'AG2', label: 'AG2 – Vesentlig avvik', kind: 'avvik', severity: 2 },
  { code: 'AG1', label: 'AG1 – Mindre avvik', kind: 'avvik', severity: 1 },
  { code: 'AG0', label: 'AG0 – Merknad', kind: 'observasjon', severity: null },
  { code: 'AGIU', label: 'AGIU – Ikke undersøkt', kind: 'avvik', severity: null },
  { code: 'TG3', label: 'TG3 – Alvorlig avvik', kind: 'avvik', severity: 3 },
  { code: 'TG2', label: 'TG2 – Viktig avvik', kind: 'avvik', severity: 2 },
  { code: 'TG1', label: 'TG1 – Mindre avvik', kind: 'avvik', severity: 1 },
  { code: 'TG0', label: 'TG0 – Ingen avvik', kind: 'observasjon', severity: null },
  { code: 'TGIU', label: 'TGIU – Ikke undersøkt', kind: 'avvik', severity: null },
] as const;
export type GradeCode = (typeof GRADES)[number]['code'];
export const gradeInfo = (code: string | null | undefined) => GRADES.find((g) => g.code === code);

/** Valg i avviksskjemaet: kategori (3/2/1/annet/observasjon/anbefaling) eller AG/TG-kode. */
export type GradeChoice = CategoryValue | GradeCode;
export const choiceOf = (d: { kind?: string | null; severity: number | null; grade_code?: string | null }): GradeChoice =>
  (gradeInfo(d.grade_code)?.code as GradeCode | undefined) ?? categoryOf(d);
/**
 * Felt som settes ved valg. grade_code sendes bare når den brukes, eller når raden allerede har feltet
 * (så lagring virker også før migrasjon 22 er kjørt).
 */
export function choicePatch(v: GradeChoice, current?: object | null): { kind: 'avvik' | 'observasjon' | 'anbefaling'; severity: number | null; grade_code?: string | null } {
  const g = gradeInfo(v);
  if (g) return { kind: g.kind, severity: g.severity, grade_code: g.code };
  const hasField = !!current && 'grade_code' in current && (current as { grade_code?: unknown }).grade_code !== undefined;
  return { ...categoryPatch(v as CategoryValue), ...(hasField ? { grade_code: null } : {}) };
}
/** AG er standard i brannalarm (FG). Andre fag bruker 3/2/1. */
export const usesAg = (discipline: string | null | undefined) => discipline === 'brannalarm';
/** Nedtrekksliste med alle valg, standardskalaen for faget først. */
export function choiceGroups(discipline: string | null | undefined) {
  const std = { group: 'Grad', items: CATEGORIES.map((c) => ({ value: c.value, label: c.label })) };
  const ag = { group: 'AG (FG-kontroll)', items: GRADES.filter((g) => g.code.startsWith('AG')).map((g) => ({ value: g.code, label: g.label })) };
  const tg = { group: 'TG (tilstandsgrad)', items: GRADES.filter((g) => g.code.startsWith('TG')).map((g) => ({ value: g.code, label: g.label })) };
  return usesAg(discipline) ? [ag, tg, std] : [std, ag, tg];
}
export const choiceLabel = (v: GradeChoice) => gradeInfo(v)?.label ?? CATEGORIES.find((c) => c.value === v)?.label ?? String(v);

export function categoryOf(d: { kind?: string | null; severity: number | null }): CategoryValue {
  if (d.kind === 'observasjon' || d.kind === 'anbefaling') return d.kind;
  return d.severity === 3 ? '3' : d.severity === 2 ? '2' : d.severity === 1 ? '1' : 'annet';
}
/** Kategori med etikett; er avviket gradert med AG/TG, vises den koden (f.eks. «AG2 – Vesentlig avvik»). */
export const categoryInfo = (d: { kind?: string | null; severity: number | null; grade_code?: string | null }) => {
  const c = CATEGORIES.find((x) => x.value === categoryOf(d))!;
  const g = gradeInfo(d.grade_code);
  return g ? { ...c, label: g.label, short: g.code } as unknown as typeof c : c;
};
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
/** «hvert år», «hver 6. mnd» … for intervall i måneder. */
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
  { value: 'utbedrer', label: 'Utbedrer (egne ordre, i appen)' },
  { value: 'forvalter', label: 'Forvalter (følge opp avvik og ordre)' },
];
export const roleLabel = (r: string) => ({ admin: 'Admin', tekniker: 'Tekniker', utbedrer: 'Utbedrer', forvalter: 'Forvalter', kunde: 'Forvalter' } as Record<string, string>)[r] ?? r;
export const USER_TYPES = [{ value: 'intern', label: 'Intern' }, { value: 'ekstern', label: 'Ekstern' }];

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
  return d.status === 'apen' && d.due_date != null && d.due_date < today;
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
