import { insertRow, newId, nowIso } from './db';
import { q } from './queries';
import { supabase } from './supabase';
import type {
  DetectorData, DetectorRow, FormData, FormDefinition, FormField, FormKind, FormRow, FormTemplate, InspectionForm,
} from './types';

export const FORM_KINDS: { value: FormKind; label: string; help: string }[] = [
  { value: 'fields', label: 'Skjema', help: 'Felt med verdier, f.eks. Brannalarmsentral' },
  { value: 'table', label: 'Tabell', help: 'Liste med rader og status, f.eks. Detektorliste' },
  { value: 'checklist', label: 'Sjekkliste', help: 'Spørsmål med Ja/Nei og kommentar, f.eks. Brannøvelse' },
  { value: 'detectors', label: 'Detektorliste', help: 'Detektorer og manuelle meldere med testet/dato sist testet og rotasjon' },
];
export const formKindLabel = (k: string) => FORM_KINDS.find((x) => x.value === k)?.label ?? k;

export const FIELD_TYPES = [
  { value: 'text', label: 'Tekst' },
  { value: 'textarea', label: 'Lang tekst' },
  { value: 'number', label: 'Tall' },
  { value: 'date', label: 'Dato' },
  { value: 'select', label: 'Valgliste' },
  { value: 'yesno', label: 'Ja/Nei' },
  { value: 'heading', label: 'Overskrift' },
];

/** Feltene/kolonnene i en definisjon (skjema eller tabell). */
export const fieldsOf = (kind: FormKind, def: FormDefinition): FormField[] =>
  (kind === 'table' || kind === 'detectors' ? def.columns : def.fields) ?? [];

/** Lag en nøkkel fra etiketten («Antall sløyfer» → «antall_sloyfer»), unik innen listen. */
export function makeKey(label: string, taken: string[]): string {
  const base = label.toLowerCase()
    .replace(/æ/g, 'ae').replace(/ø/g, 'o').replace(/å/g, 'a')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'felt';
  let key = base;
  for (let i = 2; taken.includes(key); i++) key = `${base}_${i}`;
  return key;
}

/** Standardverdier i skjema (f.eks. «NS 3960:2019»), bare for felt som er tomme. */
export function withDefaults(def: FormDefinition | undefined, values: Record<string, string>): Record<string, string> {
  const out = { ...values };
  for (const f of def?.fields ?? []) if (f.default && f.type !== 'heading' && !String(out[f.key] ?? '').trim()) out[f.key] = f.default;
  return out;
}

/** Detektorlisten er til internt bruk (rotasjon) og er ikke med i rapporten med mindre man krysser av. */
export const includeInReportByDefault = (kind: FormKind) => kind !== 'detectors';

export const emptyData = (kind: FormKind, def?: FormDefinition): FormData =>
  kind === 'fields' ? { values: withDefaults(def, {}) } : kind === 'table' ? { rows: presetRows(def) } : kind === 'detectors' ? ({ rows: [], cannot_scan: false } as FormData) : { answers: {} };

export const newRow = (): FormRow => ({ id: newId(), values: {}, status: null });

/** Er spørsmålet besvart? Tekstspørsmål har svaret i kommentarfeltet. */
export const isAnswered = (it: { key: string; type?: 'text' }, d: FormData | null | undefined): boolean => {
  const a = d?.answers?.[it.key];
  return it.type === 'text' ? !!a?.comment?.trim() : !!a?.answer;
};

/** Er noe krysset av i vedlegget siden forrige lagring? (rad med status, detektor testet eller svar i sjekkliste) */
export function hasNewTicks(before: FormData | null | undefined, after: FormData | null | undefined): boolean {
  const ticks = (d: FormData | null | undefined) => new Set<string>([
    ...((d?.rows ?? []) as (FormRow & { tested?: boolean })[]).filter((r) => r.status || r.tested).map((r) => `r:${r.id}`),
    ...Object.entries(d?.answers ?? {}).filter(([, a]) => a?.answer).map(([k]) => `a:${k}`),
  ]);
  const old = ticks(before);
  return [...ticks(after)].some((k) => !old.has(k));
}

/** Ferdige rader fra malen (f.eks. vanlige styringer). */
export const presetRows = (def?: FormDefinition): FormRow[] =>
  (def?.preset_rows ?? []).map((values) => ({ id: newId(), values: { ...values }, status: null }));

/**
 * Er raden fylt ut? Forhåndsutfylte kolonner (preset_keys) teller ikke, så en ferdig rad
 * som ingen har rørt, regnes som «ikke relevant» og kommer ikke med i rapporten.
 */
export function isRowFilled(def: FormDefinition | undefined, row: Pick<FormRow, 'values' | 'status'>): boolean {
  if (row.status) return true;
  const preset = new Set(def?.preset_keys ?? []);
  return Object.entries(row.values ?? {}).some(([k, v]) => !preset.has(k) && v != null && String(v).trim() !== '');
}

/** Radene som kommer med i rapporten. */
export const filledRows = <R extends Pick<FormRow, 'values' | 'status'>>(def: FormDefinition | undefined, rows: R[] | undefined): R[] =>
  (rows ?? []).filter((r) => isRowFilled(def, r));

const DEFAULT_STATUS_LABELS = { ok: 'OK', avvik: 'Avvik', ia: 'IA' } as const;
/** Navn på statusvalgene for en tabell (Styringer: OK / Feil / Ikke testet). */
export const statusLabels = (def?: FormDefinition) => ({ ...DEFAULT_STATUS_LABELS, ...(def?.status_labels ?? {}) });

/** Kolonnerekkefølge med statuskolonnen på plass: nøkkelen «__status» markerer status. */
export function columnOrder(def: FormDefinition | undefined, columns: FormField[]): (FormField | '__status')[] {
  const out: (FormField | '__status')[] = [...columns];
  const at = def?.status_after ? columns.findIndex((c) => c.key === def.status_after) : -1;
  out.splice(at >= 0 ? at + 1 : out.length, 0, '__status');
  return out;
}

/**
 * Kopi av vedlegg til en ny kontroll («Kopier tidligere kontroll»):
 * skjemaverdier og tabellrader beholdes (anlegget er det samme), men status
 * per rad og svar i sjekklister nullstilles – de gjelder den nye kontrollen.
 */
export function dataForNewInspection(kind: FormKind, data: FormData, def?: FormDefinition): FormData {
  if (kind === 'fields') return { values: withDefaults(def, data.values ?? {}) };
  // Detektorliste: listen og dato sist testet følger med (rotasjon), avkrysningen nullstilles
  if (kind === 'detectors') {
    const d = asDetectors(data);
    return { rows: d.rows.map((r) => ({ id: r.id, values: { ...r.values }, tested: false, last_tested: r.last_tested ?? null })), cannot_scan: !!d.cannot_scan } as unknown as FormData;
  }
  if (kind === 'table') return { rows: (data.rows ?? []).map((r) => ({ id: newId(), values: { ...r.values }, status: null })) };
  return { answers: {} };
}

/** Har vedlegget innhold? Tomme vedlegg tas ikke med i rapporten. */
export function isFormEmpty(f: Pick<InspectionForm, 'kind' | 'data'> & { definition?: FormDefinition }): boolean {
  if (f.kind === 'fields') return !Object.values(f.data.values ?? {}).some((v) => v != null && String(v).trim() !== '');
  if (f.kind === 'table') return filledRows(f.definition, f.data.rows).length === 0;
  if (f.kind === 'detectors') return (f.data.rows ?? []).length === 0;
  return !Object.values(f.data.answers ?? {}).some((a) => a.answer || a.comment?.trim());
}

/** Kort beskrivelse av en rad, f.eks. «Port · Test · Innkjørsel». */
export function rowSummary(columns: FormField[], row: FormRow, max = 3): string {
  return columns.map((c) => row.values[c.key]).filter((v) => v != null && String(v).trim() !== '').slice(0, max).join(' · ') || 'Rad';
}

/**
 * Datofelt i vedlegg tar full dato, måned og år, eller bare år:
 *  «15.3.2023» / «2023-03-15» → «2023-03-15», «3.2023» / «03/2023» → «03.2023», «2023» → «2023».
 * Annen tekst beholdes som den er.
 */
export function normalizeFlexDate(input: string): string {
  const t = input.trim();
  if (!t) return '';
  let m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = t.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{2}|\d{4})$/);
  if (m) {
    const y = m[3].length === 2 ? `20${m[3]}` : m[3];
    const d = Number(m[1]), mo = Number(m[2]);
    if (mo >= 1 && mo <= 12 && d >= 1 && d <= 31) return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  }
  m = t.match(/^(\d{1,2})[./-](\d{4})$/);
  if (m && Number(m[1]) >= 1 && Number(m[1]) <= 12) return `${m[1].padStart(2, '0')}.${m[2]}`;
  if (/^\d{4}$/.test(t)) return t;
  return t;
}

/** Detektorlistens data (radene har testet/sist testet i stedet for status). */
export const asDetectors = (data: FormData | null | undefined): DetectorData =>
  ({ rows: ((data?.rows ?? []) as unknown as DetectorRow[]), cannot_scan: !!data?.cannot_scan });

/** Visningsverdi for et felt (Ja/Nei, dato). */
export function displayValue(field: FormField, v: string | null | undefined): string {
  if (v == null || v === '') return '';
  if (field.type === 'yesno') return v === 'ja' ? 'Ja' : v === 'nei' ? 'Nei' : v;
  if (field.type === 'date' && /^\d{4}-\d{2}-\d{2}$/.test(v)) return `${v.slice(8, 10)}.${v.slice(5, 7)}.${v.slice(0, 4)}`;
  return field.unit ? `${v} ${field.unit}` : v;
}

const fromTemplate = (t: FormTemplate) => ({
  template_id: t.id, title: t.name, kind: t.kind, definition: t.definition, data: emptyData(t.kind, t.definition), sort_order: t.sort_order,
  include_in_report: includeInReportByDefault(t.kind),
});

/** Malene som passer et fag (tom fagliste = alle fag). */
export const templatesFor = (templates: FormTemplate[], discipline: string) =>
  templates.filter((t) => t.is_active && (t.disciplines.length === 0 || t.disciplines.includes(discipline)));

export async function addFormFromTemplate(orgId: string, inspectionId: string, t: FormTemplate, sortOrder?: number) {
  return insertRow<InspectionForm>('inspection_forms', orgId, {
    ...fromTemplate(t), inspection_id: inspectionId, sort_order: sortOrder ?? t.sort_order,
  });
}

/** Siste kontroll (før denne) på anlegget som har vedlegg. */
async function previousForms(installationId: string, exceptInspectionId: string): Promise<InspectionForm[]> {
  const prev = await q<{ id: string }[]>(
    supabase.from('inspections').select('id').eq('installation_id', installationId).neq('id', exceptInspectionId)
      .is('deleted_at', null).order('created_at', { ascending: false }).limit(10),
  );
  for (const p of prev) {
    const forms = await q<InspectionForm[]>(
      supabase.from('inspection_forms').select('*').eq('inspection_id', p.id).is('deleted_at', null).order('sort_order'),
    );
    if (forms.length) return forms;
  }
  return [];
}

/** Sjekklister starter uten svar, så de får spørsmålene slik malen er nå (også etter import av en gammel rapport). */
export function definitionForCopy(f: Pick<InspectionForm, 'kind' | 'template_id' | 'definition'>, templates: FormTemplate[]): FormDefinition {
  const t = f.kind === 'checklist' ? templates.find((x) => x.id === f.template_id && x.kind === 'checklist' && x.is_active && !x.deleted_at) : undefined;
  return t?.definition.items?.length ? t.definition : f.definition;
}

/** Maler som skal med på en ny kontroll: ved kopi bare de som hører til sjekklisten og mangler, ellers også de automatiske for faget. */
export function initialTemplates(templates: FormTemplate[], discipline: string, checklistId: string | null, copied: Pick<InspectionForm, 'template_id' | 'title'>[] | null): FormTemplate[] {
  const active = templates.filter((t) => t.is_active && t.deleted_at == null);
  const follows = (t: FormTemplate) => !!checklistId && !!t.definition.with_templates?.includes(checklistId);
  if (copied) return active.filter((t) => follows(t) && !copied.some((f) => f.template_id === t.id || f.title === t.name));
  return active.filter((t) => follows(t) || (t.auto_add && (t.disciplines.length === 0 || t.disciplines.includes(discipline))));
}

/** Kopier vedleggene fra forrige kontroll på anlegget. Returnerer antall kopierte. */
export async function copyPreviousForms(orgId: string, inspectionId: string, installationId: string): Promise<number> {
  return (await copyForms(orgId, inspectionId, installationId, await loadTemplates())).length;
}
const loadTemplates = () => q<FormTemplate[]>(supabase.from('form_templates').select('*').is('deleted_at', null));

async function copyForms(orgId: string, inspectionId: string, installationId: string, templates: FormTemplate[]): Promise<InspectionForm[]> {
  const forms = await previousForms(installationId, inspectionId);
  if (!forms.length) return [];
  const now = nowIso();
  const { error } = await supabase.from('inspection_forms').insert(forms.map((f) => ({
    id: newId(), org_id: orgId, created_at: now, client_updated_at: now, inspection_id: inspectionId,
    template_id: f.template_id, title: f.title, kind: f.kind, definition: definitionForCopy(f, templates),
    data: dataForNewInspection(f.kind, f.data, f.definition), sort_order: f.sort_order,
    include_in_report: includeInReportByDefault(f.kind) && f.include_in_report !== false,
  })));
  if (error) throw new Error(error.message);
  return forms;
}

/**
 * Vedlegg på en ny kontroll: kopier fra forrige kontroll på anlegget hvis den finnes,
 * ellers legg til malene som er merket «legges til automatisk» for faget. Vedlegg som hører til sjekklistemalen, tas alltid med.
 */
export async function addInitialForms(orgId: string, inspectionId: string, installationId: string, discipline: string, checklistId: string | null = null): Promise<number> {
  const templates = await loadTemplates();
  const copied = await copyForms(orgId, inspectionId, installationId, templates);
  const auto = initialTemplates(templates, discipline, checklistId, copied.length ? copied : null);
  if (!auto.length) return copied.length;
  const now = nowIso();
  const { error } = await supabase.from('inspection_forms').insert(auto.map((t) => ({
    id: newId(), org_id: orgId, created_at: now, client_updated_at: now, inspection_id: inspectionId, ...fromTemplate(t),
  })));
  if (error) throw new Error(error.message);
  return copied.length + auto.length;
}

/** Termografitabell (har temperaturkolonne): bare her vises IR-bilde på radene. */
export const isThermoTable = (columns: FormField[]) => columns.some((c) => c.key === 'temp' || c.key === 'ref_temp');

/** Lokasjon til avvik fra en rad: etasje/område og plassering (f.eks. «Etg 2 · Gang»). */
export function rowLocation(columns: FormField[], row: FormRow): string | null {
  const v = (k: string) => String(row.values[k] ?? '').trim();
  const floorKey = ['etasje', 'etg', 'omrade'].find((k) => columns.some((c) => c.key === k) && v(k));
  const floor = floorKey ? (/^\d+$/.test(v(floorKey)) ? `Etg ${v(floorKey)}` : v(floorKey)) : '';
  return [floor, v('plassering')].filter(Boolean).join(' · ') || null;
}
