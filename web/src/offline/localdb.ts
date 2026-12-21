import Dexie, { type Table } from 'dexie';
import type { DraftRow } from './drafts';

/*
 * Lokal database i nettleseren (IndexedDB) for mobilappen (PWA).
 * Hver tabell speiler Supabase-tabellen 1:1. Felt som starter med «_» er KUN lokale
 * og sendes aldri til serveren:
 *   _dirty  1 = endret lokalt, ikke bekreftet av server
 *   _v      lokal versjon (økes ved hver lokal endring; vern mot endring under push)
 *   _err    feilmelding fra siste push
 * Vedlegg har i tillegg filtilstand (_file), forsøk (_attempts), neste forsøk (_next)
 * og feil (_terr). Selve bildene ligger i tabellen «files» (Blob).
 */

export type Row = Record<string, unknown> & {
  id: string;
  client_updated_at?: string;
  updated_at?: string | null;
  deleted_at?: string | null;
  _dirty?: 0 | 1;
  _v?: number;
  _err?: string | null;
};

export type FileState = 'LOCAL_PENDING' | 'UPLOADED' | 'FAILED' | 'REMOTE_ONLY' | 'DOWNLOADED';

export type AttachmentRow = Row & {
  _file?: FileState;
  _attempts?: number;
  _next?: number;
  _terr?: string | null;
  /** Originalbildet (ved markering) venter på opplasting til original_path. Ligger lokalt i files som «orig:<id>». */
  _orig?: 'LOCAL_PENDING' | 'UPLOADED';
};

/**
 * push: sendes fra telefonen. pull: false = hentes ikke til telefonen.
 * scoped: hentes bare innenfor brukerens arbeidsmengde (ik_mobile_pull) og ryddes når den faller ut.
 */
export interface SyncTableSpec { name: string; push: boolean; pull?: boolean; scoped?: boolean; optional?: boolean }

/** Tabellene som synkes, i FK-rekkefølge (foreldre før barn). Samme som appen. */
export const SYNC_TABLES: SyncTableSpec[] = [
  { name: 'organizations', push: false },
  { name: 'profiles', push: false },
  { name: 'customers', push: true },
  { name: 'buildings', push: true },
  { name: 'installations', push: true },
  // Leietakere (migrasjon 44): hele firmaet som bygg; kan legges til og endres i appen. Valgfri før migrasjonen er kjørt.
  { name: 'tenants', push: true, optional: true },
  { name: 'checklist_templates', push: true },
  { name: 'checklist_items', push: true },
  // Sjekkpunktbanken: tekniker kan bare sende egne forslag (styres av databasen)
  { name: 'checkpoint_bank', push: true },
  { name: 'form_templates', push: false },
  // Armaturregisteret (nødlys): bare admin endrer, på nettsiden. Valgfri: synk virker også før migrasjon 32.
  { name: 'luminaires', push: false, optional: true },
  // Årshjul og utstyr brukes ikke i appen (planlegging skjer i nettleseren)
  { name: 'schedule_tasks', push: true, pull: false },
  // Arbeidsmengden: egne kontroller (aktive + fullført siste 30 dager), forrige kontroll på anlegget,
  // åpne avvik på anleggene, egne ordre – se ik_mobile_scope i migrasjon 21
  { name: 'inspections', push: true, scoped: true },
  { name: 'inspection_results', push: true, scoped: true },
  { name: 'inspection_measurements', push: true, scoped: true },
  { name: 'inspection_forms', push: true, scoped: true },
  { name: 'work_orders', push: true, scoped: true },
  { name: 'deviations', push: true, scoped: true },
  { name: 'deviation_actions', push: true, scoped: true },
  { name: 'asset_items', push: true, pull: false },
  { name: 'attachments', push: true, scoped: true },
];

export interface Conflict { id?: number; table: string; rowId: string; resolution: 'SERVER_WON' | 'LOCAL_KEPT'; local: unknown; server: unknown; at: string }
export interface SyncRun {
  id?: number; startedAt: string; finishedAt: string; outcome: string; message: string | null;
  pushed: number; pulled: number; conflicts: number; uploads: number; downloads: number; errors: number;
  pushedBy?: Record<string, number>; pulledBy?: Record<string, number>;
}

export class LocalDb extends Dexie {
  drafts!: Table<DraftRow, string>;
  files!: Table<{ id: string; blob: Blob }, string>;
  meta!: Table<{ key: string; value: unknown }, string>;
  conflicts!: Table<Conflict, number>;
  runs!: Table<SyncRun, number>;

  constructor(name = 'internkontroll') {
    super(name);
    const idx: Record<string, string> = {
      organizations: 'id, _dirty',
      profiles: 'id, _dirty',
      customers: 'id, _dirty',
      buildings: 'id, _dirty, customer_id',
      installations: 'id, _dirty, building_id',
      tenants: 'id, _dirty, building_id',
      checklist_templates: 'id, _dirty, discipline',
      checklist_items: 'id, _dirty, template_id',
      checkpoint_bank: 'id, _dirty, fag',
      form_templates: 'id, _dirty',
      luminaires: 'id, _dirty, produsent',
      schedule_tasks: 'id, _dirty, installation_id',
      inspections: 'id, _dirty, installation_id',
      inspection_results: 'id, _dirty, inspection_id',
      inspection_measurements: 'id, _dirty, inspection_id, inspection_result_id',
      inspection_forms: 'id, _dirty, inspection_id',
      work_orders: 'id, _dirty, assignee_id',
      deviations: 'id, _dirty, installation_id, inspection_id, inspection_result_id, work_order_id, form_id',
      deviation_actions: 'id, _dirty, deviation_id',
      asset_items: 'id, _dirty, installation_id',
      attachments: 'id, _dirty, _file, deviation_id, deviation_action_id, inspection_result_id, building_id, inspection_form_id, installation_id, inspection_id',
      files: 'id',
      meta: 'key',
      conflicts: '++id, at',
      runs: '++id, startedAt',
    };
    const { luminaires: _l, tenants: _t, ...v3 } = idx; void _l; void _t;
    this.version(3).stores(v3); // 2: sjekkpunktbank, 3: vedlegg (PDF) på kontroll – indeks attachments.inspection_id
    this.version(4).stores({ ...v3, luminaires: idx.luminaires }); // 4: armaturregister (nødlys)
    this.version(5).stores(idx); // 5: leietakere
    this.version(6).stores({ drafts: 'id, inspection_id' }); // 6: utkast til avvik (bare lokalt)
  }

  t(name: string): Table<Row, string> {
    return this.table(name) as Table<Row, string>;
  }

  async getMeta<T>(key: string): Promise<T | undefined> {
    return (await this.meta.get(key))?.value as T | undefined;
  }

  async setMeta(key: string, value: unknown) {
    await this.meta.put({ key, value });
  }

  /** Alle tabeller (for transaksjoner som berører flere). */
  get allTables() {
    return this.tables;
  }

  /** Tøm alt (ny bruker på enheten). */
  async clearAll() {
    await this.transaction('rw', this.tables, async () => {
      await Promise.all(this.tables.map((t) => t.clear()));
    });
  }
}

let instance: LocalDb | null = null;
export function localDb(): LocalDb {
  instance ??= new LocalDb();
  return instance;
}
/** Feltene som sendes til serveren (alt uten «_»). */
export function serverFields(row: Row): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) if (!k.startsWith('_')) out[k] = v;
  return out;
}

/** Lokale felt (beholdes når serverversjonen skrives lokalt). */
export function localFields(row: Row | undefined): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (!row) return out;
  for (const [k, v] of Object.entries(row)) if (k.startsWith('_')) out[k] = v;
  return out;
}
