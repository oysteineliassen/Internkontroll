/**
 * Leietakere (migrasjon 44). Felles for nettsiden og appen.
 *  - Avviket peker på leietaker-oppføringen (id), så navnet hentes alltid derfra.
 *  - «Ny leietaker i samme lokale» flytter det gamle navnet til previous_names med dato.
 *    «Feil i navnet» retter bare navnet.
 *  - Avvik: tenant_id = leietaker, common_area = fellesareal, ingen av dem = ikke angitt.
 */
import type { Deviation, Tenant, TenantPrevName } from './types';

export const COMMON = '__felles';
export const NEW_TENANT = '__ny';
export const COMMON_LABEL = 'Fellesareal';

type TenantLike = Pick<Tenant, 'id' | 'name' | 'previous_names'> & Partial<Pick<Tenant, 'area' | 'active' | 'sort_order' | 'deleted_at' | 'building_id'>>;

export const prevNames = (t: Pick<Tenant, 'previous_names'>): TenantPrevName[] =>
  (Array.isArray(t.previous_names) ? t.previous_names : []).filter((p) => p && p.name && p.until)
    .slice().sort((a, z) => a.until.localeCompare(z.until));

/** Navnet leietakeren hadde på et tidspunkt (for avvik registrert før et navnebytte). */
export function nameAt(t: TenantLike, when: string | null | undefined): string {
  if (!when) return t.name;
  for (const p of prevNames(t)) if (when < p.until) return p.name;
  return t.name;
}

/** Endring for nytt navn. kind «ny» = ny leietaker i samme lokale (lagres i historikken), «feil» = skrivefeil. */
export function renamePatch(t: TenantLike, name: string, kind: 'ny' | 'feil', by?: string | null, now = new Date().toISOString()) {
  const clean = name.trim();
  if (kind === 'feil' || !clean || clean === t.name) return { name: clean || t.name };
  return { name: clean, previous_names: [...prevNames(t), { name: t.name, until: now, ...(by ? { by } : {}) }] };
}

/** Aktive leietakere på bygget, sortert (inaktive tas med hvis de er valgt fra før). */
export function tenantsFor<T extends TenantLike>(all: T[] | undefined, buildingId: string | null | undefined, keepId?: string | null): T[] {
  return (all ?? []).filter((t) => !t.deleted_at && t.building_id === buildingId && (t.active !== false || t.id === keepId))
    .sort((a, z) => (a.sort_order ?? 0) - (z.sort_order ?? 0) || a.name.localeCompare(z.name, 'nb'));
}

/** Verdien i leietakervalget for et avvik: tenant id, COMMON eller null (ikke angitt). */
export const tenantValue = (d: Pick<Deviation, 'tenant_id' | 'common_area'>): string | null =>
  d.tenant_id ?? (d.common_area ? COMMON : null);

/** Felt å lagre på avviket for en verdi fra leietakervalget. */
export function tenantFields(value: string | null): { tenant_id: string | null; common_area: boolean } {
  if (value === COMMON) return { tenant_id: null, common_area: true };
  if (!value || value === NEW_TENANT) return { tenant_id: null, common_area: false };
  return { tenant_id: value, common_area: false };
}

export function tenantOptions(list: TenantLike[], withNew = true) {
  return [
    { value: COMMON, label: COMMON_LABEL },
    ...list.map((t) => ({ value: t.id, label: t.area ? `${t.name} (${t.area})` : t.name })),
    ...(withNew ? [{ value: NEW_TENANT, label: '+ Ny leietaker' }] : []),
  ];
}

/** Tekst for avviket: «Ny AS · registrert hos Gammel AS», «Fellesareal» eller null. */
export function deviationTenantText(d: Pick<Deviation, 'tenant_id' | 'common_area' | 'created_at'>, all: TenantLike[] | undefined): string | null {
  if (d.common_area) return COMMON_LABEL;
  if (!d.tenant_id) return null;
  const t = (all ?? []).find((x) => x.id === d.tenant_id);
  if (!t) return 'Leietaker';
  const then = nameAt(t, d.created_at);
  return then !== t.name ? `${t.name} · registrert hos ${then}` : t.name;
}

/** Avvik for en leietakerrapport: leietakerens avvik, eventuelt også fellesareal. */
export function tenantDeviations<D extends Pick<Deviation, 'tenant_id' | 'common_area'>>(list: D[], tenantId: string, withCommon: boolean): D[] {
  return list.filter((d) => d.tenant_id === tenantId || (withCommon && d.common_area));
}
