import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { diffFields, editableFields, resolveConflict } from '../../offline/conflicts';
import { localDb } from '../../offline/localdb';

describe('konflikter', () => {
  it('viser bare felt som er ulike, ikke serverfelt', () => {
    const f = diffFields(
      { id: 'd1', title: 'Detektor skadet', comment: 'Byttet', due_date: '2026-12-01', updated_at: 'a', client_updated_at: 'x', _dirty: 1 },
      { id: 'd1', title: 'Detektor skadet', comment: 'Bestilt ny', due_date: '2026-12-15', updated_at: 'b', client_updated_at: 'y' },
    );
    expect(f.map((x) => [x.key, x.label, x.text])).toEqual([['comment', 'Kommentar', true], ['due_date', 'Frist', false]]);
  });

  it('låste avvik: bare status kan velges fra appen', () => {
    expect(editableFields('deviations', { updated_at: '2026-01-01' })).toEqual(new Set(['status']));
    expect(editableFields('deviations', { updated_at: null })).toBeNull();
  });

  it('lagrer valget med lagret versjon som grunnlag og sender bare når noe er valgt fra «min»', async () => {
    const db = localDb();
    await db.t('inspection_results').put({ id: 'r1', comment: 'Lokalt', result: 'ok', updated_at: '2026-01-01T00:00:00Z', _dirty: 1, _v: 2 });
    const stored = { id: 'r1', comment: 'Fra kontoret', result: 'avvik', updated_at: '2026-02-01T00:00:00Z' };
    const item = { table: 'inspection_results', rowId: 'r1', mine: { id: 'r1', comment: 'Lokalt', result: 'ok' }, stored, fields: [] };
    // Begge tekstene + kontorets svar
    expect(await resolveConflict(item, { comment: 'Fra kontoret\nLokalt', result: 'avvik' })).toBe(true);
    let row = await db.t('inspection_results').get('r1');
    expect([row?.comment, row?.result, row?.updated_at, row?._dirty]).toEqual(['Fra kontoret\nLokalt', 'avvik', '2026-02-01T00:00:00Z', 1]);
    // Alt fra lagret versjon → ikke lenger en lokal endring
    expect(await resolveConflict(item, { comment: 'Fra kontoret', result: 'avvik' })).toBe(false);
    row = await db.t('inspection_results').get('r1');
    expect([row?.comment, row?._dirty]).toEqual(['Fra kontoret', 0]);
  });
});
