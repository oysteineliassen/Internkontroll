// Versjon 3 (token verifiseres med service role)
// Supabase Edge Function: brukeradministrasjon for admin på nettsiden.
//
// Handlinger (POST JSON):
//   { action: "create", email, password?, full_name, role } → oppretter bruker i samme org som admin.
//        Uten passord settes et tilfeldig passord; brukeren velger eget via info-e-posten.
//   { action: "set_password", user_id, password }           → nytt passord for bruker i samme org
//   { action: "link", user_id, redirect_to }                → lenke for å velge passord (sender ingen e-post)
//
// Kalleren må være innlogget admin. Service role-nøkkelen finnes bare her på serveren
// (settes automatisk av Supabase som SUPABASE_SERVICE_ROLE_KEY).
import { createClient } from 'npm:@supabase/supabase-js@2.47.10';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'Kun POST' }, 405);

  const url = Deno.env.get('SUPABASE_URL')!;
  const anon = Deno.env.get('SUPABASE_ANON_KEY')!;
  const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

  // Hvem kaller?
  const caller = createClient(url, anon, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } } });
  // Token sendes eksplisitt – uten lagret sesjon gir getUser() ellers «Auth session missing»
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!token) return json({ error: 'Ikke innlogget (mangler token)' }, 401);
  const verifier = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: userData, error: authErr } = await verifier.auth.getUser(token);
  if (!userData?.user) return json({ error: `Ikke innlogget (${authErr?.message ?? 'ukjent'})` }, 401);

  const admin = createClient(url, service, { auth: { persistSession: false } });
  const { data: me } = await admin.from('profiles').select('org_id, role, active').eq('id', userData.user.id).single();
  if (!me || me.role !== 'admin' || !me.active || !me.org_id) return json({ error: 'Kun admin kan administrere brukere' }, 403);

  let body: Record<string, string>;
  try { body = await req.json(); } catch { return json({ error: 'Ugyldig JSON' }, 400); }

  if (body.action === 'create') {
    const email = String(body.email ?? '').trim().toLowerCase();
    const role = ['admin', 'utbedrer', 'forvalter'].includes(body.role) ? body.role : 'tekniker';
    const userType = body.user_type === 'ekstern' ? 'ekstern' : 'intern';
    if (!email.includes('@')) return json({ error: 'Ugyldig e-post' }, 400);
    const password = body.password ? String(body.password) : crypto.randomUUID() + crypto.randomUUID();
    if (password.length < 8) return json({ error: 'Passordet må ha minst 8 tegn' }, 400);
    const { data, error } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: body.full_name ?? email },
      // Leses av triggeren handle_new_user → profil i riktig org og rolle
      app_metadata: { org_id: me.org_id, role },
    });
    if (error) return json({ error: error.message.includes('already') ? 'E-posten er allerede registrert' : error.message }, 400);
    // Sørg for profil selv om triggeren skulle mangle
    await admin.from('profiles').upsert({
      id: data.user.id, email, full_name: body.full_name ?? email, org_id: me.org_id, role, active: true, user_type: userType,
    });
    return json({ id: data.user.id });
  }

  if (body.action === 'set_password') {
    if (String(body.password ?? '').length < 8) return json({ error: 'Passordet må ha minst 8 tegn' }, 400);
    const { data: target } = await admin.from('profiles').select('org_id').eq('id', body.user_id).single();
    if (!target || target.org_id !== me.org_id) return json({ error: 'Brukeren finnes ikke i din organisasjon' }, 404);
    const { error } = await admin.auth.admin.updateUserById(body.user_id, { password: body.password });
    if (error) return json({ error: error.message }, 400);
    return json({ ok: true });
  }

  if (body.action === 'link') {
    // Lenke for å velge passord – lages uten å sende e-post (admin kopierer teksten og sender selv)
    const { data: target } = await admin.from('profiles').select('org_id, email').eq('id', body.user_id).single();
    if (!target || target.org_id !== me.org_id || !target.email) return json({ error: 'Brukeren finnes ikke i din organisasjon' }, 404);
    const redirectTo = String(body.redirect_to ?? '');
    const { data, error } = await admin.auth.admin.generateLink({
      type: 'recovery', email: target.email, options: redirectTo ? { redirectTo } : undefined,
    });
    if (error || !data?.properties?.action_link) return json({ error: error?.message ?? 'Kunne ikke lage lenke' }, 400);
    return json({ link: data.properties.action_link, email: target.email });
  }

  return json({ error: 'Ukjent handling' }, 400);
});
