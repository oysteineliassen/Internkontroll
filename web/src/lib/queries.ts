import { useQuery } from '@tanstack/react-query';
import { supabase } from './supabase';
import type {
  ChecklistTemplate, Customer, InstallationWithPlace, Profile,
} from './types';

export const PLACE_SELECT = '*, buildings(id, name, customer_id, customers(id, name))';

export async function q<T>(p: PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T> {
  const { data, error } = await p;
  if (error) throw new Error(error.message);
  // Serveren kutter lister på 1000 rader uten å si fra. Full side → hent hele listen side for side.
  if (Array.isArray(data) && data.length >= MAX_ROWS && isWholeList(p)) return await fetchAll(p) as T;
  return data as T;
}

/** Høyeste antall rader Supabase gir per spørring («Max rows»). */
export const MAX_ROWS = 1000;

interface ListQuery extends PromiseLike<{ data: unknown; error: { message: string } | null }> {
  method: string; url: URL;
  order(column: string): ListQuery;
  range(from: number, to: number): ListQuery;
}

/** Listespørring uten egen grense (.limit/.range), dvs. der vi alltid vil ha alle radene. */
function isWholeList(p: unknown): p is ListQuery {
  const b = p as Partial<ListQuery>;
  return b.method === 'GET' && b.url instanceof URL && !b.url.searchParams.has('limit') && typeof b.range === 'function' && typeof b.order === 'function';
}

async function fetchAll(b: ListQuery): Promise<unknown[]> {
  b.order('id'); // fast rekkefølge også når flere rader er like på den vanlige sorteringen
  const rows = new Map<unknown, unknown>();
  for (let from = 0; ; from += MAX_ROWS) {
    const { data, error } = await b.range(from, from + MAX_ROWS - 1);
    if (error) throw new Error(error.message);
    const page = (data ?? []) as { id?: string }[];
    // Rader som flytter seg mellom sidene (noen lagrer samtidig) skal ikke komme to ganger
    page.forEach((r, i) => rows.set(r.id ?? from + i, r));
    if (page.length < MAX_ROWS) return [...rows.values()];
  }
}

/** Spørring på mange id-er: deles opp, ellers blir adressen for lang for serveren. */
export async function qIn<T>(ids: string[], query: (ids: string[]) => Parameters<typeof q>[0]): Promise<T[]> {
  const parts: string[][] = [];
  for (let i = 0; i < ids.length; i += 150) parts.push(ids.slice(i, i + 150));
  return (await Promise.all(parts.map((p) => q<T[]>(query(p))))).flat();
}

export const useProfiles = () =>
  useQuery({
    queryKey: ['profiles'],
    queryFn: () => q<Profile[]>(supabase.from('profiles').select('*').is('deleted_at', null).order('full_name')),
  });

export const useCustomers = () =>
  useQuery({
    queryKey: ['customers'],
    queryFn: () => q<Customer[]>(supabase.from('customers').select('*').is('deleted_at', null).order('name')),
  });

export const useInstallationsWithPlace = () =>
  useQuery({
    queryKey: ['installations', 'all'],
    queryFn: () => q<InstallationWithPlace[]>(supabase.from('installations').select(PLACE_SELECT).is('deleted_at', null)),
  });

export const useTemplates = () =>
  useQuery({
    queryKey: ['templates'],
    queryFn: () =>
      q<ChecklistTemplate[]>(supabase.from('checklist_templates').select('*').is('deleted_at', null).order('discipline').order('name')),
  });

export const placeLabel = (i: InstallationWithPlace | null | undefined) =>
  i ? [i.buildings?.customers?.name, i.buildings?.name, i.name].filter(Boolean).join(' › ') : '–';

export const profileName = (profiles: Profile[] | undefined, id: string | null | undefined) => {
  if (!id) return '–';
  const p = profiles?.find((x) => x.id === id);
  return p?.full_name || p?.email || 'Ukjent';
};

/** Bygg der innlogget bruker er kundeansvarlig (byggets ansvarlige, ellers kundens). */
export function useMyBuildingIds(userId: string) {
  const customers = useCustomers();
  const bs = useQuery({
    queryKey: ['buildings', 'am'],
    queryFn: () => q<{ id: string; name: string; customer_id: string; account_manager_id: string | null }[]>(
      supabase.from('buildings').select('id, name, customer_id, account_manager_id').is('deleted_at', null)),
  });
  const cAm = new Map((customers.data ?? []).map((c) => [c.id, c.account_manager_id ?? null]));
  return new Set((bs.data ?? []).filter((b) => (b.account_manager_id ?? cAm.get(b.customer_id)) === userId).map((b) => b.id));
}
