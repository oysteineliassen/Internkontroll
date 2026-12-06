/*
 * Oppslag mot åpne offentlige registre (ingen nøkkel, kalles direkte fra nettleseren):
 *  - Enhetsregisteret (Brønnøysund): firmanavn/org.nr → navn, org.nr og adresse
 *  - Kartverkets adresse-API (Geonorge): adresse → gateadresse, postnr, poststed, gnr/bnr
 */

export interface CompanyHit { orgNo: string; name: string; address: string; postalCode: string; city: string; form: string | null; website?: string | null }
export interface AddressHit { address: string; postalCode: string; city: string; municipality: string; gnrBnr: string | null; lat?: number | null; lng?: number | null }

/** «OSLO» → «Oslo», «MO I RANA» → «Mo i Rana». */
export function titleCase(s: string): string {
  const small = new Set(['i', 'på', 'og', 'ved', 'under', 'over']);
  return s.toLowerCase().split(/(\s+|-)/).map((w, i) => (i > 0 && small.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1))).join('');
}

const FORMS = new Set(['AS', 'ASA', 'BRL', 'SA', 'ANS', 'DA', 'IKS', 'KF', 'NUF', 'ENK', 'SE', 'BA', 'HF', 'II']);
/** «STORGATA BORETTSLAG» → «Storgata Borettslag», «AVITELL AS» → «Avitell AS». */
export function companyName(s: string): string {
  return s.split(/(\s+)/).map((w) => (FORMS.has(w.toUpperCase()) ? w.toUpperCase() : /^\s+$/.test(w) ? w : titleCase(w))).join('');
}

type BrregAddress = { adresse?: string[]; postnummer?: string; poststed?: string } | undefined;
type BrregEnhet = { organisasjonsnummer: string; navn: string; forretningsadresse?: BrregAddress; postadresse?: BrregAddress; organisasjonsform?: { kode?: string }; hjemmeside?: string };

export function mapCompany(e: BrregEnhet): CompanyHit {
  const a = e.postadresse?.adresse?.length ? e.postadresse : e.forretningsadresse;
  return {
    orgNo: e.organisasjonsnummer, name: companyName(e.navn), address: (a?.adresse ?? []).filter(Boolean).join(', '),
    postalCode: a?.postnummer ?? '', city: a?.poststed ? titleCase(a.poststed) : '', form: e.organisasjonsform?.kode ?? null,
    website: e.hjemmeside ? e.hjemmeside.trim() : null,
  };
}

/** Søk i Enhetsregisteret på navn, eller slå opp org.nr (9 siffer, mellomrom tillatt). */
export async function searchCompanies(q: string, signal?: AbortSignal): Promise<CompanyHit[]> {
  const t = q.trim();
  const digits = t.replace(/\s/g, '');
  if (/^\d{9}$/.test(digits)) {
    const r = await fetch(`https://data.brreg.no/enhetsregisteret/api/enheter/${digits}`, { signal });
    return r.ok ? [mapCompany(await r.json())] : [];
  }
  if (t.length < 3) return [];
  const r = await fetch(`https://data.brreg.no/enhetsregisteret/api/enheter?navn=${encodeURIComponent(t)}&size=8`, { signal });
  if (!r.ok) return [];
  const j = await r.json();
  return ((j?._embedded?.enheter ?? []) as BrregEnhet[]).map(mapCompany);
}

type GeoAdresse = { representasjonspunkt?: { lat?: number; lon?: number }; adressetekst?: string; postnummer?: string; poststed?: string; kommunenavn?: string; gardsnummer?: number; bruksnummer?: number };

export function mapAddress(a: GeoAdresse): AddressHit {
  return {
    address: a.adressetekst ?? '', postalCode: a.postnummer ?? '', city: a.poststed ? titleCase(a.poststed) : '',
    municipality: a.kommunenavn ? titleCase(a.kommunenavn) : '',
    gnrBnr: a.gardsnummer != null && a.bruksnummer != null ? `${a.gardsnummer}/${a.bruksnummer}` : null,
    lat: a.representasjonspunkt?.lat ?? null, lng: a.representasjonspunkt?.lon ?? null,
  };
}

/** Adressesøk i Kartverkets register (søker mens man skriver, tåler skrivefeil). */
export async function searchAddresses(q: string, signal?: AbortSignal): Promise<AddressHit[]> {
  const t = q.trim();
  if (t.length < 3) return [];
  const r = await fetch(`https://ws.geonorge.no/adresser/v1/sok?sok=${encodeURIComponent(t)}&fuzzy=true&treffPerSide=8&asciiKompatibel=true`, { signal });
  if (!r.ok) return [];
  const j = await r.json();
  return ((j?.adresser ?? []) as GeoAdresse[]).map(mapAddress).filter((a) => a.address);
}

/** Koordinater for en adresse (Kartverket). Brukes for bygg som mangler koordinater. */
export async function geocode(address: string, postalCode?: string | null, city?: string | null): Promise<{ lat: number; lng: number } | null> {
  const q = [address, postalCode, city].filter(Boolean).join(' ');
  if (q.trim().length < 3) return null;
  const r = await fetch(`https://ws.geonorge.no/adresser/v1/sok?sok=${encodeURIComponent(q)}&fuzzy=true&treffPerSide=1&asciiKompatibel=true`);
  if (!r.ok) return null;
  const p = (await r.json())?.adresser?.[0]?.representasjonspunkt;
  return p?.lat != null && p?.lon != null ? { lat: p.lat, lng: p.lon } : null;
}

/** Feltene som fylles ut når man velger et treff. */
export const companyPatch = (c: CompanyHit) => ({
  name: c.name, org_no: c.orgNo, ...(c.website ? { website: c.website } : {}),
  invoice_address: [c.address, [c.postalCode, c.city].filter(Boolean).join(' ')].filter(Boolean).join('\n') || null,
});
export const addressPatch = (a: AddressHit, current: Record<string, unknown>) => ({
  address: a.address, postal_code: a.postalCode, city: a.city, lat: a.lat ?? null, lng: a.lng ?? null,
  ...(a.gnrBnr ? { gnr_bnr: a.gnrBnr } : {}),
  // Bygget får adressen som navn hvis navnet ikke er fylt ut
  ...(!String(current.name ?? '').trim() ? { name: a.address } : {}),
});
