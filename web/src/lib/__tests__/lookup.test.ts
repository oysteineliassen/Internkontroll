import { afterEach, describe, expect, it, vi } from 'vitest';
import { addressPatch, companyName, companyPatch, mapAddress, mapCompany, searchCompanies, titleCase } from '../lookup';

describe('oppslag (Brønnøysund og Kartverket)', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('poststed i vanlig skrift', () => {
    expect(titleCase('OSLO')).toBe('Oslo');
    expect(titleCase('MO I RANA')).toBe('Mo i Rana');
    expect(titleCase('KRISTIANSAND S')).toBe('Kristiansand S');
  });

  it('firma: postadresse foretrekkes, fakturaadresse fylles ut', () => {
    const c = mapCompany({
      organisasjonsnummer: '912345678', navn: 'TESTFIRMA AS', organisasjonsform: { kode: 'AS' },
      forretningsadresse: { adresse: ['Storgata 1'], postnummer: '0155', poststed: 'OSLO' },
      postadresse: { adresse: ['Postboks 12'], postnummer: '0101', poststed: 'OSLO' },
    });
    expect(c).toMatchObject({ orgNo: '912345678', name: 'Testfirma AS', address: 'Postboks 12', postalCode: '0101', city: 'Oslo' });
    expect(companyPatch(c)).toEqual({ name: 'Testfirma AS', org_no: '912345678', invoice_address: 'Postboks 12\n0101 Oslo' });
  });

  it('adresse: gnr/bnr og navn på bygg når det mangler', () => {
    const a = mapAddress({ adressetekst: 'Vardevegen Syd 9', postnummer: '4700', poststed: 'VENNESLA', kommunenavn: 'VENNESLA', gardsnummer: 6, bruksnummer: 745 });
    expect(a).toEqual({ address: 'Vardevegen Syd 9', postalCode: '4700', city: 'Vennesla', municipality: 'Vennesla', gnrBnr: '6/745', lat: null, lng: null });
    expect(addressPatch(a, { name: '' })).toEqual({ address: 'Vardevegen Syd 9', postal_code: '4700', city: 'Vennesla', gnr_bnr: '6/745', name: 'Vardevegen Syd 9', lat: null, lng: null });
    expect(addressPatch(a, { name: 'Blokk A' })).not.toHaveProperty('name');
  });

  it('org.nr slås opp direkte, navn søkes', async () => {
    const fetchMock = vi.fn(async (url: string) => ({
      ok: true,
      json: async () => (url.includes('/enheter/') ? { organisasjonsnummer: '912345678', navn: 'A AS' } : { _embedded: { enheter: [{ organisasjonsnummer: '1', navn: 'B AS' }] } }),
    }));
    vi.stubGlobal('fetch', fetchMock);
    expect((await searchCompanies('912 345 678'))[0].name).toBe('A AS');
    expect(companyName('STORGATA BORETTSLAG')).toBe('Storgata Borettslag');
    expect(fetchMock.mock.calls[0][0]).toContain('/enheter/912345678');
    expect((await searchCompanies('avit'))[0].name).toBe('B AS');
    expect(fetchMock.mock.calls[1][0]).toContain('navn=avit');
    expect(await searchCompanies('ab')).toEqual([]);
  });
});
