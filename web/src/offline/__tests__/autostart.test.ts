import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { hasNewTicks } from '../../lib/forms';
import type { DeviationAction, FormData } from '../../lib/types';
import { previousDeviations } from '../../lib/previousDeviations';
import { localDb, type Row } from '../localdb';
import { confirmStillOpen, createDeviationFrom, createDeviationFromRow, createStandaloneDeviation, newMeasurement, saveFormData, saveMeasurement, registerAction, saveResult, setCurrentUser, setUnanswered, undoStillOpen, undoUnanswered } from '../repo';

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
    expect(await setUnanswered(['x', 'y'].map((id) => ({ ...result, id, result: null })), 'ok')).toEqual(['x', 'y']);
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

describe('sett ubesvarte samlet', () => {
  it('endrer bare ubesvarte, og angre rører ikke punkter som er endret etterpå', async () => {
    setCurrentUser('me');
    const row = (id: string, r: string | null) => ({ ...result, id, result: r }) as typeof result;
    const all = [row('a', null), row('b', null), row('c', 'avvik')];
    for (const r of all) await put('inspection_results', r as unknown as Record<string, unknown>);
    const res = async () => Promise.all(['a', 'b', 'c'].map(async (id) => ((await localDb().t('inspection_results').get(id)) as unknown as { result: string | null }).result));
    const ids = await setUnanswered(all, 'ia');
    expect(await res()).toEqual(['ia', 'ia', 'avvik']);
    await saveResult(row('b', 'ok'));
    await undoUnanswered(ids, 'ia');
    expect(await res()).toEqual([null, 'ok', 'avvik']);
  });
});

describe('avvik fra før', () => {
  const dev = async () => (await localDb().t('deviations').get('gd')) as unknown as Parameters<typeof confirmStillOpen>[0];
  const insp = async () => (await localDb().t('inspections').get('k')) as unknown as Parameters<typeof confirmStillOpen>[1];
  const list = async () => previousDeviations(await insp(), [await dev()], (await localDb().t('deviation_actions').where('deviation_id').equals('gd').toArray()) as unknown as DeviationAction[]);
  it('fortsatt åpent, angre, utbedret og tilbake igjen – og planlagt kontroll starter', async () => {
    setCurrentUser('me');
    await put('inspections', { id: 'k', installation_id: 'i', status: 'planlagt', started_at: null, performed_by: null, planned_year: 2026, planned_month: 11, number: 7 });
    await put('deviations', { id: 'gd', installation_id: 'i', inspection_id: 'gammel', kind: 'avvik', severity: 2, status: 'apen', closed_at: null, created_at: '2025-01-01T08:00:00Z' });
    expect((await list())[0].answer).toBeNull();
    await confirmStillOpen(await dev(), await insp());
    expect((await insp()).status).toBe('utkast');
    expect((await list())[0].answer).toBe('apen');
    await undoStillOpen((await list())[0].actionId!);
    expect((await list())[0].answer).toBeNull();
    await registerAction(await dev(), 'Byttet', 'utbedret', [], 'k');
    expect((await list())[0].answer).toBe('utbedret');
    await confirmStillOpen(await dev(), await insp());
    expect((await list())[0].answer).toBe('apen');
    expect(await dev()).toMatchObject({ status: 'apen', closed_at: null });
  });
});
