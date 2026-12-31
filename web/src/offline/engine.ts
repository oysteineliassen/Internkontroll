import { compareTs, maxTs, minusMinutes, nowIso } from './time';
import { type AttachmentRow, type LocalDb, type Row, type SyncTableSpec, localFields, serverFields } from './localdb';

/*
 * Synkmotoren for mobilappen (PWA):
 *
 *  1. Last opp ventende filer. Vedleggsmetadata pushes først når filen ligger på serveren.
 *  2. Push dirty rader tabell for tabell i FK-rekkefølge.
 *  3. Pull endrede rader per tabell (updated_at >= cursor - 2 min overlapp), med sidevis henting.
 *  4. Push på nytt hvis noe ble endret lokalt underveis.
 *  5. Last ned manglende filer.
 *
 * Ingenting markeres ferdig før serveren har bekreftet det; upsert på klient-id er idempotent.
 * Cursor og rader lagres i samme lokale transaksjon. En rad serveren avviser isoleres og
 * merkes med feil uten å stoppe resten. Nett-/innloggingsfeil avbryter runden.
 */

export class NetworkError extends Error {}
export class AuthError extends Error {}
export class RejectedError extends Error {}

/** Brukerens arbeidsmengde (id-er) fra serveren. */
export interface Scope { inspections: string[]; reference: string[]; deviations: string[]; orders: string[]; buildings: string[] }
/** Bare radene som hører til disse (nye i arbeidsmengden) – uavhengig av tidspunkt. */
export interface ScopeOnly { inspections?: string[]; deviations?: string[] }

export interface RemoteSource {
  upsert(table: string, rows: Record<string, unknown>[]): Promise<Record<string, unknown>[]>;
  fetchByIds(table: string, ids: string[]): Promise<Record<string, unknown>[]>;
  pullPage(table: string, afterTs: string | null, afterId: string | null, limit: number): Promise<Record<string, unknown>[]>;
  /** Arbeidsmengde (valgfri). Mangler den, eller serveren ikke har den ennå, hentes alt som før. */
  scope?(): Promise<Scope>;
  pullScopedPage?(table: string, afterTs: string | null, afterId: string | null, limit: number, only?: ScopeOnly): Promise<Record<string, unknown>[]>;
}

export interface RemoteFiles {
  upload(path: string, blob: Blob, mimeType: string): Promise<void>;
  download(path: string): Promise<Blob>;
}

export type Outcome = 'OK' | 'PARTIAL' | 'NETWORK_ERROR' | 'AUTH_ERROR' | 'FAILED';
export interface RowError { table: string; rowId: string; message: string }
export interface SyncReport {
  startedAt: string; finishedAt: string; outcome: Outcome; message: string | null;
  pushed: number; pulled: number; conflicts: number; uploads: number; downloads: number;
  /** Antall per tabell (for «Sendt: 5 avvik, 20 sjekkpunkter»). */
  pushedBy?: Record<string, number>; pulledBy?: Record<string, number>;
  rowErrors: RowError[]; tableErrors: { table: string; message: string }[];
}

export const MAX_UPLOAD_ATTEMPTS = 10;

function tally(r: SyncReport, key: 'pushedBy' | 'pulledBy', table: string) {
  const m = (r[key] ??= {});
  m[table] = (m[table] ?? 0) + 1;
}
/** Eksponentiell backoff: 30 s, 1 min, 2 min … maks 1 time. */
export function retryDelayMs(attempts: number): number {
  if (attempts <= 0) return 0;
  return Math.min(30_000 * 2 ** Math.min(attempts - 1, 20), 3_600_000);
}

export interface EngineConfig {
  pushBatchSize: number; pullPageSize: number; pullOverlapMinutes: number; maxBatches: number; fileBatch: number;
  /** Hvilke bilder som skal lastes ned (bygges på nytt for hver runde). Standard: alle. */
  downloadFilter?: () => Promise<(a: AttachmentRow) => boolean>;
}
const DEFAULTS: EngineConfig = { pushBatchSize: 200, pullPageSize: 500, pullOverlapMinutes: 2, maxBatches: 1000, fileBatch: 20 };

const isAttachments = (t: string) => t === 'attachments';
const PENDING_FILE = new Set(['LOCAL_PENDING', 'FAILED']);

export class SyncEngine {
  private running: Promise<SyncReport> | null = null;
  private cfg: EngineConfig;

  constructor(
    private db: LocalDb,
    private remote: RemoteSource,
    private files: RemoteFiles | null,
    private tables: SyncTableSpec[],
    private now: () => number = Date.now,
    cfg: Partial<EngineConfig> = {},
  ) {
    this.cfg = { ...DEFAULTS, ...cfg };
  }

  /** Én synkrunde. Parallelle kall får samme runde. */
  sync(): Promise<SyncReport> {
    this.running ??= this.run().finally(() => { this.running = null; });
    return this.running;
  }

  /** Bare send lokale endringer (og bilder). Henter og rydder ingenting. Brukes til automatisk sending. */
  pushOnly(): Promise<SyncReport> {
    this.running ??= this.runPush().finally(() => { this.running = null; });
    return this.running;
  }

  private async runPush(): Promise<SyncReport> {
    const r: SyncReport = {
      startedAt: nowIso(), finishedAt: '', outcome: 'FAILED', message: null,
      pushed: 0, pulled: 0, conflicts: 0, uploads: 0, downloads: 0, pushedBy: {}, pulledBy: {}, rowErrors: [], tableErrors: [],
    };
    try {
      if (this.files) r.uploads += await this.uploadPending();
      await this.pushAll(r, new Map());
      r.outcome = r.rowErrors.length === 0 && r.tableErrors.length === 0 ? 'OK' : 'PARTIAL';
    } catch (e) {
      r.outcome = e instanceof NetworkError ? 'NETWORK_ERROR' : e instanceof AuthError ? 'AUTH_ERROR' : 'FAILED';
      r.message = e instanceof Error ? e.message : String(e);
    }
    r.finishedAt = nowIso();
    return r;
  }

  /** Antall lokale endringer som ikke er sendt (rader + bilder som venter). */
  async pendingCount(): Promise<number> {
    let n = 0;
    for (const t of this.tables) if (t.push) n += await this.db.t(t.name).where('_dirty').equals(1).count();
    return n;
  }

  private async run(): Promise<SyncReport> {
    const r: SyncReport = {
      startedAt: nowIso(), finishedAt: '', outcome: 'FAILED', message: null,
      pushed: 0, pulled: 0, conflicts: 0, uploads: 0, downloads: 0, pushedBy: {}, pulledBy: {}, rowErrors: [], tableErrors: [],
    };
    const failed = new Map<string, Set<string>>();
    try {
      if (this.files) r.uploads += await this.uploadPending();
      await this.pushAll(r, failed);
      await this.pullAll(r);
      const failedCount = [...failed.values()].reduce((n, s) => n + s.size, 0);
      let dirty = 0;
      for (const t of this.tables) if (t.push) dirty += (await this.dirtyRows(t.name, 1_000_000, new Set())).length;
      if (dirty > failedCount) await this.pushAll(r, failed);
      if (this.files) r.downloads += await this.downloadMissing();
      r.outcome = r.rowErrors.length === 0 && r.tableErrors.length === 0 ? 'OK' : 'PARTIAL';
    } catch (e) {
      r.outcome = e instanceof NetworkError ? 'NETWORK_ERROR' : e instanceof AuthError ? 'AUTH_ERROR' : 'FAILED';
      r.message = e instanceof Error ? e.message : String(e);
    }
    r.finishedAt = nowIso();
    return r;
  }

  // ------------------------------------------------------------------ lokal tilgang

  private async dirtyRows(table: string, limit: number, exclude: Set<string>): Promise<Row[]> {
    const rows = await this.db.t(table).where('_dirty').equals(1).toArray();
    return rows
      .filter((x) => !exclude.has(x.id))
      .filter((x) => !isAttachments(table) || !PENDING_FILE.has((x as AttachmentRow)._file ?? '') || x.deleted_at != null)
      .sort((a, b) => compareTs(a.client_updated_at, b.client_updated_at))
      .slice(0, limit);
  }

  /** Serverversjon lokalt, med lokale felt (filtilstand) beholdt. */
  private merged(table: string, existing: Row | undefined, server: Record<string, unknown>, v: number): Row {
    const local = isAttachments(table)
      ? existing
        ? (existing as AttachmentRow).storage_path !== server.storage_path && ['DOWNLOADED', 'UPLOADED'].includes((existing as AttachmentRow)._file ?? '')
          // Bildet er byttet (markert på en annen enhet): hent den nye versjonen
          ? { _file: 'REMOTE_ONLY', _attempts: 0, _next: 0, _terr: null, _orig: (existing as AttachmentRow)._orig }
          : { _file: (existing as AttachmentRow)._file, _attempts: (existing as AttachmentRow)._attempts, _next: (existing as AttachmentRow)._next, _terr: (existing as AttachmentRow)._terr, _orig: (existing as AttachmentRow)._orig }
        : { _file: 'REMOTE_ONLY', _attempts: 0, _next: 0, _terr: null }
      : {};
    return { ...(server as Row), ...local, _dirty: 0, _v: v, _err: null };
  }

  private tx<T>(fn: () => Promise<T>): Promise<T> {
    return this.db.transaction('rw', this.db.tables, fn);
  }

  private async logConflict(table: string, rowId: string, resolution: 'SERVER_WON' | 'LOCAL_KEPT', local: unknown, server: unknown, r: SyncReport) {
    await this.db.conflicts.add({ table, rowId, resolution, local, server, at: nowIso() });
    r.conflicts++;
  }

  // ------------------------------------------------------------------ push

  private async pushAll(r: SyncReport, failed: Map<string, Set<string>>) {
    for (const spec of this.tables) if (spec.push) await this.pushTable(spec.name, r, failed);
  }

  private async pushTable(table: string, r: SyncReport, failedAll: Map<string, Set<string>>) {
    const failed = failedAll.get(table) ?? new Set<string>();
    failedAll.set(table, failed);
    for (let i = 0; i < this.cfg.maxBatches; i++) {
      const batch = await this.dirtyRows(table, this.cfg.pushBatchSize, failed);
      if (batch.length === 0) return;
      try {
        const written = await this.remote.upsert(table, batch.map(serverFields));
        for (const id of await this.handlePushResponse(table, batch, written, r)) failed.add(id);
      } catch (e) {
        if (!(e instanceof RejectedError)) throw e;
        // Finn raden(e) som feiler ved å sende én og én.
        for (const row of batch) {
          try {
            const written = await this.remote.upsert(table, [serverFields(row)]);
            for (const id of await this.handlePushResponse(table, [row], written, r)) failed.add(id);
          } catch (single) {
            if (!(single instanceof RejectedError)) throw single;
            failed.add(row.id);
            await this.db.t(table).update(row.id, { _err: single.message || 'Avvist av server' });
            r.rowErrors.push({ table, rowId: row.id, message: single.message || 'Avvist av server' });
          }
        }
      }
    }
  }

  /** @return id-er som ikke kan løses i denne runden. */
  private async handlePushResponse(table: string, sent: Row[], written: Record<string, unknown>[], r: SyncReport): Promise<Set<string>> {
    const byId = new Map(written.map((w) => [w.id as string, w]));
    const rejected: Row[] = [];
    await this.tx(async () => {
      for (const row of sent) {
        const server = byId.get(row.id);
        if (!server) { rejected.push(row); continue; }
        const current = await this.db.t(table).get(row.id);
        // Endret lokalt mens vi pushet → behold lokal endring, pushes neste runde.
        if (!current || (current._v ?? 0) !== (row._v ?? 0)) continue;
        await this.db.t(table).put(this.merged(table, current, server, current._v ?? 0));
        r.pushed++;
        tally(r, 'pushedBy', table);
      }
    });
    const unresolved = new Set<string>();
    if (rejected.length === 0) return unresolved;

    // Serveren har en nyere versjon (last-write-wins). Hent den og overskriv lokalt.
    const serverRows = new Map((await this.remote.fetchByIds(table, rejected.map((x) => x.id))).map((s) => [s.id as string, s]));
    await this.tx(async () => {
      for (const row of rejected) {
        const server = serverRows.get(row.id);
        const current = await this.db.t(table).get(row.id);
        if (!server) {
          await this.db.t(table).update(row.id, { _err: 'Ble ikke lagret på server, og finnes ikke der' });
          r.rowErrors.push({ table, rowId: row.id, message: 'Ikke lagret på server' });
          unresolved.add(row.id);
          continue;
        }
        if (current && (current._v ?? 0) !== (row._v ?? 0)) continue;
        await this.db.t(table).put(this.merged(table, current, server, current?._v ?? 0));
        await this.logConflict(table, row.id, 'SERVER_WON', serverFields(row), server, r);
      }
    });
    return unresolved;
  }

  // ------------------------------------------------------------------ pull

  private async pullAll(r: SyncReport) {
    // Arbeidsmengden hentes etter push, så kontroller som nettopp er sendt er med.
    let scope: Scope | null = null;
    if (this.remote.scope && this.remote.pullScopedPage) {
      try { scope = await this.remote.scope(); }
      catch (e) { if (!(e instanceof RejectedError)) throw e; scope = null; /* serveren mangler migrasjon 21: hent alt */ }
    }
    const prev = scope ? await this.db.getMeta<{ inspections: string[]; deviations: string[] }>('scope:last') : undefined;
    const ok = new Set<string>();
    for (const spec of this.tables) {
      if (spec.pull === false) continue;
      try {
        const viaScope = !!(scope && spec.scoped);
        await this.pullTable(spec.name, r, viaScope ? {} : null);
        if (viaScope && scope) {
          // Nye kontroller/avvik i arbeidsmengden: hent alt innhold (også eldre enn cursoren)
          const known = prev ? new Set([...prev.inspections, ...prev.deviations]) : null;
          const newIns = [...scope.inspections, ...scope.reference].filter((id) => !known || !known.has(id));
          const newDev = scope.deviations.filter((id) => !known || !known.has(id));
          if (known && (newIns.length || newDev.length)) {
            for (let i = 0; i < Math.max(newIns.length, newDev.length); i += 100) {
              await this.pullTable(spec.name, r, { inspections: newIns.slice(i, i + 100), deviations: newDev.slice(i, i + 100) });
            }
          }
        }
        ok.add(spec.name);
        if (spec.optional) await this.db.setMeta(`has:${spec.name}`, true);
      } catch (e) {
        if (!(e instanceof RejectedError)) throw e;
        // Valgfrie tabeller (f.eks. armaturregisteret før migrasjonen er kjørt) skal ikke gi synkfeil
        if (!spec.optional) r.tableErrors.push({ table: spec.name, message: e.message || 'Henting feilet' });
        else await this.db.setMeta(`has:${spec.name}`, false);
      }
    }
    // Sikring: serveren svarer plutselig med ingen kontroller mens telefonen har aktive kontroller
    // (f.eks. feil innlogging eller feil på serveren) → ikke rydd noe denne gangen.
    const suspicious = !!scope && scope.inspections.length === 0
      && (await this.db.t('inspections').toArray()).some((k) => k.deleted_at == null && k.status !== 'fullfort');
    if (suspicious) r.message = 'Serveren svarte uten kontroller – ingenting ble ryddet bort på telefonen';
    if (scope && !suspicious && this.tables.filter((t) => t.scoped && t.pull !== false).every((t) => ok.has(t.name))) {
      await this.db.setMeta('scope:last', { inspections: [...scope.inspections, ...scope.reference], deviations: scope.deviations });
      await this.prune(scope);
    }
  }

  /**
   * Fjern det som har falt ut av arbeidsmengden (f.eks. kontroll fullført for over 30 dager siden).
   * Aldri noe som ikke er sendt: rader som er endret lokalt, filer som venter, og kontroller/avvik
   * som har slike rader under seg, blir liggende.
   */
  private async prune(scope: Scope) {
    const ins = new Set([...scope.inspections, ...scope.reference]);
    const active = new Set(scope.inspections);
    const dev = new Set(scope.deviations);
    const ord = new Set(scope.orders);
    const bld = new Set(scope.buildings);
    const has = (n: string) => this.tables.some((t) => t.name === n && t.scoped);
    // Endret lokalt og ikke sendt, eller fil som venter på opplasting
    const keepLocal = (x: Row) => x._dirty === 1 || PENDING_FILE.has((x as AttachmentRow)._file ?? '');
    const all = async (t: string) => (has(t) ? await this.db.t(t).toArray() : []);
    const [insp, results, meas, forms, devs, actions, orders, atts] = await Promise.all(
      ['inspections', 'inspection_results', 'inspection_measurements', 'inspection_forms', 'deviations', 'deviation_actions', 'work_orders', 'attachments'].map(all));
    // Fest kontroller/avvik som har ulagrede rader under seg
    for (const x of [...results, ...meas, ...forms]) if (keepLocal(x)) ins.add(x.inspection_id as string);
    for (const x of insp) if (keepLocal(x)) ins.add(x.id);
    for (const x of actions) if (keepLocal(x)) dev.add(x.deviation_id as string);
    for (const x of devs) if (keepLocal(x)) dev.add(x.id);
    // Avvik fra før som ble utbedret under en av kontrollene mine, trengs i kontrollen og i rapporten
    const mine = insp.filter((k) => active.has(k.id) && k.started_at);
    const ms = (v: unknown) => Date.parse(String(v ?? ''));
    for (const x of devs) if (x.status !== 'apen' && x.closed_at && mine.some((k) => k.installation_id === x.installation_id
      && ms(x.closed_at) >= ms(k.started_at) && !(ms(x.closed_at) > ms(k.completed_at)))) dev.add(x.id);
    for (const a of atts) if (keepLocal(a)) {
      if (a.inspection_id) ins.add(a.inspection_id as string);
      if (a.deviation_id) dev.add(a.deviation_id as string);
    }
    const resultIns = new Map(results.map((x) => [x.id, x.inspection_id as string]));
    const formIns = new Map(forms.map((x) => [x.id, x.inspection_id as string]));
    const actionDev = new Map(actions.map((x) => [x.id, x.deviation_id as string]));
    for (const a of atts) if (keepLocal(a)) {
      if (a.inspection_result_id) ins.add(resultIns.get(a.inspection_result_id as string) ?? '');
      if (a.inspection_form_id) ins.add(formIns.get(a.inspection_form_id as string) ?? '');
      if (a.deviation_action_id) dev.add(actionDev.get(a.deviation_action_id as string) ?? '');
    }
    const keepAtt = (a: Row) =>
      (a.inspection_id != null && active.has(a.inspection_id as string) && ins.has(a.inspection_id as string))
      || (a.inspection_result_id != null && active.has(resultIns.get(a.inspection_result_id as string) ?? ''))
      || (a.inspection_form_id != null && ins.has(formIns.get(a.inspection_form_id as string) ?? ''))
      || (a.deviation_id != null && dev.has(a.deviation_id as string))
      || (a.deviation_action_id != null && dev.has(actionDev.get(a.deviation_action_id as string) ?? ''))
      || ((a.kind === 'forside' || a.kind === 'plantegning') && a.building_id != null && bld.has(a.building_id as string));
    const drop: [string, Row[]][] = [
      ['inspections', insp.filter((x) => !ins.has(x.id))],
      ['inspection_results', results.filter((x) => !ins.has(x.inspection_id as string))],
      ['inspection_measurements', meas.filter((x) => !ins.has(x.inspection_id as string))],
      ['inspection_forms', forms.filter((x) => !(active.has(x.inspection_id as string) || (ins.has(x.inspection_id as string) && keepLocal(x))))],
      ['deviations', devs.filter((x) => !dev.has(x.id))],
      ['deviation_actions', actions.filter((x) => !dev.has(x.deviation_id as string))],
      ['work_orders', orders.filter((x) => !ord.has(x.id))],
      ['attachments', atts.filter((a) => !keepAtt(a))],
    ];
    await this.tx(async () => {
      for (const [table, rows] of drop) {
        const ids = rows.filter((x) => !keepLocal(x)).map((x) => x.id);
        if (!ids.length) continue;
        await this.db.t(table).bulkDelete(ids);
        if (isAttachments(table)) await this.db.files.bulkDelete([...ids, ...ids.map((i) => `orig:${i}`)]);
      }
    });
  }

  /** @param scoped null = vanlig henting; {} = innenfor arbeidsmengden; med id-er = alt for nye kontroller/avvik */
  private async pullTable(table: string, r: SyncReport, scoped: ScopeOnly | null = null) {
    const only = scoped && (scoped.inspections?.length || scoped.deviations?.length) ? scoped : null;
    const cursor = only ? null : await this.db.getMeta<string>(`cursor:${table}`);
    let afterTs: string | null = cursor ? minusMinutes(cursor, this.cfg.pullOverlapMinutes) : null;
    let afterId: string | null = null;
    for (let i = 0; i < this.cfg.maxBatches; i++) {
      const page = scoped && this.remote.pullScopedPage
        ? await this.remote.pullScopedPage(table, afterTs, afterId, this.cfg.pullPageSize, only ?? undefined)
        : await this.remote.pullPage(table, afterTs, afterId, this.cfg.pullPageSize);
      if (page.length === 0) return;
      await this.tx(async () => {
        for (const server of page) await this.applyPulled(table, server, r);
        let newest: string | null = null;
        for (const s of page) if (typeof s.updated_at === 'string') newest = newest ? maxTs(newest, s.updated_at) : s.updated_at;
        if (newest) {
          // Cursor går aldri bakover.
          const current = await this.db.getMeta<string>(`cursor:${table}`);
          await this.db.setMeta(`cursor:${table}`, maxTs(current ?? null, newest));
        }
      });
      if (page.length < this.cfg.pullPageSize) return;
      const last = page[page.length - 1];
      afterTs = last.updated_at as string;
      afterId = last.id as string;
    }
  }

  private async applyPulled(table: string, server: Record<string, unknown>, r: SyncReport) {
    const current = await this.db.t(table).get(server.id as string);
    // Uendret siden sist (hentes på nytt pga. overlappen bakover i tid): ikke skriv og ikke tell
    if (current && !current._dirty && typeof current.updated_at === 'string' && typeof server.updated_at === 'string'
      && compareTs(current.updated_at, server.updated_at) === 0) return;
    if (!current || !current._dirty) {
      await this.db.t(table).put(this.merged(table, current, server, current?._v ?? 0));
      r.pulled++;
      tally(r, 'pulledBy', table);
      return;
    }
    // Lokalt endret og ikke pushet: last-write-wins på client_updated_at.
    const cmp = compareTs(server.client_updated_at as string, current.client_updated_at);
    if (cmp === 0) {
      // Ekko av vår egen push (push lyktes, men bekreftelsen gikk tapt).
      await this.db.t(table).put(this.merged(table, current, server, current._v ?? 0));
      r.pulled++;
    } else if (cmp > 0) {
      await this.db.t(table).put(this.merged(table, current, server, current._v ?? 0));
      r.pulled++;
      tally(r, 'pulledBy', table);
      await this.logConflict(table, current.id, 'SERVER_WON', serverFields(current), server, r);
    } else {
      await this.logConflict(table, current.id, 'LOCAL_KEPT', serverFields(current), server, r);
    }
  }

  // ------------------------------------------------------------------ filer

  private async fileBatch(state: 'LOCAL_PENDING' | 'REMOTE_ONLY', tried: Set<string>, wanted: (a: AttachmentRow) => boolean = () => true): Promise<AttachmentRow[]> {
    const rows = (await this.db.t('attachments').where('_file').equals(state).toArray()) as AttachmentRow[];
    const now = this.now();
    return rows
      .filter((a) => !tried.has(a.id) && a.deleted_at == null && (a._next ?? 0) <= now && wanted(a))
      .slice(0, this.cfg.fileBatch);
  }

  private async attemptFailed(a: AttachmentRow, msg: string, permanent: boolean) {
    const attempts = (a._attempts ?? 0) + 1;
    const fail = permanent && a._file === 'LOCAL_PENDING';
    await this.db.t('attachments').update(a.id, {
      _attempts: attempts, _next: this.now() + retryDelayMs(attempts), _terr: msg, ...(fail ? { _file: 'FAILED' } : {}),
    });
  }

  async uploadPending(): Promise<number> {
    let count = 0;
    const tried = new Set<string>();
    for (;;) {
      const batch = await this.fileBatch('LOCAL_PENDING', tried);
      if (batch.length === 0) return count;
      for (const a of batch) {
        tried.add(a.id);
        const file = await this.db.files.get(a.id);
        if (!file) { await this.attemptFailed(a, 'Lokal bildefil mangler', true); continue; }
        try {
          // Markert bilde som ikke var lastet opp ennå: originalen først (til original_path)
          if (a._orig === 'LOCAL_PENDING' && a.original_path) {
            const orig = await this.db.files.get(`orig:${a.id}`);
            if (orig) await this.files!.upload(a.original_path as string, orig.blob, 'image/jpeg');
            await this.db.t('attachments').update(a.id, { _orig: 'UPLOADED' });
          }
          await this.files!.upload(a.storage_path as string, file.blob, (a.mime_type as string) || 'image/jpeg');
          // Bare hvis bildet ikke ble byttet (markert) mens det ble lastet opp – ellers må den nye versjonen opp også
          await this.db.t('attachments').where('id').equals(a.id)
            .modify((x: AttachmentRow) => { if (x.storage_path === a.storage_path) Object.assign(x, { _file: 'UPLOADED', _attempts: 0, _next: 0, _terr: null }); });
          count++;
        } catch (e) {
          if (e instanceof NetworkError || e instanceof AuthError) throw e;
          const attempts = (a._attempts ?? 0) + 1;
          await this.attemptFailed(a, e instanceof Error ? e.message : 'Opplasting feilet', attempts >= MAX_UPLOAD_ATTEMPTS);
        }
      }
    }
  }

  async downloadMissing(): Promise<number> {
    let count = 0;
    const tried = new Set<string>();
    const wanted = this.cfg.downloadFilter ? await this.cfg.downloadFilter() : undefined;
    for (;;) {
      const batch = await this.fileBatch('REMOTE_ONLY', tried, wanted);
      if (batch.length === 0) return count;
      for (const a of batch) {
        tried.add(a.id);
        try {
          const blob = await this.files!.download(a.storage_path as string);
          await this.db.transaction('rw', [this.db.files, this.db.t('attachments')], async () => {
            await this.db.files.put({ id: a.id, blob });
            await this.db.t('attachments').update(a.id, { _file: 'DOWNLOADED', _attempts: 0, _next: 0, _terr: null });
          });
          count++;
        } catch (e) {
          if (e instanceof NetworkError || e instanceof AuthError) throw e;
          await this.attemptFailed(a, e instanceof Error ? e.message : 'Nedlasting feilet', false);
        }
      }
    }
  }
}

export { localFields };
