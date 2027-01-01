import { useSyncExternalStore } from 'react';
import { supabase } from '../lib/supabase';
import { localDb, type Row, SYNC_TABLES } from './localdb';
import { SupabaseRemote } from './remote';
import { nowIso } from './time';

/*
 * Gjennomgang av konflikter: samme sak endret både her og et annet sted (kontoret, en annen telefon).
 *  - FØR synk: lokale endringer på saker som er endret på serveren etter at vi hentet dem sist.
 *    Brukeren ser lagret og egen versjon side om side, velger per felt (lagret / min / begge),
 *    kan redigere tekst, og bekrefter. Resultatet lagres lokalt med nytt tidsstempel og sendes ved synk,
 *    så ingenting som var der fra før forsvinner uten at brukeren har sett det.
 *  - ETTER synk: endringer som ble overstyrt av en nyere lagret versjon (loggført i «conflicts»).
 */

export interface ConflictField {
  key: string; label: string; mine: unknown; stored: unknown; text: boolean;
  /** Visning av verdien (f.eks. en detektorrad som «Sløyfe 1 · 101 · Røyk»). */
  display?: (v: unknown) => string;
}
export interface ConflictItem {
  table: string; rowId: string; mine: Record<string, unknown>; stored: Record<string, unknown>;
  fields: ConflictField[]; logId?: number;
  /** Gjør valgene om til kolonneverdier (vedlegg: innholdet slås sammen rad for rad). */
  merge?: (values: Record<string, unknown>) => Record<string, unknown>;
}

/** Felt som ikke vises eller sammenlignes (eies av serveren eller følger av andre felt). */
const IGNORE = new Set(['id', 'org_id', 'created_at', 'updated_at', 'updated_by', 'client_updated_at', 'deleted_at', 'number',
  'closed_at', 'closed_by', 'created_by', 'sort_order', 'checklist_item_id', 'bank_item_id', 'inspection_id', 'installation_id',
  'inspection_result_id', 'work_order_id', 'form_id', 'form_row_id', 'template_id', 'schedule_task_id', 'version']);
export const FIELD_LABEL: Record<string, string> = {
  title: 'Tittel', description: 'Beskrivelse', action_text: 'Tiltak', location: 'Sted', severity: 'Grad', kind: 'Type', status: 'Status',
  due_date: 'Frist', responsible_profile_id: 'Ansvarlig', responsible_text: 'Ansvarlig (tekst)', cost_estimate: 'Kostnad', result: 'Svar',
  comment: 'Kommentar', measured_value: 'Måleverdi', measured_text: 'Måling', summary: 'Oppsummering', element: 'Element', type: 'Type',
  unit: 'Enhet', min_result: 'Min', max_result: 'Maks', name: 'Navn', address: 'Adresse', contact_name: 'Kontaktperson',
  contact_phone: 'Telefon', contact_email: 'E-post', notes: 'Notater', planned_date: 'Planlagt dato', performed_by: 'Utføres av',
  responsible_id: 'Ansvarlig', assignee_id: 'Utførende', closing_comment: 'Kommentar ved lukking', data: 'Innhold', item_text: 'Sjekkpunkt',
  include_in_report: 'Med i rapporten', grade_code: 'Grad', plan_marker: 'Merking på tegning', measured_values: 'Måleverdier',
  result_values: 'Måleverdier', interval_months: 'Intervall', postal: 'Postnr./sted', city: 'Sted', org_no: 'Org.nr.',
  manufacturer: 'Fabrikat', model: 'Modell', serial_no: 'Serienummer', installed_year: 'Installert', regulation_level: 'Forskrift/norm',
  conclusion: 'Konklusjon', condition: 'Tilstand', purpose: 'Formål', declaration: 'Erklæring', hour_estimate: 'Timeestimat', hours_spent: 'Timer brukt',
  is_self_check: 'Egenkontroll', planned_year: 'Planlagt år', planned_month: 'Planlagt måned', started_at: 'Startet', completed_at: 'Fullført',
};
/** Ukjente felt vises med et lesbart navn (aldri tekniske navn som «definition»). */
const labelOf = (k: string) => FIELD_LABEL[k] ?? (k.charAt(0).toUpperCase() + k.slice(1).replace(/_/g, ' '));
const TEXT = new Set(['title', 'description', 'action_text', 'location', 'responsible_text', 'comment', 'measured_text', 'summary',
  'notes', 'closing_comment', 'address', 'element']);

const norm = (v: unknown) => (v === undefined || v === '' ? null : v);
const same = (a: unknown, b: unknown) => JSON.stringify(norm(a)) === JSON.stringify(norm(b));
const serverOnly = (r: Record<string, unknown>) => Object.fromEntries(Object.entries(r).filter(([k]) => !k.startsWith('_')));

export function diffFields(mine: Record<string, unknown>, stored: Record<string, unknown>): ConflictField[] {
  const keys = new Set([...Object.keys(mine), ...Object.keys(stored)]);
  return [...keys].filter((k) => !k.startsWith('_') && !IGNORE.has(k) && !same(mine[k], stored[k]))
    .map((k) => ({ key: k, label: labelOf(k), mine: norm(mine[k]), stored: norm(stored[k]), text: TEXT.has(k) }));
}

// ---------------------------------------------------------------- vedlegg: slå sammen rad for rad

type FRow = { id: string; values?: Record<string, string>; status?: string | null; tested?: boolean; last_tested?: string | null };
type FDef = { fields?: { key: string; label: string; type?: string }[]; columns?: { key: string; label: string }[]; items?: { key: string; text: string }[] };
type FData = { values?: Record<string, string>; rows?: FRow[]; answers?: Record<string, { answer: string | null; comment: string }>; cannot_scan?: boolean };

const maxDate = (a?: string | null, b?: string | null) => (!a ? b ?? null : !b ? a : a > b ? a : b);

/**
 * Vedlegg (skjema, tabell, detektorliste, sjekkliste) som er endret begge steder:
 *  - oppsettet (definition) tas alltid fra lagret versjon og vises ikke,
 *  - rader som bare finnes på én side beholdes, avkrysning «testet» og dato sist testet slås sammen,
 *  - brukeren spørres bare om rader/felt som er endret ulikt begge steder, med forståelige navn.
 * Returnerer null når saken ikke er et vedlegg.
 */
export function expandForm(c: ConflictItem): ConflictItem | null {
  if (c.table !== 'inspection_forms') return null;
  const kind = String(c.stored.kind ?? c.mine.kind ?? '');
  const def = ((c.stored.definition ?? c.mine.definition) ?? {}) as FDef;
  const a = ((c.mine.data ?? {}) as FData), b = ((c.stored.data ?? {}) as FData);
  const base = c.fields.filter((f) => f.key !== 'definition' && f.key !== 'data');
  const fields: ConflictField[] = [...base];
  const cols = (kind === 'table' || kind === 'detectors' ? def.columns : def.fields) ?? [];
  const rowText = (r: unknown) => {
    const x = r as FRow | null;
    if (!x) return '(slettet)';
    const vals = cols.map((col) => x.values?.[col.key]).filter((v) => v != null && String(v).trim() !== '').join(' · ') || '(tom rad)';
    const st = kind === 'detectors' ? (x.tested ? ' · testet' : '') : x.status ? ` · ${x.status === 'ok' ? 'OK' : x.status === 'avvik' ? 'Avvik' : 'Ikke aktuelt'}` : '';
    return vals + st;
  };
  const rowLabel = (r: FRow) => {
    if (kind === 'detectors') {
      const v = r.values ?? {};
      return [v.sloyfe && `Sløyfe ${v.sloyfe}`, v.adresse && `adresse ${v.adresse}`].filter(Boolean).join(', ') || 'Detektor';
    }
    return `Rad: ${cols.slice(0, 2).map((col) => r.values?.[col.key]).filter(Boolean).join(' · ') || 'uten navn'}`;
  };

  let merge: (values: Record<string, unknown>) => Record<string, unknown>;
  if (kind === 'fields') {
    const keys = new Set([...Object.keys(a.values ?? {}), ...Object.keys(b.values ?? {})]);
    for (const k of keys) {
      if (same(a.values?.[k], b.values?.[k])) continue;
      fields.push({ key: `v:${k}`, label: def.fields?.find((f) => f.key === k)?.label ?? labelOf(k), mine: norm(a.values?.[k]), stored: norm(b.values?.[k]), text: true });
    }
    merge = (values) => {
      const out = { ...(b.values ?? {}) };
      for (const [k, v] of Object.entries(values)) if (k.startsWith('v:')) { if (v == null) delete out[k.slice(2)]; else out[k.slice(2)] = String(v); }
      return { data: { ...b, values: out } };
    };
  } else if (kind === 'checklist') {
    const keys = new Set([...Object.keys(a.answers ?? {}), ...Object.keys(b.answers ?? {})]);
    const show = (v: unknown) => { const x = v as { answer: string | null; comment: string } | null; return x ? [x.answer === 'ja' ? 'Ja' : x.answer === 'nei' ? 'Nei' : 'Ikke svart', x.comment].filter(Boolean).join(' · ') : '(tomt)'; };
    for (const k of keys) {
      if (same(a.answers?.[k], b.answers?.[k])) continue;
      fields.push({ key: `a:${k}`, label: def.items?.find((i) => i.key === k)?.text ?? 'Spørsmål', mine: a.answers?.[k] ?? null, stored: b.answers?.[k] ?? null, text: false, display: show });
    }
    merge = (values) => {
      const out = { ...(b.answers ?? {}) };
      for (const [k, v] of Object.entries(values)) if (k.startsWith('a:')) { if (v == null) delete out[k.slice(2)]; else out[k.slice(2)] = v as never; }
      return { data: { ...b, answers: out } };
    };
  } else {
    // Tabell og detektorliste: rad for rad (id)
    const mineRows = new Map((a.rows ?? []).map((r) => [r.id, r]));
    const storedRows = new Map((b.rows ?? []).map((r) => [r.id, r]));
    const order = [...(b.rows ?? []).map((r) => r.id), ...(a.rows ?? []).map((r) => r.id).filter((id) => !storedRows.has(id))];
    const auto = new Map<string, FRow>();
    for (const id of order) {
      const m = mineRows.get(id), st = storedRows.get(id);
      if (!m || !st) { auto.set(id, (m ?? st)!); continue; }
      const valuesSame = same(m.values ?? {}, st.values ?? {}) && (kind === 'detectors' || same(m.status ?? null, st.status ?? null));
      const merged: FRow = kind === 'detectors'
        ? { ...st, tested: !!(m.tested || st.tested), last_tested: maxDate(m.last_tested, st.last_tested) }
        : st;
      if (valuesSame) { auto.set(id, merged); continue; }
      auto.set(id, merged);
      fields.push({ key: `r:${id}`, label: rowLabel(st), mine: m, stored: st, text: false, display: rowText });
    }
    merge = (values) => {
      const rows = order.map((id) => {
        const chosen = values[`r:${id}`] as FRow | undefined;
        const r = auto.get(id)!;
        if (!chosen) return r;
        return kind === 'detectors' ? { ...chosen, tested: !!r.tested, last_tested: r.last_tested ?? null } : chosen;
      });
      return { data: { ...b, rows, ...(kind === 'detectors' ? { cannot_scan: !!(a.cannot_scan || b.cannot_scan) } : {}) } };
    };
  }
  const baseKeys = new Set(base.map((f) => f.key));
  return {
    ...c, fields,
    merge: (values) => ({
      ...Object.fromEntries(Object.entries(values).filter(([k]) => baseKeys.has(k))),
      definition: c.stored.definition ?? c.mine.definition,
      ...merge(values),
    }),
  };
}

/** Sak med vedlegg utvidet; null når alt kunne slås sammen automatisk (lagres med en gang). */
async function prepare(c: ConflictItem): Promise<ConflictItem | null> {
  const x = expandForm(c) ?? c;
  if (x.fields.length) return x;
  await resolveConflict(x, {});
  return null;
}

/** Synkede avvik er låst i appen: bare status kan endres herfra (resten på nettsiden). */
export const editableFields = (table: string, mine: Record<string, unknown>) =>
  table === 'deviations' && mine.updated_at != null ? new Set(['status']) : null;

// ---------------------------------------------------------------- før synk

const PRECHECK = SYNC_TABLES.filter((t) => t.push && t.name !== 'attachments').map((t) => t.name);

/** Lokale endringer på saker som er endret på serveren siden vi hentet dem. Krever nett. */
export async function findConflicts(): Promise<ConflictItem[]> {
  const remote = new SupabaseRemote(supabase);
  const db = localDb();
  const out: ConflictItem[] = [];
  for (const table of PRECHECK) {
    const dirty = (await db.t(table).where('_dirty').equals(1).toArray()).filter((r) => r.updated_at != null);
    for (let i = 0; i < dirty.length; i += 100) {
      const chunk = dirty.slice(i, i + 100);
      const server = await remote.fetchByIds(table, chunk.map((r) => r.id));
      const byId = new Map(server.map((s) => [s.id as string, s]));
      for (const mine of chunk) {
        const stored = byId.get(mine.id);
        if (!stored || Date.parse(String(stored.updated_at)) <= Date.parse(String(mine.updated_at))) continue;
        const fields = diffFields(serverOnly(mine), stored);
        if (!fields.length) continue;
        const item = await prepare({ table, rowId: mine.id, mine: serverOnly(mine), stored, fields });
        if (item) out.push(item);
      }
    }
  }
  return out;
}

// ---------------------------------------------------------------- etter synk

/** Overstyrte endringer fra siste synker som ikke er gjennomgått. Lagret versjon = det som nå ligger lokalt. */
export async function unreviewedConflicts(): Promise<ConflictItem[]> {
  const db = localDb();
  const logged = (await db.conflicts.toArray()).filter((c) => c.resolution === 'SERVER_WON' && !(c as { reviewed?: boolean }).reviewed);
  const out: ConflictItem[] = [];
  for (const c of logged) {
    const current = await db.t(c.table).get(c.rowId);
    const stored = current ? serverOnly(current) : (c.server as Record<string, unknown> | null) ?? {};
    const mine = (c.local as Record<string, unknown>) ?? {};
    const fields = diffFields(mine, stored);
    const item = fields.length ? await prepare({ table: c.table, rowId: c.rowId, mine, stored, fields, logId: c.id }) : null;
    if (item) out.push(item);
    else if (c.id != null) await db.conflicts.update(c.id, { reviewed: true } as never);
  }
  return out;
}

// ---------------------------------------------------------------- løsning

/**
 * Lagre valget: lagret versjon som grunnlag + de feltene brukeren valgte (eller redigerte).
 * Ingen endringer fra «min» → lokal kopi settes lik lagret versjon og sendes ikke.
 */
export async function resolveConflict(c: ConflictItem, chosen: Record<string, unknown>) {
  const db = localDb();
  const values = c.merge ? c.merge(chosen) : chosen;
  const changed = Object.entries(values).filter(([k, v]) => !same(v, c.stored[k]));
  await db.transaction('rw', db.tables, async () => {
    const cur = await db.t(c.table).get(c.rowId);
    if (!changed.length) {
      await db.t(c.table).put({ ...(cur ?? {}), ...c.stored, _dirty: 0, _err: null } as Row);
    } else {
      // updated_at = lagret versjon: dette er nå «sist hentet», så saken ikke vises som konflikt igjen
      await db.t(c.table).put({ ...(cur ?? {}), ...c.stored, ...Object.fromEntries(changed), client_updated_at: nowIso(),
        _dirty: 1, _v: ((cur?._v as number | undefined) ?? 0) + 1, _err: null } as Row);
    }
    if (c.logId != null) await db.conflicts.update(c.logId, { reviewed: true } as never);
  });
  return changed.length > 0;
}

// ---------------------------------------------------------------- funnet før synk (holdes til brukeren har sett dem)

let pending: ConflictItem[] = [];
const listeners = new Set<() => void>();
export function setPendingReview(list: ConflictItem[]) { pending = list; listeners.forEach((l) => l()); }
export function usePendingReview() {
  return useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => pending);
}
