import { describe, expect, it } from 'vitest';
import { COMMON, deviationTenantText, nameAt, renamePatch, tenantDeviations, tenantFields, tenantValue, tenantsFor } from '../tenants';
import { tenantView } from '../report/load';
import type { ReportData } from '../report/types';

const t = { id: 't1', building_id: 'b1', name: 'Ny AS', active: true, sort_order: 0, deleted_at: null,
  previous_names: [{ name: 'Eldst AS', until: '2025-01-01T00:00:00Z' }, { name: 'Gammel AS', until: '2026-06-01T00:00:00Z' }] };

describe('leietakere', () => {
  it('navn på et tidspunkt og «registrert hos»', () => {
    expect(nameAt(t, '2024-05-01')).toBe('Eldst AS');
    expect(nameAt(t, '2026-03-01')).toBe('Gammel AS');
    expect(nameAt(t, '2026-07-01')).toBe('Ny AS');
    expect(deviationTenantText({ tenant_id: 't1', common_area: false, created_at: '2026-03-01' }, [t])).toBe('Ny AS · registrert hos Gammel AS');
    expect(deviationTenantText({ tenant_id: 't1', common_area: false, created_at: '2026-08-01' }, [t])).toBe('Ny AS');
    expect(deviationTenantText({ tenant_id: null, common_area: true, created_at: null }, [t])).toBe('Fellesareal');
    expect(deviationTenantText({ tenant_id: null, common_area: false, created_at: null }, [t])).toBeNull();
  });
  it('nytt navn: ny leietaker lagres i historikken, skrivefeil ikke', () => {
    const p = renamePatch(t, 'Nyest AS', 'ny', 'u1', '2027-01-01T00:00:00Z');
    expect(p.name).toBe('Nyest AS');
    expect(p.previous_names?.at(-1)).toEqual({ name: 'Ny AS', until: '2027-01-01T00:00:00Z', by: 'u1' });
    expect(renamePatch(t, 'Ny  AS', 'feil')).toEqual({ name: 'Ny  AS' });
  });
  it('valg og felt på avviket', () => {
    expect(tenantFields(COMMON)).toEqual({ tenant_id: null, common_area: true });
    expect(tenantFields(null)).toEqual({ tenant_id: null, common_area: false });
    expect(tenantFields('t1')).toEqual({ tenant_id: 't1', common_area: false });
    expect(tenantValue({ tenant_id: null, common_area: true })).toBe(COMMON);
    expect(tenantsFor([t, { ...t, id: 't2', active: false }], 'b1').map((x) => x.id)).toEqual(['t1']);
    expect(tenantsFor([t, { ...t, id: 't2', active: false }], 'b1', 't2').map((x) => x.id)).toEqual(['t1', 't2']);
    const devs = [{ tenant_id: 't1', common_area: false }, { tenant_id: null, common_area: true }, { tenant_id: 't9', common_area: false }];
    expect(tenantDeviations(devs, 't1', false)).toHaveLength(1);
    expect(tenantDeviations(devs, 't1', true)).toHaveLength(2);
  });
  it('rapport for leietaker: bare leietakerens avvik, resten etter valg', () => {
    const dev = (id: string, tenant_id: string | null, common = false, number = 1) => ({ id, tenant_id, common_area: common, number, tenantText: 'X' });
    const data = {
      deviations: [dev('a', 't1', false, 1), dev('b', null, true, 2), dev('c', 't2', false, 3)],
      previousOpen: [dev('d', 't2')], recentlyClosed: [], results: [{ id: 'r', deviationNumbers: [1, 3] }], measurements: [{}],
      carryover: { total: 1 }, forms: [{}], documents: [{}],
    } as unknown as ReportData;
    const v = tenantView(data, { tenant: { id: 't1', name: 'Ny AS', area: null }, withCommon: false, withChecklist: false, withForms: false });
    expect(v.deviations.map((x) => x.id)).toEqual(['a']);
    expect(v.deviations[0].tenantText).toBeNull();
    expect(v.previousOpen).toHaveLength(0);
    expect(v.results).toHaveLength(0);
    expect(v.forms).toHaveLength(0);
    expect(v.tenant?.name).toBe('Ny AS');
    const all = tenantView(data, { tenant: { id: 't1', name: 'Ny AS', area: null }, withCommon: true, withChecklist: true, withForms: true });
    expect(all.deviations.map((x) => x.id)).toEqual(['a', 'b']);
    expect(all.results[0].deviationNumbers).toEqual([1]);
    expect(all.forms).toHaveLength(1);
  });
});
