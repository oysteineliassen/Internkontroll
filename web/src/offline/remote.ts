import type { SupabaseClient } from '@supabase/supabase-js';
import { AuthError, NetworkError, RejectedError, type RemoteFiles, type RemoteSource, type Scope, type ScopeOnly } from './engine';

/** Mobilappen sender denne; serveren låser da synkede avvik (bare status kan endres fra appen). */
export const CLIENT_HEADER = 'pwa';

type PgResult = { data: unknown; error: { message: string; code?: string; details?: string } | null; status: number };

function check<T>(res: PgResult): T {
  if (!res.error) return (res.data ?? []) as T;
  const { status } = res;
  const msg = res.error.message || 'Ukjent feil';
  if (status === 401 || res.error.code === 'PGRST301' || /JWT/i.test(msg)) throw new AuthError(msg);
  if (status === 0 || status === 429 || status >= 500 || /fetch|network|Failed to fetch|Load failed/i.test(msg)) {
    throw new NetworkError(status >= 500 ? `Server midlertidig utilgjengelig (${status})` : 'Ingen nettforbindelse');
  }
  throw new RejectedError(res.error.details ? `${msg} (${res.error.details})` : msg);
}

/** Kjør en forespørsel; nettverksfeil (fetch kaster) blir NetworkError. */
async function call<T>(p: PromiseLike<PgResult>): Promise<T> {
  let res: PgResult;
  try {
    res = await p;
  } catch (e) {
    throw new NetworkError(e instanceof Error ? e.message : 'Ingen nettforbindelse');
  }
  return check<T>(res);
}

export class SupabaseRemote implements RemoteSource {
  constructor(private client: SupabaseClient) {}

  upsert(table: string, rows: Record<string, unknown>[]) {
    // Rader som forkastes av LWW-triggeren mangler i svaret.
    return call<Record<string, unknown>[]>(
      this.client.from(table).upsert(rows, { onConflict: 'id' }).select().setHeader('x-ik-client', CLIENT_HEADER),
    );
  }

  fetchByIds(table: string, ids: string[]) {
    if (ids.length === 0) return Promise.resolve([]);
    return call<Record<string, unknown>[]>(this.client.from(table).select('*').in('id', ids).setHeader('x-ik-client', CLIENT_HEADER));
  }

  /** Arbeidsmengden til innlogget bruker (migrasjon 21). */
  async scope(): Promise<Scope> {
    const s = await call<Partial<Scope>>(this.client.rpc('ik_mobile_scope'));
    return { inspections: s.inspections ?? [], reference: s.reference ?? [], deviations: s.deviations ?? [], orders: s.orders ?? [], buildings: s.buildings ?? [] };
  }

  pullScopedPage(table: string, afterTs: string | null, afterId: string | null, limit: number, only?: ScopeOnly) {
    return call<Record<string, unknown>[]>(this.client.rpc('ik_mobile_pull', {
      p_table: table, p_after_ts: afterTs, p_after_id: afterId, p_limit: limit,
      p_only_inspections: only ? only.inspections ?? [] : null, p_only_deviations: only ? only.deviations ?? [] : null,
    }));
  }

  pullPage(table: string, afterTs: string | null, afterId: string | null, limit: number) {
    let q = this.client.from(table).select('*');
    if (afterTs != null) {
      q = afterId == null
        ? q.gte('updated_at', afterTs)
        : q.or(`updated_at.gt."${afterTs}",and(updated_at.eq."${afterTs}",id.gt.${afterId})`);
    }
    return call<Record<string, unknown>[]>(
      q.order('updated_at', { ascending: true }).order('id', { ascending: true }).limit(limit).setHeader('x-ik-client', CLIENT_HEADER),
    );
  }
}

function storageError(e: unknown): Error {
  const err = e as { message?: string; statusCode?: string | number; status?: number; name?: string };
  const msg = err?.message || 'Filoverføring feilet';
  const status = Number(err?.statusCode ?? err?.status ?? 0);
  if (!navigator.onLine || err?.name === 'StorageUnknownError' || /fetch|network|Load failed/i.test(msg)) return new NetworkError('Ingen nettforbindelse');
  if (status === 401 || /jwt/i.test(msg)) return new AuthError(msg);
  if (status >= 500 || status === 429) return new NetworkError(`Server midlertidig utilgjengelig (${status})`);
  return new RejectedError(msg);
}

export class SupabaseFiles implements RemoteFiles {
  constructor(private client: SupabaseClient, private bucket = 'attachments') {}

  async upload(path: string, blob: Blob, mimeType: string) {
    let res;
    try {
      res = await this.client.storage.from(this.bucket).upload(path, blob, { upsert: true, contentType: mimeType });
    } catch (e) { throw storageError(e); }
    if (res.error) throw storageError(res.error);
  }

  async download(path: string): Promise<Blob> {
    let res;
    try {
      res = await this.client.storage.from(this.bucket).download(path);
    } catch (e) { throw storageError(e); }
    if (res.error || !res.data) throw storageError(res.error);
    return res.data;
  }
}
