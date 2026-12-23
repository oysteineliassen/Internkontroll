import type { Building, Customer, Inspection, Profile, UserAccess } from './types';

/*
 * Flytt bygg eller kontroll til en annen kunde (migrasjon 56). Selve flyttingen gjøres samlet i databasen
 * (ik_move_building / ik_move_inspection).
 */

/** Kunden slik den var da rapporten ble laget (settes på fullførte kontroller når bygget bytter kunde). */
export interface ReportCustomer {
  name: string; org_no?: string | null; invoice_address?: string | null;
  contact_name?: string | null; contact_phone?: string | null; contact_email?: string | null;
  building_contact_name?: string | null; building_contact_phone?: string | null; building_contact_email?: string | null;
}
export interface CustomerHistoryEntry { customer_id: string; name: string; to: string; by?: string | null }

/** Kunde og kontaktperson på bygget til rapporten: gamle rapporter beholder dem de ble laget for. */
export function reportParties(k: Pick<Inspection, 'report_customer'>, customer: Customer | null, building: Building) {
  const old = k.report_customer;
  const c = old ?? customer;
  return {
    customer: c && {
      name: c.name, orgNo: c.org_no ?? null, address: c.invoice_address ?? null, contactName: c.contact_name ?? null,
      contactPhone: c.contact_phone ?? null, contactEmail: c.contact_email ?? null,
    },
    contact: old
      ? { contactName: old.building_contact_name ?? null, contactPhone: old.building_contact_phone ?? null, contactEmail: old.building_contact_email ?? null }
      : { contactName: building.contact_name ?? null, contactPhone: building.contact_phone ?? null, contactEmail: building.contact_email ?? null },
  };
}

/** Forvaltere som mister eller får tilgang til bygget. Teknikere beholder tilgangen. */
export function accessChange(b: Pick<Building, 'id' | 'customer_id'>, newCustomerId: string, access: UserAccess[], profiles: Profile[]) {
  const name = (p: Profile) => p.full_name || p.email || 'Ukjent';
  const loses: string[] = [], gains: string[] = [];
  for (const p of profiles) {
    if (p.role !== 'forvalter' || !p.active || p.all_customers) continue;
    const mine = access.filter((a) => a.user_id === p.id);
    const before = mine.some((a) => a.customer_id === b.customer_id && (!a.building_id || a.building_id === b.id));
    const after = mine.some((a) => a.customer_id === newCustomerId && !a.building_id);
    if (before && !after) loses.push(name(p));
    if (!before && after) gains.push(name(p));
  }
  return { loses, gains };
}

const norm = (x: string | null | undefined) => (x ?? '').toLowerCase().replace(/[^a-z0-9æøå]/g, '');
/** Samme bygg hos den nye kunden (likt navn eller lik adresse), så det ikke blir registrert to ganger. */
export const sameBuilding = <T extends Pick<Building, 'name' | 'address'>>(b: Pick<Building, 'name' | 'address'>, list: T[]): T | undefined =>
  list.find((x) => norm(x.address) !== '' && norm(x.address) === norm(b.address) && norm(x.name) === norm(b.name))
  ?? list.find((x) => norm(x.name) === norm(b.name)) ?? list.find((x) => norm(x.address) !== '' && norm(x.address) === norm(b.address));
