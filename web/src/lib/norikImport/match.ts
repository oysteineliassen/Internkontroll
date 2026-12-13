/** Forslag til plassering (kunde › bygg › anlegg) for en importert rapport. Brukeren bekrefter alltid. */

export interface Ref { id: string; name: string }
export interface BuildingRef extends Ref { customer_id: string; address?: string | null }
export interface InstallationRef extends Ref { building_id: string; discipline: string }

/** Placement: id = eksisterende, null = opprettes med navnet i newName. */
export interface Placement {
  customerId: string | null; customerName: string;
  buildingId: string | null; buildingName: string;
  installationId: string | null; installationName: string; discipline: string;
  confirmed: boolean;
}

export const normName = (s: string | null | undefined) =>
  (s ?? '').toLowerCase().replace(/\b(as|asa|ans|da|sa|ba|brl)\b/g, '').replace(/[^a-z0-9æøå]+/g, '');

function best<T extends Ref>(name: string | null, list: T[], alt?: (x: T) => string | null | undefined): T | null {
  const n = normName(name);
  if (!n) return null;
  const exact = list.filter((x) => normName(x.name) === n || (alt && normName(alt(x)) === n));
  if (exact.length) return exact[0];
  // Ett entydig treff der det ene navnet inneholder det andre (minst 5 tegn)
  const part = list.filter((x) => { const m = normName(x.name); return m.length >= 5 && n.length >= 5 && (m.includes(n) || n.includes(m)); });
  return part.length === 1 ? part[0] : null;
}

export function suggestPlacement(rep: { customerName: string | null; buildingName: string | null; discipline: string | null },
  customers: Ref[], buildings: BuildingRef[], installations: InstallationRef[], fallbackDiscipline = 'brannalarm'): Placement {
  const discipline = rep.discipline ?? fallbackDiscipline;
  const c = best(rep.customerName, customers);
  const b = c ? best(rep.buildingName, buildings.filter((x) => x.customer_id === c.id), (x) => x.address) : null;
  const inst = b ? installations.filter((i) => i.building_id === b.id && i.discipline === discipline) : [];
  return {
    customerId: c?.id ?? null, customerName: c?.name ?? rep.customerName ?? '',
    buildingId: b?.id ?? null, buildingName: b?.name ?? rep.buildingName ?? '',
    installationId: inst[0]?.id ?? null, installationName: inst[0]?.name ?? '', discipline,
    confirmed: false,
  };
}

/** Ser bygget ut som en adresse (gate + nummer)? Da brukes det også som adresse på et nytt bygg. */
export const looksLikeAddress = (s: string) => /^[^\d,]{3,}\s\d+[a-zA-Z]?\b/.test(s.trim());
