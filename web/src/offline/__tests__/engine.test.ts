import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LocalDb, type Row } from '../localdb';
import { NetworkError, RejectedError, type RemoteFiles, type RemoteSource, SyncEngine } from '../engine';
import { compareTs, fromMicros, toMicros } from '../time';

/** Falsk server som oppfører seg som Postgres-triggerne (LWW, updated_at settes av server). */
class FakeServer implements RemoteSource {
  tables = new Map<string, Map<string, Record<string, unknown>>>();
  clock = toMicros('2026-01-01T00:00:00Z');
  offline = false;
  upserts = 0;
  /** Kalles før upsert-svaret returneres (for å simulere endring under push). */
  onUpsert: (() => Promise<void>) | null = null;

  t(name: string) {
    if (!this.tables.has(name)) this.tables.set(name, new Map());
    return this.tables.get(name)!;
  }
  tick() { this.clock += 1000; return fromMicros(this.clock); }

  async upsert(table: string, rows: Record<string, unknown>[]) {
    if (this.offline) throw new NetworkError('offline');
    this.upserts++;
    if (rows.some((r) => r.title === 'AVVIS')) throw new RejectedError('violates check constraint');
    const out: Record<string, unknown>[] = [];
    for (const r of rows) {
      const old = this.t(table).get(r.id as string);
      if (old && compareTs(r.client_updated_at as string, old.client_updated_at as string) < 0) continue; // LWW forkaster
      const saved = { ...old, ...r, updated_at: this.tick() };
      this.t(table).set(r.id as string, saved);
      out.push(saved);
    }
    if (this.onUpsert) await this.onUpsert();
    return out;
  }
  async fetchByIds(table: string, ids: string[]) {
    return ids.map((id) => this.t(table).get(id)).filter(Boolean) as Record<string, unknown>[];
  }
  async pullPage(table: string, afterTs: string | null, afterId: string | null, limit: number) {
    if (this.offline) throw new NetworkError('offline');
    return [...this.t(table).values()]
      .sort((a, b) => compareTs(a.updated_at as string, b.updated_at as string) || String(a.id).localeCompare(String(b.id)))
      .filter((r) => {
        if (afterTs == null) return true;
        const c = compareTs(r.updated_at as string, afterTs);
        return afterId == null ? c >= 0 : c > 0 || (c === 0 && String(r.id) > afterId);
      })
      .slice(0, limit);
  }
  /** Endring gjort av noen andre (f.eks. nettsiden). */
  serverEdit(table: string, row: Record<string, unknown>) {
    const old = this.t(table).get(row.id as string);
    this.t(table).set(row.id as string, { ...old, ...row, updated_at: this.tick() });
  }
}

class FakeFiles implements RemoteFiles {
  stored = new Map<string, Blob>();
  async upload(path: string, blob: Blob) { this.stored.set(path, blob); }
  async download(path: string) {
    const b = this.stored.get(path);
    if (!b) throw new RejectedError('Object not found');
    return b;
  }
}

const TABLES = [{ name: 'customers', push: true }, { name: 'attachments', push: true }];
let db: LocalDb;
let server: FakeServer;
let files: FakeFiles;
let engine: SyncEngine;
let n = 0;

const ts = (s: number) => `2026-02-01T00:00:${String(s).padStart(2, '0')}Z`;
async function localSave(table: string, row: Record<string, unknown>, at: string) {
  const cur = await db.t(table).get(row.id as string);
  await db.t(table).put({ ...cur, ...row, client_updated_at: at, _dirty: 1, _v: (cur?._v ?? 0) + 1, _err: null } as Row);
}

beforeEach(() => {
  db = new LocalDb(`test-${n++}`);
  server = new FakeServer();
  files = new FakeFiles();
  engine = new SyncEngine(db, server, files, TABLES, () => Date.now(), { pullPageSize: 3 });
});
afterEach(async () => { await db.delete(); });

describe('SyncEngine (PWA)', () => {
  it('pusher lokale endringer og markerer dem synket', async () => {
    await localSave('customers', { id: 'c1', name: 'Kunde' }, ts(1));
    const r = await engine.sync();
    expect(r.outcome).toBe('OK');
    expect(server.t('customers').get('c1')?.name).toBe('Kunde');
    const local = await db.t('customers').get('c1');
    expect(local?._dirty).toBe(0);
    expect(local?.updated_at).toBeTruthy();
  });

  it('endring gjort under push forblir ulagret og pushes neste runde', async () => {
    await localSave('customers', { id: 'c1', name: 'Første' }, ts(1));
    server.onUpsert = async () => { server.onUpsert = null; await localSave('customers', { id: 'c1', name: 'Andre' }, ts(2)); };
    await engine.sync();
    expect(server.t('customers').get('c1')?.name).toBe('Andre');
    expect((await db.t('customers').get('c1'))?._dirty).toBe(0);
  });

  it('server vinner når den er nyere (LWW ved push), og konflikten logges', async () => {
    server.serverEdit('customers', { id: 'c1', name: 'Fra web', client_updated_at: ts(30) });
    await localSave('customers', { id: 'c1', name: 'Fra mobil' }, ts(10));
    await engine.sync();
    expect((await db.t('customers').get('c1'))?.name).toBe('Fra web');
    expect(server.t('customers').get('c1')?.name).toBe('Fra web');
    expect(await db.conflicts.count()).toBeGreaterThan(0);
  });

  it('lokal nyere endring vinner over eldre serverendring', async () => {
    server.serverEdit('customers', { id: 'c1', name: 'Fra web', client_updated_at: ts(5) });
    await localSave('customers', { id: 'c1', name: 'Fra mobil' }, ts(10));
    await engine.sync();
    expect(server.t('customers').get('c1')?.name).toBe('Fra mobil');
    expect((await db.t('customers').get('c1'))?.name).toBe('Fra mobil');
  });

  it('henter alle sider også når mange rader har samme updated_at (keyset)', async () => {
    const same = server.tick();
    for (let i = 0; i < 7; i++) server.t('customers').set(`c${i}`, { id: `c${i}`, name: `K${i}`, client_updated_at: ts(1), updated_at: same });
    await engine.sync();
    expect(await db.t('customers').count()).toBe(7);
    // Ny endring hentes ved neste runde (cursor + overlapp)
    server.serverEdit('customers', { id: 'c3', name: 'Endret', client_updated_at: ts(40) });
    const r = await engine.sync();
    expect((await db.t('customers').get('c3'))?.name).toBe('Endret');
    // Uendrede rader i overlappen telles ikke på nytt
    expect(r.pulled).toBe(1);
    expect(r.pulledBy).toEqual({ customers: 1 });
    expect((await engine.sync()).pulled).toBe(0);
  });

  it('en rad serveren avviser isoleres, resten går gjennom', async () => {
    await localSave('customers', { id: 'c1', name: 'OK 1' }, ts(1));
    await localSave('customers', { id: 'c2', name: 'x', title: 'AVVIS' }, ts(2));
    await localSave('customers', { id: 'c3', name: 'OK 3' }, ts(3));
    const r = await engine.sync();
    expect(r.outcome).toBe('PARTIAL');
    expect(server.t('customers').has('c1')).toBe(true);
    expect(server.t('customers').has('c3')).toBe(true);
    expect(server.t('customers').has('c2')).toBe(false);
    expect((await db.t('customers').get('c2'))?._err).toContain('constraint');
  });

  it('bilde lastes opp før metadata, og metadata ventes på til filen er oppe', async () => {
    await db.files.put({ id: 'a1', blob: new Blob(['jpg']) });
    await localSave('attachments', { id: 'a1', storage_path: 'o/deviations/d/a1.jpg', mime_type: 'image/jpeg', _file: 'LOCAL_PENDING', _attempts: 0, _next: 0 }, ts(1));
    const r = await engine.sync();
    expect(r.uploads).toBe(1);
    expect(files.stored.has('o/deviations/d/a1.jpg')).toBe(true);
    expect(server.t('attachments').has('a1')).toBe(true);
    const a = await db.t('attachments').get('a1');
    expect(a?._file).toBe('UPLOADED');
    expect(a?._dirty).toBe(0);
  });

  it('vedlegg fra server lastes ned', async () => {
    files.stored.set('o/x/a2.jpg', new Blob(['bilde']));
    server.serverEdit('attachments', { id: 'a2', storage_path: 'o/x/a2.jpg', mime_type: 'image/jpeg', client_updated_at: ts(1) });
    const r = await engine.sync();
    expect(r.downloads).toBe(1);
    expect((await db.t('attachments').get('a2'))?._file).toBe('DOWNLOADED');
    expect(await db.files.get('a2')).toBeTruthy();
  });

  it('markert bilde som ikke var lastet opp: originalen går til original_path, markert versjon til ny sti', async () => {
    await db.files.put({ id: 'a1', blob: new Blob(['markert']) });
    await db.files.put({ id: 'orig:a1', blob: new Blob(['original']) });
    await localSave('attachments', { id: 'a1', storage_path: 'o/d/a1-m1.jpg', original_path: 'o/d/a1.jpg', mime_type: 'image/jpeg',
      _file: 'LOCAL_PENDING', _orig: 'LOCAL_PENDING', _attempts: 0, _next: 0 }, ts(1));
    await engine.sync();
    expect(await files.stored.get('o/d/a1.jpg')?.text()).toBe('original');
    expect(await files.stored.get('o/d/a1-m1.jpg')?.text()).toBe('markert');
    expect(server.t('attachments').get('a1')?.original_path).toBe('o/d/a1.jpg');
    expect((await db.t('attachments').get('a1'))?._orig).toBe('UPLOADED');
  });

  it('bilde markert på en annen enhet: ny versjon lastes ned', async () => {
    files.stored.set('o/x/a2.jpg', new Blob(['gammel']));
    server.serverEdit('attachments', { id: 'a2', storage_path: 'o/x/a2.jpg', mime_type: 'image/jpeg', client_updated_at: ts(1) });
    await engine.sync();
    files.stored.set('o/x/a2-m9.jpg', new Blob(['ny']));
    server.serverEdit('attachments', { id: 'a2', storage_path: 'o/x/a2-m9.jpg', original_path: 'o/x/a2.jpg', mime_type: 'image/jpeg', client_updated_at: ts(2) });
    await engine.sync();
    expect((await db.t('attachments').get('a2'))?._file).toBe('DOWNLOADED');
    expect(await (await db.files.get('a2'))?.blob.text()).toBe('ny');
  });

  it('uten nett: runden avbrytes, ingenting markeres synket', async () => {
    await localSave('customers', { id: 'c1', name: 'Kunde' }, ts(1));
    server.offline = true;
    const r = await engine.sync();
    expect(r.outcome).toBe('NETWORK_ERROR');
    expect((await db.t('customers').get('c1'))?._dirty).toBe(1);
  });

  it('tapt bekreftelse: ekko fra server ved neste pull gir ingen konflikt', async () => {
    await localSave('customers', { id: 'c1', name: 'Kunde' }, ts(1));
    // Serveren lagret, men svaret gikk tapt
    server.serverEdit('customers', { id: 'c1', name: 'Kunde', client_updated_at: ts(1) });
    await db.t('customers').update('c1', { _dirty: 1 });
    const pushOnly = new SyncEngine(db, { ...server, upsert: async () => { throw new NetworkError('x'); } } as unknown as RemoteSource, null, TABLES);
    await pushOnly.sync();
    const r = await engine.sync();
    expect(r.conflicts).toBe(0);
    expect((await db.t('customers').get('c1'))?._dirty).toBe(0);
  });
});
