// Versjon 4 (omdirigeringer sjekkes per hopp)
// Supabase Edge Function: henter logo fra kundens hjemmeside og lagrer den hos oss.
//
// POST { customer_id } → { logo_path }
// Leser kunden med innlogget brukers rettigheter (RLS), så man bare kan hente logo for
// kunder man har tilgang til. Logoen finnes ved å lese forsiden: apple-touch-icon, ikon
// eller og:image. Bildet lagres i bucket «attachments» under {org}/logos/.
// Ingen tredjeparts logotjeneste brukes – bare kundens egen nettside.
import { createClient } from 'npm:@supabase/supabase-js@2.47.10';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

const MAX = 2 * 1024 * 1024;

/** Bare offentlige http(s)-adresser (ikke IP-adresser, localhost eller interne navn). */
function safeUrl(raw: string, base?: string): URL | null {
  try {
    const u = new URL(raw, base);
    if (!['http:', 'https:'].includes(u.protocol)) return null;
    const h = u.hostname.toLowerCase();
    if (!h.includes('.') || h === 'localhost' || h.endsWith('.local') || h.endsWith('.internal')) return null;
    if (/^[\d.]+$/.test(h) || h.includes(':') || h.startsWith('[')) return null;
    return u;
  } catch { return null; }
}

/** Henter med manuell omdirigering, så hvert hopp sjekkes (ikke bare sluttadressen). */
async function get(start: URL, accept: string) {
  let u: URL | null = start;
  for (let hop = 0; hop < 4 && u; hop++) {
    const r = await fetch(u, { headers: { Accept: accept, 'User-Agent': 'Internkontroll-logo/1.0' }, redirect: 'manual', signal: AbortSignal.timeout(8000) });
    if (r.status < 300 || r.status >= 400) return Object.assign(r, { finalUrl: u.href });
    const next = r.headers.get('location');
    await r.body?.cancel();
    u = next ? safeUrl(next, u.href) : null;
  }
  throw new Error('Ugyldig omdirigering');
}

function candidates(html: string, base: string): URL[] {
  const out: { u: URL; score: number }[] = [];
  const tags = html.match(/<(link|meta)\b[^>]*>/gi) ?? [];
  for (const t of tags) {
    const attr = (n: string) => t.match(new RegExp(`${n}\\s*=\\s*["']([^"']+)["']`, 'i'))?.[1];
    const rel = (attr('rel') ?? '').toLowerCase();
    const prop = (attr('property') ?? attr('name') ?? '').toLowerCase();
    const href = attr('href') ?? (prop ? attr('content') : undefined);
    if (!href) continue;
    let score = 0;
    if (rel.includes('apple-touch-icon')) score = 3;
    else if (rel.includes('icon')) score = /\.svg|sizes=["']?(1[2-9]\d|[2-9]\d\d)/i.test(t) ? 2.5 : 1;
    else if (prop === 'og:image') score = 2;
    if (!score) continue;
    const u = safeUrl(href, base);
    if (u) out.push({ u, score });
  }
  out.sort((a, b) => b.score - a.score);
  const fav = safeUrl('/favicon.ico', base);
  return [...out.map((x) => x.u), ...(fav ? [fav] : [])];
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'Kun POST' }, 405);
  const url = Deno.env.get('SUPABASE_URL')!;
  const anon = Deno.env.get('SUPABASE_ANON_KEY')!;
  const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

  const caller = createClient(url, anon, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } } });
  // Token sendes eksplisitt – uten lagret sesjon gir getUser() ellers «Auth session missing»
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!token) return json({ error: 'Ikke innlogget (mangler token)' }, 401);
  const verifier = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: userData, error: authErr } = await verifier.auth.getUser(token);
  if (!userData?.user) return json({ error: `Ikke innlogget (${authErr?.message ?? 'ukjent'})` }, 401);

  let body: { customer_id?: string };
  try { body = await req.json(); } catch { return json({ error: 'Ugyldig JSON' }, 400); }
  const { data: c } = await caller.from('customers').select('id, org_id, website').eq('id', body.customer_id ?? '').maybeSingle();
  if (!c) return json({ error: 'Fant ikke kunden' }, 404);
  if (!c.website) return json({ error: 'Kunden har ingen hjemmeside' }, 400);
  const site = safeUrl(/^https?:\/\//i.test(c.website) ? c.website : `https://${c.website}`);
  if (!site) return json({ error: 'Ugyldig hjemmeside' }, 400);

  let list: URL[] = [];
  try {
    const r = await get(site, 'text/html');
    const html = (await r.text()).slice(0, 400_000);
    list = candidates(html, r.finalUrl);
  } catch { list = [safeUrl('/favicon.ico', site.href)!].filter(Boolean); }

  for (const u of list.slice(0, 6)) {
    try {
      const r = await get(u, 'image/*');
      const type = (r.headers.get('content-type') ?? '').split(';')[0].trim();
      if (!r.ok || !type.startsWith('image/')) continue;
      const buf = new Uint8Array(await r.arrayBuffer());
      if (buf.length < 200 || buf.length > MAX) continue;
      const ext = type.includes('svg') ? 'svg' : type.includes('png') ? 'png' : type.includes('icon') ? 'ico' : type.includes('webp') ? 'webp' : 'jpg';
      const path = `${c.org_id}/logos/${c.id}-${Date.now()}.${ext}`;
      const admin = createClient(url, service, { auth: { persistSession: false } });
      const up = await admin.storage.from('attachments').upload(path, buf, { contentType: type, upsert: true });
      if (up.error) return json({ error: up.error.message }, 500);
      // Lagres med brukerens rettigheter (RLS)
      const { error } = await caller.from('customers').update({ logo_path: path, client_updated_at: new Date().toISOString() }).eq('id', c.id);
      if (error) return json({ error: error.message }, 403);
      return json({ logo_path: path });
    } catch { /* prøv neste */ }
  }
  return json({ error: 'Fant ingen logo på hjemmesiden – last opp manuelt' }, 404);
});
