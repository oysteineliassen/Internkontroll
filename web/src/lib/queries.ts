import { useQuery } from '@tanstack/react-query';
import { supabase } from './supabase';
import type {
  ChecklistTemplate, Customer, InstallationWithPlace, Profile,
} from './types';

export const PLACE_SELECT = '*, buildings(id, name, customer_id, customers(id, name))';

export async function q<T>(p: PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T> {
  const { data, error } = await p;
  if (error) throw new Error(error.message);
  return data as T;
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
