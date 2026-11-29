import { supabase } from './supabase';
import type { Deviation, DeviationStatus } from './types';

/*
 * Skrivehjelpere. Følger samme regler som appen:
 *  - id genereres på klient
 *  - client_updated_at settes ved hver endring (last-write-wins på server)
 *  - sletting = deleted_at (soft delete), slik at telefonene får med seg slettingen
 */

export const nowIso = () => new Date().toISOString();
export const newId = () => crypto.randomUUID();

export class StaleWriteError extends Error {
  constructor() {
    super('Raden ble ikke lagret fordi den er endret av noen andre i mellomtiden. Last siden på nytt og prøv igjen.');
  }
}

function fail(error: { message: string; code?: string } | null): never {
  const msg = error?.message ?? 'Ukjent feil';
  if (error?.code === '42501' || /row-level security/i.test(msg)) {
    throw new Error('Du har ikke tilgang til å gjøre dette.');
  }
  throw new Error(msg);
}

export async function insertRow<T>(table: string, orgId: string, values: Record<string, unknown>): Promise<T> {
  const now = nowIso();
  const row = { id: newId(), org_id: orgId, created_at: now, client_updated_at: now, ...values };
  const { data, error } = await supabase.from(table).insert(row).select().single();
  if (error) fail(error);
  return data as T;
}

export async function updateRow<T>(table: string, id: string, patch: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase
    .from(table)
    .update({ ...patch, client_updated_at: nowIso() })
    .eq('id', id)
    .select();
  if (error) fail(error);
  if (!data || data.length === 0) throw new StaleWriteError();
  return data[0] as T;
}

export const softDelete = (table: string, id: string) => updateRow(table, id, { deleted_at: nowIso() });

/** Fjern felt som serveren eier, før et skjema sendes. */
export function editable<T extends object>(row: T): Partial<T> {
  const { id, org_id, created_at, updated_at, updated_by, client_updated_at, deleted_at, number, ...rest } =
    row as Record<string, unknown>;
  void id; void org_id; void created_at; void updated_at; void updated_by; void client_updated_at; void deleted_at; void number;
  return rest as Partial<T>;
}

/** closed_at/closed_by følger status. */
export function statusPatch(
  current: Pick<Deviation, 'status' | 'closed_at' | 'closed_by'>,
  newStatus: DeviationStatus,
  userId: string,
  now = nowIso(),
): Pick<Deviation, 'status' | 'closed_at' | 'closed_by'> {
  if (newStatus === 'lukket') {
    return current.status === 'lukket' && current.closed_at
      ? { status: 'lukket', closed_at: current.closed_at, closed_by: current.closed_by }
      : { status: 'lukket', closed_at: now, closed_by: userId };
  }
  return { status: newStatus, closed_at: null, closed_by: null };
}

/** Tomme strenger fra skjema → null. */
export function blanksToNull<T extends Record<string, unknown>>(values: T): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(values)) out[k] = typeof v === 'string' && v.trim() === '' ? null : v;
  return out as T;
}
