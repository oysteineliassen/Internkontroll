import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LocalDb, type Row } from '../localdb';
import { RejectedError, type RemoteSource, type Scope, type ScopeOnly, SyncEngine } from '../engine';
import { fromMicros, toMicros } from '../time';

/*
 * Arbeidsmengde i appen: tabeller merket «scoped» hentes bare innenfor brukerens arbeidsmengde,
 * nye kontroller/avvik hentes med alt innhold, og det som faller ut ryddes bort – aldri noe ulagret.
 */
class ScopedServer implements RemoteSource {
  rows = new Map<string, Record<string, unknown>[]>();
  scopeValue: Scope = { inspections: [], reference: [], deviations: [], orders: [], buildings: [] };
  noScope = false;
  onlyCalls: ScopeOnly[] = [];
  clock = toMicros('2026-01-01T00:00:00Z');
  put(table: string, row: Record<string, unknown>) {
    this.clock += 1000;
    const l = (this.rows.get(table) ?? []).filter((r) => r.id !== row.id);
    l.push({ deleted_at: null, ...row, updated_at: fromMicros(this.clock) });
    this.rows.set(table, l);
  }
  async upsert(table: string, rows: Record<string, unknown>[]) { rows.forEach((r) => this.put(table, r)); return rows.map((r) => this.rows.get(table)!.find((x) => x.id === r.id)!); }
  async fetchByIds() { return []; }
  async pullPage(table: string, afterTs: string | null) {
    return (this.rows.get(table) ?? []).filter((r) => afterTs == null || String(r.updated_at) >= afterTs);
  }
  async scope() { if (this.noScope) throw new RejectedError('Could not find the function public.ik_mobile_scope'); return this.scopeValue; }
  async pullScopedPage(table: string, afterTs: string | null, afterId: string | null, limit: number, only?: ScopeOnly) {
    if (only) this.onlyCalls.push(only);
    const s = this.scopeValue;
    const ins = new Set(only ? (only.inspections ?? []) : [...s.inspections, ...s.reference]);
    const dev = new Set(only ? (only.deviations ?? []) : s.deviations);
    const inScope = (r: Record<string, unknown>) => {
      if (table === 'inspections') return ins.has(r.id as string);
      if (table === 'inspection_results') return ins.has(r.inspection_id as string);
      if (table === 'deviations') return dev.has(r.id as string);
      if (table === 'attachments') return dev.has(r.deviation_id as string) || ins.has(r.inspection_id as string);
      return false;
    };
    const page = (this.rows.get(table) ?? []).filter(inScope)
      .filter((r) => afterTs == null || String(r.updated_at) > afterTs || (String(r.updated_at) === afterTs && (afterId == null || String(r.id) > afterId)))
      .sort((a, b) => String(a.updated_at).localeCompare(String(b.updated_at)) || String(a.id).localeCompare(String(b.id)));
    return page.slice(0, limit);
  }
}

const TABLES = [
  { name: 'customers', push: true },
  { name: 'inspections', push: true, scoped: true },
  { name: 'inspection_results', push: true, scoped: true },
  { name: 'deviations', push: true, scoped: true },
  { name: 'attachments', push: true, scoped: true },
  { name: 'schedule_tasks', push: true, pull: false },
];
let db: LocalDb;
let server: ScopedServer;
let engine: SyncEngine;
let n = 0;
const ids = async (t: string) => (await db.t(t).toArray()).map((x) => x.id).sort();

beforeEach(() => {
  db = new LocalDb(`scope-${n++}`);
  server = new ScopedServer();
  engine = new SyncEngine(db, server, null, TABLES, () => Date.now(), { pullPageSize: 2 });
  server.put('customers', { id: 'c1', name: 'Kunde' });
  server.put('schedule_tasks', { id: 's1' });
  server.put('inspections', { id: 'mine', status: 'planlagt' });
  server.put('inspections', { id: 'fjor', status: 'fullfort' });
  server.put('inspections', { id: 'andres', status: 'planlagt' });
  for (const k of ['mine', 'fjor', 'andres']) for (let i = 0; i < 3; i++) server.put('inspection_results', { id: `${k}-r${i}`, inspection_id: k });
  server.put('deviations', { id: 'd-apen', status: 'apen' });
  server.put('deviations', { id: 'd-annen', status: 'apen' });
  server.put('attachments', { id: 'a-apen', deviation_id: 'd-apen', kind: 'foto', storage_path: 'x' });
  server.scopeValue = { inspections: ['mine'], reference: ['fjor'], deviations: ['d-apen'], orders: [], buildings: [] };
});
afterEach(async () => { await db.delete(); });

describe('Arbeidsmengde (appen)', () => {
  it('henter bare arbeidsmengden, alt av kunder, og ikke årshjul', async () => {
    const r = await engine.sync();
    expect(r.outcome).toBe('OK');
    expect(await ids('customers')).toEqual(['c1']);
    expect(await ids('inspections')).toEqual(['fjor', 'mine']);
    expect((await ids('inspection_results')).filter((x) => x.startsWith('andres'))).toEqual([]);
    expect(await ids('inspection_results')).toHaveLength(6);
    expect(await ids('deviations')).toEqual(['d-apen']);
    expect(await ids('attachments')).toEqual(['a-apen']);
    expect(await ids('schedule_tasks')).toEqual([]);
  });

  it('ny kontroll i arbeidsmengden kommer med alt innhold, også eldre rader', async () => {
    await engine.sync();
    server.scopeValue = { ...server.scopeValue, inspections: ['mine', 'andres'] }; // tildelt på nettsiden (raden selv er eldre)
    await engine.sync();
    expect(await ids('inspections')).toContain('andres');
    expect((await ids('inspection_results')).filter((x) => x.startsWith('andres'))).toHaveLength(3);
    expect(server.onlyCalls.some((o) => o.inspections?.includes('andres'))).toBe(true);
  });

  it('tomt svar fra serveren mens telefonen har aktive kontroller: ingenting ryddes', async () => {
    await engine.sync();
    server.scopeValue = { inspections: [], reference: [], deviations: [], orders: [], buildings: [] };
    const r = await engine.sync();
    expect(await ids('inspections')).toEqual(['fjor', 'mine']);
    expect(r.message).toMatch(/ingenting ble ryddet/);
  });

  it('det som faller ut ryddes bort, men aldri ulagrede endringer', async () => {
    await engine.sync();
    // Lokal, ikke sendt endring på et svar i «mine»
    const r0 = await db.t('inspection_results').get('mine-r0');
    await db.t('inspection_results').put({ ...r0!, comment: 'ulagret', _dirty: 1, _v: 2 } as Row);
    server.upsert = async () => { throw new RejectedError('nei'); }; // push avvises – raden blir liggende ulagret
    // «andres» er fortsatt aktiv hos brukeren (ellers stopper sperren mot tomt svar ryddingen)
    server.scopeValue = { inspections: ['andres'], reference: [], deviations: [], orders: [], buildings: [] };
    await engine.sync();
    expect(await ids('inspections')).toEqual(['andres', 'mine']); // «mine» festet av ulagret svar
    expect((await ids('inspection_results')).filter((x) => x.startsWith('mine'))).toEqual(['mine-r0', 'mine-r1', 'mine-r2']);
    expect(await ids('deviations')).toEqual([]);
    expect(await ids('attachments')).toEqual([]);
    expect(await ids('customers')).toEqual(['c1']);
  });

  it('avvik fra før som utbedres under min kontroll, blir liggende etter synk', async () => {
    server.put('inspections', { id: 'pågår', status: 'utkast', installation_id: 'i', started_at: '2026-01-10T08:00:00Z', completed_at: null });
    for (const d of ['nå', 'tidligere', 'annet anlegg']) server.put('deviations', { id: d, inspection_id: 'gammel', installation_id: d === 'annet anlegg' ? 'j' : 'i', status: 'apen', closed_at: null });
    server.scopeValue = { inspections: ['pågår'], reference: [], deviations: ['nå', 'tidligere', 'annet anlegg'], orders: [], buildings: [] };
    await engine.sync();
    for (const [d, t] of [['nå', '2026-01-10T09:00:00Z'], ['tidligere', '2026-01-05T09:00:00Z'], ['annet anlegg', '2026-01-10T09:00:00Z']]) {
      await db.t('deviations').update(d, { status: 'utbedret', closed_at: t });
    }
    server.scopeValue = { ...server.scopeValue, deviations: [] };
    await engine.sync();
    expect(await ids('deviations')).toEqual(['nå']);
  });

  it('server uten arbeidsmengde (før migrasjon 21): henter alt som før', async () => {
    server.noScope = true;
    const r = await engine.sync();
    expect(r.outcome).toBe('OK');
    expect(await ids('inspections')).toEqual(['andres', 'fjor', 'mine']);
  });
});
