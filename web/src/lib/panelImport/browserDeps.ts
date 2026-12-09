import type { PanelDeps } from './index';

/**
 * Bibliotekene for innlesing i nettleseren. Lastes først når brukeren velger en fil.
 * Alt skjer lokalt – filen sendes ingen steder.
 */
async function ensureBuffer() {
  const { Buffer } = await import('buffer');
  const g = globalThis as unknown as { Buffer?: unknown; process?: unknown };
  if (!g.Buffer) g.Buffer = Buffer;
  // Noen av avhengighetene (krypto-/strømbiblioteker) forventer Nodes «process»
  if (!g.process) g.process = { env: {}, browser: true, version: '', versions: {}, nextTick: (f: (...a: unknown[]) => void, ...a: unknown[]) => queueMicrotask(() => f(...a)) };
  return Buffer;
}

export const browserPanelDeps: PanelDeps = {
  async bunzip(bytes) {
    const Buffer = await ensureBuffer();
    const mod = (await import('seek-bzip')) as unknown as { default?: { decode(b: unknown): Uint8Array }; decode?(b: unknown): Uint8Array };
    const decode = mod.decode ?? mod.default!.decode;
    return new Uint8Array(decode(Buffer.from(bytes)));
  },
  async openSqlite(bytes) {
    const [{ default: initSqlJs }, { default: wasmUrl }] = await Promise.all([import('sql.js'), import('sql.js/dist/sql-wasm.wasm?url')]);
    const SQL = await initSqlJs({ locateFile: () => wasmUrl });
    return new SQL.Database(bytes);
  },
  async readMdb(bytes) {
    const Buffer = await ensureBuffer();
    const { default: MDBReader } = await import('mdb-reader');
    const r = new MDBReader(Buffer.from(bytes) as never);
    const names = new Set(r.getTableNames());
    return (name) => (names.has(name) ? (r.getTable(name).getData() as Record<string, unknown>[]) : []);
  },
};
