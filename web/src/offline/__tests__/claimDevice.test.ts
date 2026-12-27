import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { localDb, type Row } from '../localdb';
import { claimDevice, clearDevice, localDataLost, markSynced } from '../sync';

const store = new Map<string, string>();
vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });

const put = (t: string, r: Record<string, unknown>) => localDb().t(t).put({ org_id: 'o', deleted_at: null, client_updated_at: '', _dirty: 0, ...r } as unknown as Row);
const owner = () => localDb().getMeta<string>('owner');
const rows = () => localDb().t('inspections').count();

describe('bytte av bruker på telefonen', () => {
  beforeEach(async () => {
    store.clear(); await localDb().clearAll();
    // Kari har brukt telefonen og synket
    await localDb().setMeta('owner', 'kari'); markSynced('kari');
    await put('profiles', { id: 'kari', full_name: 'Kari Tekniker' });
    await put('inspections', { id: 'k' });
  });
  it('samme bruker beholder alt', async () => {
    await put('deviations', { id: 'd', _dirty: 1 });
    expect(await claimDevice('kari')).toBeNull();
    expect([await rows(), await owner()]).toEqual([1, 'kari']);
  });
  it('ny bruker: alt er sendt → dataene fra forrige bruker tømmes', async () => {
    expect(await claimDevice('ola')).toBeNull();
    expect([await rows(), await owner()]).toEqual([0, 'ola']);
    // Kari kommer tilbake før Ola har synket: Olas usendte data skal heller ikke gå tapt
    await put('deviations', { id: 'd', _dirty: 1 });
    expect(await claimDevice('kari')).toMatchObject({ changes: 1 });
  });
  it('ny bruker: usendte endringer, bilder eller utkast slettes ikke uten at det er bekreftet', async () => {
    await put('deviations', { id: 'd', _dirty: 1 });
    await put('attachments', { id: 'a', _file: 'LOCAL_PENDING' });
    await localDb().drafts.put({ id: 'avvik:r', at: '' });
    expect(await claimDevice('ola')).toEqual({ name: 'Kari Tekniker', changes: 1, uploads: 1, drafts: 1 });
    expect([await rows(), await owner()]).toEqual([1, 'kari']);
    await clearDevice('ola');
    expect([await rows(), await localDb().drafts.count(), await owner()]).toEqual([0, 0, 'ola']);
  });
  it('har brukeren alt synket på telefonen (før sjekken fantes), beholdes dataene', async () => {
    markSynced('ola'); await put('deviations', { id: 'd', _dirty: 1 });
    expect(await claimDevice('ola')).toBeNull();
    expect([await rows(), await owner()]).toEqual([1, 'ola']);
  });
  it('tømt lagring oppdages fortsatt', async () => {
    await localDb().clearAll();
    expect(await claimDevice('kari')).toBeNull();
    expect(await localDataLost('kari')).toBe(true);
  });
});
