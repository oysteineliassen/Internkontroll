import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildDownloadFilter } from '../downloads';
import { type AttachmentRow, LocalDb } from '../localdb';
import { SyncEngine, type RemoteFiles, type RemoteSource } from '../engine';

const ME = 'me';
let db: LocalDb;
let n = 0;
const a = (id: string, o: Record<string, unknown>): AttachmentRow => ({ id, storage_path: `p/${id}.jpg`, mime_type: 'image/jpeg', _file: 'REMOTE_ONLY', _dirty: 0, ...o });

beforeEach(async () => {
  db = new LocalDb(`dl-${n++}`);
  await db.t('installations').bulkPut([{ id: 'i1', building_id: 'b1' }, { id: 'i2', building_id: 'b2' }, { id: 'i3', building_id: 'b3' }]);
  await db.t('inspections').bulkPut([
    { id: 'k-mine', installation_id: 'i1', performed_by: ME, status: 'utkast' },
    { id: 'k-ansvar', installation_id: 'i1', responsible_id: ME, status: 'planlagt' },
    { id: 'k-andre', installation_id: 'i3', performed_by: 'x', status: 'utkast' },
    { id: 'k-gammel', installation_id: 'i1', performed_by: ME, status: 'fullfort', completed_at: '2020-01-01T00:00:00Z' },
  ]);
  await db.t('inspection_results').bulkPut([
    { id: 'r-mine', inspection_id: 'k-mine' }, { id: 'r-ansvar', inspection_id: 'k-ansvar' }, { id: 'r-andre', inspection_id: 'k-andre' }, { id: 'r-gammel', inspection_id: 'k-gammel' },
  ]);
  await db.t('work_orders').bulkPut([{ id: 'o1', assignee_id: ME, status: 'apen', building_id: 'b2' }, { id: 'o2', assignee_id: 'x', status: 'apen' }]);
  await db.t('deviations').bulkPut([
    { id: 'd-ordre', installation_id: 'i2', work_order_id: 'o1', status: 'apen' },
    { id: 'd-annen-ordre', installation_id: 'i3', work_order_id: 'o2', status: 'apen' },
    { id: 'd-min', installation_id: 'i3', created_by: ME, status: 'apen' },
    { id: 'd-andre', installation_id: 'i3', created_by: 'x', status: 'apen' },
    { id: 'd-fjor', installation_id: 'i1', created_by: 'x', status: 'apen' },
    { id: 'd-fjor-lukket', installation_id: 'i1', created_by: 'x', status: 'lukket' },
  ]);
  await db.t('deviation_actions').bulkPut([{ id: 'act1', deviation_id: 'd-ordre' }]);
});
afterEach(async () => { await db.delete(); });

describe('nedlasting av bilder: bare egne', () => {
  it('velger bilder fra egne kontroller, egne avvik og ordre tildelt meg', async () => {
    const want = await buildDownloadFilter(db, ME, Date.parse('2026-11-30T00:00:00Z'));
    expect(want(a('1', { inspection_result_id: 'r-mine' }))).toBe(true);
    expect(want(a('2', { inspection_result_id: 'r-ansvar' }))).toBe(true);
    expect(want(a('3', { inspection_result_id: 'r-andre' }))).toBe(false);
    expect(want(a('4', { inspection_result_id: 'r-gammel' }))).toBe(false);
    expect(want(a('5', { deviation_id: 'd-ordre' }))).toBe(true);
    expect(want(a('6', { deviation_action_id: 'act1' }))).toBe(true);
    expect(want(a('7', { deviation_id: 'd-annen-ordre' }))).toBe(false);
    expect(want(a('8', { deviation_id: 'd-min' }))).toBe(true);
    expect(want(a('9', { deviation_id: 'd-andre' }))).toBe(false);
    expect(want(a('10', { building_id: 'b1', kind: 'forside' }))).toBe(true);
    expect(want(a('11', { building_id: 'b2', kind: 'forside' }))).toBe(true);
    expect(want(a('12', { building_id: 'b3', kind: 'forside' }))).toBe(true); // bygget til mitt eget avvik
    expect(want(a('13', { deviation_id: 'd-fjor' }))).toBe(true); // åpent avvik på anlegg jeg skal kontrollere
    expect(want(a('14', { deviation_id: 'd-fjor-lukket' }))).toBe(false);
  });

  it('synk laster bare ned de valgte bildene; resten blir liggende på serveren', async () => {
    await db.t('attachments').bulkPut([a('ja', { inspection_result_id: 'r-mine' }), a('nei', { inspection_result_id: 'r-andre' })]);
    const files: RemoteFiles = { upload: async () => {}, download: async () => new Blob(['x']) };
    const remote: RemoteSource = { upsert: async () => [], fetchByIds: async () => [], pullPage: async () => [] };
    const engine = new SyncEngine(db, remote, files, [], Date.now, { downloadFilter: () => buildDownloadFilter(db, ME) });
    const r = await engine.sync();
    expect(r.downloads).toBe(1);
    expect((await db.t('attachments').get('ja'))?._file).toBe('DOWNLOADED');
    expect((await db.t('attachments').get('nei'))?._file).toBe('REMOTE_ONLY');
  });
});
