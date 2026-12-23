import type { Session } from '@supabase/supabase-js';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { supabase } from './supabase';
import type { Profile } from './types';

interface AuthState {
  session: Session | null;
  profile: Profile | null;
  loading: boolean;
  isAdmin: boolean;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  // Hvilken bruker profilen er hentet for. Rett etter innlogging finnes sesjonen før profilen;
  // da skal vi vise lasting, ikke «Ingen tilgang».
  const [profileUid, setProfileUid] = useState<string | null>(null);

  async function loadProfile(s: Session | null) {
    if (!s) {
      setProfile(null);
      setProfileUid(null);
      return;
    }
    const { data } = await supabase.from('profiles').select('*').eq('id', s.user.id).maybeSingle();
    setProfile((data as Profile) ?? null);
    setProfileUid(s.user.id);
  }

  useEffect(() => {
    supabase.auth.getSession().then(async ({ data }) => {
      setSession(data.session);
      await loadProfile(data.session);
      setLoading(false);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      setSession(s);
      if (event === 'SIGNED_IN' || event === 'SIGNED_OUT' || event === 'USER_UPDATED') {
        // Ikke kall Supabase synkront inne i callbacken (anbefalt av supabase-js)
        setTimeout(() => void loadProfile(s), 0);
      }
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  const value: AuthState = {
    session,
    profile,
    loading: loading || (!!session && profileUid !== session.user.id),
    isAdmin: profile?.role === 'admin',
    refreshProfile: () => loadProfile(session),
  };
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth utenfor AuthProvider');
  return ctx;
}

/** Org-id og bruker-id for skriving. Kun gyldig når innlogget med profil. */
export function useMe() {
  const { profile } = useAuth();
  if (!profile?.org_id) throw new Error('Brukeren er ikke knyttet til en organisasjon');
  return { orgId: profile.org_id, userId: profile.id, isAdmin: profile.role === 'admin', isForvalter: profile.role === 'forvalter' };
}
