import { describe, expect, it } from 'vitest';
import { moveBlocked, type MoveSource, type MoveTarget, planMove } from '../moveDeviation';
import type { Attachment, Deviation, Inspection, InspectionResult, Installation } from '../types';

const inst = (id: string, building_id: string, discipline: string) => ({ id, building_id, discipline }) as unknown as Installation;
const insp = (id: string, installation_id: string, status = 'utkast') => ({ id, installation_id, status }) as unknown as Inspection;
const res = (id: string, result: string | null) => ({ id, result }) as unknown as InspectionResult;
const photo = (id: string, caption: string | null = null) => ({ id, caption }) as unknown as Attachment;
const dev = (o: Partial<Deviation> = {}) => ({
  id: 'd', installation_id: 'i1', inspection_id: 'k1', inspection_result_id: 'r1', kind: 'avvik', severity: 2, grade_code: 'AG2', tenant_id: 't', work_order_id: 'o',
  plan_marker: { attachment_id: 'p', x: 0, y: 0, size: 1 }, form_id: null, ...o }) as unknown as Deviation;
const src = (o: Partial<MoveSource> = {}): MoveSource => ({
  installation: inst('i1', 'b1', 'brannalarm'), inspection: insp('k1', 'i1'), result: res('r1', 'avvik'), siblings: [{ id: 'd', kind: 'avvik' }],
  resultPhotos: [photo('rp')], devPhotos: [photo('a', 'Skap'), photo('b', 'Plantegning: 1. etg (utsnitt)')], ...o });
const to = (i: Installation, k: Inspection | null, r: InspectionResult | null): MoveTarget => ({ installation: i, inspection: k, result: r });

describe('flytt avvik', () => {
  it('til annet sjekkpunkt i samme kontroll: alt annet beholdes', () => {
    const p = planMove(dev(), src(), to(inst('i1', 'b1', 'brannalarm'), insp('k1', 'i1'), res('r2', 'ok')), true);
    expect(p.patch).toEqual({ installation_id: 'i1', inspection_id: 'k1', inspection_result_id: 'r2' });
    expect([p.resetOld, p.setNew, p.movePhotos.length, p.dropPhotos.length]).toEqual([true, true, 1, 0]);
  });
  it('det gamle punktet beholder «Avvik» når det har flere avvik', () => {
    const s = src({ siblings: [{ id: 'd', kind: 'avvik' }, { id: 'd2', kind: 'avvik' }] });
    expect(planMove(dev(), s, to(inst('i1', 'b1', 'brannalarm'), insp('k1', 'i1'), null), false)).toMatchObject({ resetOld: false, setNew: false, movePhotos: [] });
    // En observasjon er ikke et avvik: punktet blir ubesvart
    const o = src({ siblings: [{ id: 'd', kind: 'avvik' }, { id: 'd2', kind: 'observasjon' }] });
    expect(planMove(dev(), o, to(inst('i1', 'b1', 'brannalarm'), insp('k1', 'i1'), null), false).resetOld).toBe(true);
  });
  it('annet bygg og fag: leietaker, ordre og tegning fjernes, graden følger faget', () => {
    const p = planMove(dev(), src(), to(inst('i9', 'b9', 'nodlys'), null, null), true);
    expect(p.patch).toEqual({ installation_id: 'i9', inspection_id: null, inspection_result_id: null, tenant_id: null, work_order_id: null, plan_marker: null, grade_code: null });
    expect(p.dropPhotos.map((a) => a.id)).toEqual(['b']);
    const back = planMove(dev({ grade_code: null }), src({ installation: inst('i9', 'b9', 'nodlys') }), to(inst('i1', 'b1', 'brannalarm'), null, null), true);
    expect(back.patch.grade_code).toBe('AG2');
  });
  it('annet anlegg på samme bygg: leietaker og ordre beholdes', () => {
    const p = planMove(dev({ grade_code: 'TG2' }), src(), to(inst('i2', 'b1', 'nodlys'), insp('k2', 'i2'), null), true);
    expect(p.patch).toEqual({ installation_id: 'i2', inspection_id: 'k2', inspection_result_id: null });
  });
  it('observasjon endrer ikke svarene på sjekkpunktene', () => {
    expect(planMove(dev({ kind: 'observasjon' }), src(), to(inst('i1', 'b1', 'brannalarm'), insp('k1', 'i1'), res('r2', 'ok')), true)).toMatchObject({ resetOld: false, setNew: false });
  });
  it('sperret fra fullført kontroll og fra liste', () => {
    expect(moveBlocked(dev(), { inspection: insp('k1', 'i1', 'fullfort') })).toMatch(/fullført/);
    expect(moveBlocked(dev({ form_id: 'f' }), { inspection: insp('k1', 'i1') })).toMatch(/liste/);
    expect(moveBlocked(dev(), { inspection: insp('k1', 'i1') })).toBeNull();
  });
});
