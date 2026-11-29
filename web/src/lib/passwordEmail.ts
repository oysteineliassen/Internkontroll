import { supabase } from './supabase';

/** Adressen lenken i e-posten skal åpne (nettsidens rot, uten #-rute). */
export const siteUrl = () => `${window.location.origin}${window.location.pathname}`;

/**
 * Sender e-post med lenke for å velge passord (info-e-post til ny bruker, og «Glemt passord?»).
 * Supabase sender e-posten med malen «Reset Password» (se supabase/email-templates/).
 */
export async function sendPasswordEmail(email: string): Promise<void> {
  const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: siteUrl() });
  if (error) {
    if (/rate limit|seconds/i.test(error.message)) throw new Error('For mange e-poster på kort tid. Vent litt og prøv igjen.');
    throw new Error(error.message);
  }
}

/** Kom brukeren hit fra en passordlenke? (Supabase legger token i #-delen av adressen.) */
export function isPasswordLink(hash = window.location.hash): boolean {
  return hash.includes('access_token=') && /type=(recovery|invite|signup|magiclink)/.test(hash);
}

/** Lenken var utløpt/ugyldig (Supabase sender #error=...). */
export function passwordLinkError(hash = window.location.hash): string | null {
  if (!hash.includes('error=')) return null;
  const p = new URLSearchParams(hash.replace(/^#\/?/, ''));
  const code = p.get('error_code') ?? p.get('error') ?? '';
  return /expired/i.test(code + (p.get('error_description') ?? ''))
    ? 'Lenken er utløpt. Be om en ny e-post med «Glemt passord?».'
    : `Lenken kunne ikke brukes: ${p.get('error_description') ?? code}`;
}
