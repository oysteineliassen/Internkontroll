import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { hasNewTicks } from '../../lib/forms';
import type { FormData } from '../../lib/types';
import { localDb, type Row } from '../localdb';
import { createDeviationFrom, createDeviationFromRow, createStandaloneDeviation, newMeasurement, saveFormData, saveMeasurement, saveResult, setCurrentUser, setUnansweredOk } from '../repo';

const put = (t: string, r: Record<string, unknown>) => localDb().t(t).put({ org_id: 'o', deleted_at: null, client_updated_at: '', _dirty: 0, _v: 0, ...r } as unknown as Row);
const insp = async () => (await localDb().t('inspections').get('k')) as unknown as { status: string; started_at: string | null; performed_by: string | null; _dirty: number };
const result = { id: 'r', org_id: 'o', inspection_id: 'k', result: 'ok' } as unknown as Parameters<typeof saveResult>[0];

describe('planlagt kontroll starter av seg selv', () => {
  beforeEach(async () => {
    setCurrentUser('me');
    await put('profiles', { id: 'me' });
    await put('inspections', { id: 'k', installation_id: 'i', status: 'planlagt', started_at: null, performed_by: null });
    await put('inspection_forms', { id: 'f', inspection_id: 'k', kind: 'table', data: { rows: [{ id: 'a', values: { nr: '1' }, status: null }] } });
  });
  it('ved svar på sjekkpunkt', async () => {
    await saveResult(result);
    expect(await insp()).toMatchObject({ status: 'utkast', performed_by: 'me', _dirty: 1 });
    expect((await insp()).started_at).toBeTruthy();
  });
  it('ved måling og avvik', async () => {
    await saveMeasurement(newMeasurement({ id: 'k', org_id: 'o' }, null));
    expect((await insp()).status).toBe('utkast');
    await put('inspections', { id: 'k', installation_id: 'i', status: 'planlagt', started_at: null, performed_by: 'x' });
    await createStandaloneDeviation('i', 'k');
    expect(await insp()).toMatchObject({ status: 'utkast', performed_by: 'x' });
  });
  it('ved kryss i vedlegg, men ikke når rader bare fylles inn', async () => {
    await saveFormData('f', { rows: [{ id: 'a', values: { nr: '2' }, status: null }, { id: 'b', values: {}, status: null }] } as FormData);
    expect((await insp()).status).toBe('planlagt');
    await saveFormData('f', { rows: [{ id: 'a', values: { nr: '2' }, status: 'ok' }] } as FormData);
    expect((await insp()).status).toBe('utkast');
  });
  it('ved avvik fra sjekkpunkt, avvik fra rad og «Alle ubesvarte OK» – alt blir lagret', async () => {
    const reset = () => put('inspections', { id: 'k', installation_id: 'i', status: 'planlagt', started_at: null, performed_by: null });
    const devs = async () => (await localDb().t('deviations').toArray()).length;
    const n = await devs();
    await createDeviationFrom({ ...result, item_text: 'Punkt' }, 'avvik');
    expect([(await insp()).status, await devs()]).toEqual(['utkast', n + 1]);
    await reset();
    await put('inspection_forms', { id: 'f', inspection_id: 'k', title: 'Liste', kind: 'table', definition: { columns: [{ key: 'nr', label: 'Nr', type: 'text' }] }, data: { rows: [{ id: 'a', values: { nr: '1' }, status: null }] } });
    await createDeviationFromRow('f', 'a');
    expect([(await insp()).status, await devs()]).toEqual(['utkast', n + 2]);
    await reset();
    expect(await setUnansweredOk(['x', 'y'].map((id) => ({ ...result, id, result: null })))).toBe(2);
    expect((await insp()).status).toBe('utkast');
  });
  it('rører ikke en fullført kontroll', async () => {
    await put('inspections', { id: 'k', installation_id: 'i', status: 'fullfort' });
    await saveResult(result);
    expect((await insp()).status).toBe('fullfort');
  });
  it('kryss: rad, detektor og sjekkliste teller – å fjerne kryss gjør ikke', () => {
    const d = (x: object) => x as FormData;
    expect(hasNewTicks(d({ rows: [{ id: 'a', tested: false }] }), d({ rows: [{ id: 'a', tested: true }] }))).toBe(true);
    expect(hasNewTicks(d({}), d({ answers: { q: { answer: 'ja', comment: '' } } }))).toBe(true);
    expect(hasNewTicks(d({ rows: [{ id: 'a', status: 'ok' }] }), d({ rows: [{ id: 'a', status: null }] }))).toBe(false);
  });
});
