import { describe, expect, it } from 'vitest';
import { accessChange, reportParties, sameBuilding } from '../moveCustomer';
import type { Building, Customer, Profile, UserAccess } from '../types';

const b = { id: 'b', customer_id: 'g', name: 'Blokk A', address: 'Storgata 1', contact_name: 'Ny kontakt' } as unknown as Building;
const cust = { name: 'Ny', org_no: '2' } as unknown as Customer;

describe('flytt til annen kunde', () => {
  it('gamle rapporter beholder kunde og kontakt, nye får den nye', () => {
    const old = reportParties({ report_customer: { name: 'Gammel', org_no: '1', building_contact_name: 'Kari' } }, cust, b);
    expect([old.customer?.name, old.customer?.orgNo, old.contact.contactName]).toEqual(['Gammel', '1', 'Kari']);
    const now = reportParties({ report_customer: null }, cust, b);
    expect([now.customer?.name, now.contact.contactName]).toEqual(['Ny', 'Ny kontakt']);
    // Kontakten på bygget var tom før byttet: ikke vis den nye
    expect(reportParties({ report_customer: { name: 'Gammel' } }, cust, b).contact.contactName).toBeNull();
  });
  it('hvem mister og får tilgang', () => {
    const p = (id: string, role = 'forvalter') => ({ id, full_name: id, role, active: true, all_customers: false }) as unknown as Profile;
    const a = (user_id: string, customer_id: string, building_id: string | null = null) => ({ user_id, customer_id, building_id }) as unknown as UserAccess;
    const r = accessChange(b, 'n', [a('Ola', 'g'), a('Per', 'g', 'annet'), a('Kari', 'n'), a('Begge', 'g'), a('Begge', 'n'), a('Tek', 'g')], [p('Ola'), p('Per'), p('Kari'), p('Begge'), p('Tek', 'tekniker')]);
    expect(r).toEqual({ loses: ['Ola'], gains: ['Kari'] });
  });
  it('finner samme bygg på navn eller adresse', () => {
    const l = [{ id: 1, name: 'Annet', address: 'Storgata 1' }, { id: 2, name: 'blokk a', address: null }];
    expect(sameBuilding(b, l)?.id).toBe(2);
    expect(sameBuilding(b, l.slice(0, 1))?.id).toBe(1);
    expect(sameBuilding({ name: 'X', address: null }, l)).toBeUndefined();
  });
});
