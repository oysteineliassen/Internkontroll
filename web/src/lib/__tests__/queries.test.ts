import { createClient } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';
import { q, qIn } from '../queries';

/** Supabase-klient mot en falsk server som, som den ekte, aldri gir mer enn 1000 rader. */
function server(count: number) {
  const calls: URL[] = [];
  const all = Array.from({ length: count }, (_, i) => ({ id: `r${i}` }));
  const client = createClient('https://x.supabase.co', 'k', {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: async (u) => {
      const url = new URL(String(u)); calls.push(url);
      const from = Number(url.searchParams.get('offset') ?? 0);
      const n = Math.min(1000, Number(url.searchParams.get('limit') ?? 1000));
      return new Response(JSON.stringify(all.slice(from, from + n)), { status: 200, headers: { 'content-type': 'application/json' } });
    } },
  });
  return { client, calls };
}

describe('q – lister over 1000 rader', () => {
  it('henter alle radene, én gang hver og i fast rekkefølge', async () => {
    const { client, calls } = server(2500);
    const rows = await q<{ id: string }[]>(client.from('deviations').select('*').is('deleted_at', null).order('created_at'));
    expect(rows.length).toBe(2500);
    expect(new Set(rows.map((r) => r.id)).size).toBe(2500);
    expect(calls.at(-1)!.searchParams.get('order')).toBe('created_at.asc,id.asc');
    expect(calls.at(-1)!.searchParams.get('deleted_at')).toBe('is.null');
  });
  it('nøyaktig 1000 rader er en hel liste', async () => {
    expect((await q<unknown[]>(server(1000).client.from('x').select('*'))).length).toBe(1000);
  });
  it('korte lister hentes med én spørring, og egen grense respekteres', async () => {
    const small = server(20); await q(small.client.from('x').select('*')); expect(small.calls.length).toBe(1);
    const lim = server(5000); expect((await q<unknown[]>(lim.client.from('x').select('*').limit(1000))).length).toBe(1000); expect(lim.calls.length).toBe(1);
  });
  it('mange id-er deles på flere spørringer', async () => {
    const s = server(1);
    expect((await qIn<unknown>(Array.from({ length: 400 }, (_, i) => `i${i}`), (ids) => s.client.from('x').select('*').in('id', ids))).length).toBe(3);
    expect(await qIn<unknown>([], () => s.client.from('x').select('*'))).toEqual([]);
  });
});
