import dayjs from 'dayjs';
import { controlNumber, disciplineLabel, fmtDate } from './labels';
import type { Building, Discipline, Inspection, InstallationWithPlace } from './types';

export type YearInspection = Inspection & { installations: InstallationWithPlace | null };
export interface YearFilter { year: number; person?: string | null; disciplines?: Discipline[] | null }
export interface YearTotals { count: number; hours: number; missing: number }

/** Årsrapporten gjelder året kontrollen ble utført. Ved årsskiftet er det fjoråret man rapporterer. */
export const defaultYear = (now = new Date()) => dayjs(now).year() - (dayjs(now).month() < 3 ? 1 : 0);
const yearOf = (k: Inspection) => (k.completed_at ? dayjs(k.completed_at).year() : null);

/** Fullførte kontroller i året, eldste først. Telles på den som står som «Utføres av». */
export function yearInspections(all: YearInspection[], f: YearFilter): YearInspection[] {
  return all.filter((k) => k.status === 'fullfort' && !k.deleted_at && yearOf(k) === f.year
    && (!f.person || k.performed_by === f.person)
    && (!f.disciplines?.length || (k.installations != null && f.disciplines.includes(k.installations.discipline as Discipline))))
    .sort((a, b) => String(a.completed_at).localeCompare(String(b.completed_at)));
}

/** Årene det finnes fullførte kontroller i, nyeste først (alltid med [selected]). */
export const yearsWith = (all: YearInspection[], selected: number) =>
  [...new Set([selected, ...all.filter((k) => k.status === 'fullfort' && !k.deleted_at).map(yearOf).filter((y): y is number => y != null)])].sort((a, b) => b - a);

export function totals(list: Pick<Inspection, 'hours_spent'>[]): YearTotals {
  const hours = list.reduce((s, k) => s + Number(k.hours_spent ?? 0), 0);
  return { count: list.length, hours: Math.round(hours * 10) / 10, missing: list.filter((k) => k.hours_spent == null).length };
}

/** Grupper med sum, flest kontroller først. */
export function groupTotals(list: YearInspection[], key: (k: YearInspection) => string | null): ({ key: string | null } & YearTotals)[] {
  const m = new Map<string | null, YearInspection[]>();
  for (const k of list) m.set(key(k), [...(m.get(key(k)) ?? []), k]);
  return [...m].map(([id, l]) => ({ key: id, ...totals(l) })).sort((a, b) => b.count - a.count);
}

export const fmtHours = (n: number) => n.toLocaleString('nb-NO', { maximumFractionDigits: 1 });

/** Listen til Excel: én linje per kontroll og summen nederst. */
export function yearSheet(list: YearInspection[], who: (id: string | null) => string, buildings: Map<string, Pick<Building, 'address' | 'postal_code' | 'city'>>): string[][] {
  const t = totals(list);
  return [
    ['Dato', 'Kontrollnr.', 'Kontroll', 'Fag', 'Kunde', 'Bygg', 'Adresse', 'Utført av', 'Timer'],
    ...list.map((k) => {
      const b = k.installations?.buildings; const a = b ? buildings.get(b.id) : undefined;
      return [fmtDate(k.completed_at), controlNumber(k), k.title ?? 'Kontroll', k.installations ? disciplineLabel(k.installations.discipline) : '', b?.customers?.name ?? '', b?.name ?? '',
        [a?.address, [a?.postal_code, a?.city].filter(Boolean).join(' ')].filter(Boolean).join(', '), who(k.performed_by), k.hours_spent == null ? '' : fmtHours(Number(k.hours_spent))];
    }),
    ['Sum', `${t.count} ${t.count === 1 ? 'kontroll' : 'kontroller'}`, '', '', '', '', '', '', fmtHours(t.hours)],
  ];
}
