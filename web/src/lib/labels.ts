import dayjs from 'dayjs';
import type { Deviation, DeviationStatus, Discipline, ResultValue, Role } from './types';

export const DISCIPLINES: { value: Discipline; label: string }[] = [
  { value: 'elektro', label: 'Elektro' },
  { value: 'brannalarm', label: 'Brannalarm' },
  { value: 'nodlys', label: 'Nødlys' },
  { value: 'innbrudd', label: 'Innbruddsalarm' },
  { value: 'adgang', label: 'Adgangskontroll' },
  { value: 'termografi', label: 'Termografering' },
];
export const disciplineLabel = (d: string) => DISCIPLINES.find((x) => x.value === d)?.label ?? d;

export const STATUSES: { value: DeviationStatus; label: string; color: string }[] = [
  { value: 'apen', label: 'Åpen', color: 'red' },
  { value: 'utbedret', label: 'Utbedret', color: 'yellow' },
  { value: 'lukket', label: 'Lukket', color: 'green' },
];
export const statusLabel = (s: string) => STATUSES.find((x) => x.value === s)?.label ?? s;
export const statusColor = (s: string) => STATUSES.find((x) => x.value === s)?.color ?? 'gray';

/** 1 = bør utbedres, 2 = må utbedres, 3 = haster (mest alvorlig). */
export const SEVERITIES = [
  { value: '1', label: '1 – Bør utbedres', color: 'gray' },
  { value: '2', label: '2 – Må utbedres', color: 'orange' },
  { value: '3', label: '3 – Haster', color: 'red' },
];
export const severityLabel = (n: number) => SEVERITIES.find((x) => x.value === String(n))?.label ?? String(n);
export const severityColor = (n: number) => SEVERITIES.find((x) => x.value === String(n))?.color ?? 'gray';

export const RESULTS: Record<ResultValue, { label: string; color: string }> = {
  ok: { label: 'OK', color: 'green' },
  avvik: { label: 'Avvik', color: 'red' },
  ia: { label: 'IA', color: 'gray' },
};

export const ROLES: { value: Role; label: string }[] = [
  { value: 'admin', label: 'Admin' },
  { value: 'tekniker', label: 'Tekniker' },
];
export const roleLabel = (r: string) => ROLES.find((x) => x.value === r)?.label ?? r;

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
