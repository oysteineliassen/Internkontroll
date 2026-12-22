import { isAnswered, makeKey, normalizeFlexDate } from '../forms';
import { newId } from '../db';
import type { FormData, FormDefinition, FormField, FormTemplate, RowStatus } from '../types';
import type { NorikAttachment } from './attachments';

/**
 * Norik-vedlegg → våre vedlegg (inspection_forms). Finnes en mal med samme navn, brukes den og
 * Norik-kolonnene kobles til malens felt etter navn. Det som ikke passer, legges til som egne
 * felt/kolonner i vedlegget (malen endres ikke), så ingenting fra rapporten går tapt.
 */
export interface PlannedForm {
  key: string;
  title: string;
  kind: 'fields' | 'table' | 'checklist';
  templateId: string | null;
  templateName: string | null;
  definition: FormDefinition;
  data: FormData;
  sortOrder: number;
  /** Norik-navn → felt i vedlegget; added = nytt felt (fantes ikke i malen). */
  mapping: { from: string; to: string; added: boolean }[];
  notes: string[];
  pages: number[];
  include: boolean;
}

const norm = (s: string) => s.toLowerCase().replace(/æ/g, 'ae').replace(/ø/g, 'o').replace(/å/g, 'a').normalize('NFD').replace(/[^a-z0-9]/g, '');

/** Norik-navn (normalisert) → mulige feltnøkler i våre maler. */
const SYN: Record<string, string[]> = {
  etg: ['etasje'], ml: ['lystype'], fabrtype: ['armatur'], '230v24v': ['spenning'], ford: ['fordeling'],
  antallbatteri: ['antall_batteri'], byggetskategori: ['kategori'], byggetsrisikoklasse: ['risikoklasse'],
  antallmanuellemeldere: ['antall_manuelle'], sentraltype: ['sentraltype', 'type'], sentralplassering: ['plassering'],
  batterialder: ['batteridato'], dornavn: ['dor'], las: ['las'], korleserinnut: ['kortleser'],
};
/** Faste verdier som oversettes (M/L → Markeringslys/Ledelys). */
const VALUE_MAP: Record<string, Record<string, string>> = { lystype: { m: 'Markeringslys', l: 'Ledelys', n: 'Nødbelysning', a: 'Antipanikk' } };

/** Norik-status → radstatus. «Avvik 42428» gir avvik + avviks-id, «Ikke kontrollert» gir ingen status. */
export function parseStatus(raw: string | null): { status: RowStatus; ref: string; note: string } {
  const s = (raw ?? '').trim();
  if (!s) return { status: null, ref: '', note: '' };
  const words = s.split(/\s+/);
  const ref = s.match(/\d[\d,\s]*$/)?.[0].replace(/\s+/g, '') ?? '';
  const head = s.replace(/\d[\d,\s]*$/, '').trim();
  if (/^ok\b/i.test(head) && words.every((w) => /^ok$/i.test(w))) return { status: 'ok', ref, note: '' };
  if (/^avvik\b/i.test(head)) return { status: 'avvik', ref, note: '' };
  if (/^(ikke aktuelt|ia)$/i.test(head)) return { status: 'ia', ref, note: '' };
  return { status: null, ref, note: head };
}

/** Passer verdien feltet? Hvis ikke gjøres feltet om til tekst i dette vedlegget, så verdien beholdes. */
function fit(field: FormField, raw: string): { value: string; field: FormField } {
  const v = raw.trim();
  if (!v) return { value: '', field };
  const vm = VALUE_MAP[field.key]?.[v.toLowerCase()];
  if (field.type === 'select') {
    const opt = field.options?.find((o) => o.toLowerCase() === (vm ?? v).toLowerCase());
    return opt ? { value: opt, field } : { value: v, field: { ...field, type: 'text', options: undefined } };
  }
  if (field.type === 'yesno') {
    if (/^(ja|j|yes)$/i.test(v)) return { value: 'ja', field };
    if (/^(nei|n|no)$/i.test(v)) return { value: 'nei', field };
    return { value: v, field: { ...field, type: 'text' } };
  }
  if (field.type === 'number') return /^-?\d+([.,]\d+)?$/.test(v) ? { value: v.replace(',', '.'), field } : { value: v, field: { ...field, type: 'text' } };
  if (field.type === 'date') {
    const d = normalizeFlexDate(v);
    return /^(\d{4}-\d{2}-\d{2}|\d{2}\.\d{4}|\d{4})$/.test(d) ? { value: d, field } : { value: v, field: { ...field, type: 'text' } };
  }
  return { value: vm ?? v, field };
}

/** Finn malfeltet for et Norik-navn (samme navn, kjent synonym eller malnavn som begynner med Norik-navnet). */
function findField(label: string, fields: FormField[], used: Set<string>): FormField | null {
  const n = norm(label);
  if (!n) return null;
  const free = fields.filter((f) => f.type !== 'heading' && !used.has(f.key));
  return free.find((f) => norm(f.label) === n || norm(f.key) === n)
    ?? free.find((f) => SYN[n]?.includes(f.key))
    ?? (n.length >= 5 ? free.find((f) => norm(f.label).startsWith(n)) : undefined)
    ?? null;
}

const TITLE_ALIAS: Record<string, string> = { Utstyrsliste: 'Utstyr' };

function findTemplate(section: string, kind: PlannedForm['kind'], templates: FormTemplate[]) {
  const names = [section, TITLE_ALIAS[section]].filter(Boolean).map((x) => norm(x!));
  return templates.find((t) => t.is_active && t.kind === kind && names.includes(norm(t.name))) ?? null;
}

/** Sjekklisten følger kontrollen (og ligger i den vedlagte PDF-en) – den blir ikke eget vedlegg. */
const SKIP = new Set(['Sjekkliste']);

export function planForms(all: NorikAttachment[], templates: FormTemplate[]): PlannedForm[] {
  const atts = all.filter((a) => !SKIP.has(a.section));
  const count = new Map<string, number>();
  for (const a of atts) count.set(a.section, (count.get(a.section) ?? 0) + 1);
  const seen = new Map<string, number>();
  return atts.map((a, idx) => {
    const t = findTemplate(a.section, a.kind, templates);
    const nth = (seen.get(a.section) ?? 0) + 1; seen.set(a.section, nth);
    const multi = (count.get(a.section) ?? 0) > 1;
    const title = (t?.name ?? a.section) + (multi ? (a.area ? ` – ${a.area}` : ` ${nth}`) : '');
    if (a.kind === 'checklist') {
      // Spørsmålene beholdes slik de står i rapporten. Neste kontroll får punktene i malen (se copyPreviousForms).
      const taken: string[] = [];
      const items = (a.questions ?? []).map((x) => {
        const key = makeKey(x.text.slice(0, 40), taken); taken.push(key);
        return { key, text: x.text, ...(x.isText ? { type: 'text' as const } : {}) };
      });
      const answers = Object.fromEntries((a.questions ?? []).map((x, i) => [items[i].key, { answer: x.answer, comment: x.comment }]));
      const open = items.filter((it) => !isAnswered(it, { answers })).length;
      return {
        key: `${a.section}-${idx}`, title, kind: 'checklist', templateId: t?.id ?? null, templateName: t?.name ?? null,
        definition: { items }, data: { answers }, sortOrder: t?.sort_order ?? 500 + idx, mapping: [],
        notes: open ? [`${open} spørsmål er ikke besvart i rapporten.`] : [], pages: a.pages, include: true,
      };
    }
    const base: FormField[] = JSON.parse(JSON.stringify((a.kind === 'fields' ? t?.definition.fields : t?.definition.columns) ?? []));
    const fields = [...base];
    const used = new Set<string>();
    const mapping: PlannedForm['mapping'] = [];
    const notes: string[] = [];
    const keyFor = (label: string, heading = false): FormField => {
      const f = heading ? null : findField(label, fields, used);
      if (f) { used.add(f.key); mapping.push({ from: label, to: f.label, added: false }); return f; }
      const nf: FormField = { key: makeKey(label, fields.map((x) => x.key)), label, type: heading ? 'heading' : 'text' };
      fields.push(nf); used.add(nf.key); if (!heading) mapping.push({ from: label, to: label, added: !!t });
      return nf;
    };
    const setType = (f: FormField) => { const i = fields.findIndex((x) => x.key === f.key); if (i >= 0 && fields[i].type !== f.type) fields[i] = f; };
    let data: FormData;
    if (a.kind === 'fields') {
      const values: Record<string, string> = {};
      if (a.area) { const f = keyFor('Område'); values[f.key] = a.area; }
      for (const x of a.fields ?? []) {
        if (x.heading) { if (!t) keyFor(x.label, true); continue; }
        const f = keyFor(x.label);
        const r = fit(f, x.value); setType(r.field);
        values[f.key] = values[f.key] ? `${values[f.key]}; ${r.value}` : r.value;
      }
      data = { values };
    } else {
      const tb = a.table!;
      const cols = tb.columns.map((c) => keyFor(c));
      const st = tb.rows.map((r) => parseStatus(r.status));
      const refCol = st.some((s) => s.ref) ? keyFor('Avvik-Id') : null;
      const noteCol = st.some((s) => s.note) ? (fields.find((f) => f.key === 'kommentar') ?? keyFor('Kommentar')) : null;
      const rows = tb.rows.map((r, i) => {
        const values: Record<string, string> = {};
        cols.forEach((f, k) => {
          const v = r.cells[k] ?? '';
          if (!v) return;
          const res = fit(f, v); setType(res.field);
          values[f.key] = res.value;
        });
        if (refCol && st[i].ref) values[refCol.key] = st[i].ref;
        if (noteCol && st[i].note) values[noteCol.key] = [values[noteCol.key], st[i].note].filter(Boolean).join(' · ');
        return { id: newId(), values, status: st[i].status };
      });
      const unknown = [...new Set(st.filter((s) => s.note).map((s) => s.note))];
      if (unknown.length) notes.push(`Status uten fast valg ble lagt i kommentar: ${unknown.join(', ')}`);
      if (!tb.hasStatus) notes.push('Rapporten har ingen statuskolonne her – radene får ingen status.');
      data = { rows };
    }
    const definition: FormDefinition = a.kind === 'fields'
      ? { ...(t?.definition ?? {}), fields }
      : { ...(t?.definition ?? {}), columns: fields, preset_rows: undefined, preset_keys: undefined,
        ...(a.section === 'Sjekkliste' && !t ? { status_labels: { ok: 'OK', avvik: 'Avvik', ia: 'Ikke aktuelt' } } : {}) };
    return {
      key: `${a.section}-${idx}`, title, kind: a.kind, templateId: t?.id ?? null, templateName: t?.name ?? null,
      definition, data, sortOrder: t?.sort_order ?? 500 + idx, mapping, notes, pages: a.pages, include: true,
    };
  });
}

/** Antall utfylte felt/rader – til visning. */
export const plannedSize = (p: PlannedForm) =>
  p.kind === 'checklist' ? (p.definition.items ?? []).filter((it) => isAnswered(it, p.data)).length : p.kind === 'fields' ? Object.values(p.data.values ?? {}).filter((v) => v).length : (p.data.rows ?? []).length;
