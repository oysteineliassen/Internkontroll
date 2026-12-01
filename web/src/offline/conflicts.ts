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

export interface ConflictField { key: string; label: string; mine: unknown; stored: unknown; text: boolean }
export interface ConflictItem {
  table: string; rowId: string; mine: Record<string, unknown>; stored: Record<string, unknown>;
  fields: ConflictField[]; logId?: number;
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
};
const TEXT = new Set(['title', 'description', 'action_text', 'location', 'responsible_text', 'comment', 'measured_text', 'summary',
  'notes', 'closing_comment', 'address', 'element']);

const norm = (v: unknown) => (v === undefined || v === '' ? null : v);
const same = (a: unknown, b: unknown) => JSON.stringify(norm(a)) === JSON.stringify(norm(b));
const serverOnly = (r: Record<string, unknown>) => Object.fromEntries(Object.entries(r).filter(([k]) => !k.startsWith('_')));

export function diffFields(mine: Record<string, unknown>, stored: Record<string, unknown>): ConflictField[] {
  const keys = new Set([...Object.keys(mine), ...Object.keys(stored)]);
  return [...keys].filter((k) => !k.startsWith('_') && !IGNORE.has(k) && !same(mine[k], stored[k]))
    .map((k) => ({ key: k, label: FIELD_LABEL[k] ?? k, mine: norm(mine[k]), stored: norm(stored[k]), text: TEXT.has(k) }));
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
        if (fields.length) out.push({ table, rowId: mine.id, mine: serverOnly(mine), stored, fields });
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
    if (fields.length) out.push({ table: c.table, rowId: c.rowId, mine, stored, fields, logId: c.id });
    else if (c.id != null) await db.conflicts.update(c.id, { reviewed: true } as never);
  }
  return out;
}

// ---------------------------------------------------------------- løsning

/**
 * Lagre valget: lagret versjon som grunnlag + de feltene brukeren valgte (eller redigerte).
 * Ingen endringer fra «min» → lokal kopi settes lik lagret versjon og sendes ikke.
 */
export async function resolveConflict(c: ConflictItem, values: Record<string, unknown>) {
  const db = localDb();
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
