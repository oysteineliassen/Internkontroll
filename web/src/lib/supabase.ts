import { createClient } from '@supabase/supabase-js';

const clean = (v: string | undefined) => (v ?? '').trim().replace(/^["']|["']$/g, '').replace(/\/+$/, '');

export const SUPABASE_URL = clean(import.meta.env.VITE_SUPABASE_URL);
export const SUPABASE_ANON_KEY = clean(import.meta.env.VITE_SUPABASE_ANON_KEY);
export const isConfigured = SUPABASE_URL !== '' && SUPABASE_ANON_KEY !== '';

// NB: Nettsiden sender IKKE «x-ik-client», og kan derfor endre låste avvik (mobilappen sender «pwa», se offline/remote.ts).
export const supabase = createClient(
  SUPABASE_URL || 'https://ikke-konfigurert.supabase.co',
  SUPABASE_ANON_KEY || 'ikke-konfigurert',
  { auth: { persistSession: true, autoRefreshToken: true } },
);

/** Innlogget bruker slik det er lagret i nettleseren – også når innloggingen må fornyes og det ikke er nett. */
export function storedUserId(): string | null {
  try {
    const key = `sb-${new URL(SUPABASE_URL).hostname.split('.')[0]}-auth-token`;
    return (JSON.parse(localStorage.getItem(key) ?? 'null') as { user?: { id?: string } } | null)?.user?.id ?? null;
  } catch { return null; }
}

export const BUCKET = 'attachments';
