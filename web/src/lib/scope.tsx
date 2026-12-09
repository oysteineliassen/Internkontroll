import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { InstallationWithPlace } from './types';

/** Valgt kunde/bygg/anlegg i kundetreet. Filtrerer oversikt, avvik og årshjul. */
export type Scope =
  | { kind: 'all' }
  | { kind: 'customer' | 'building' | 'installation'; id: string; label: string };

/** Sider der lista følger utvalget i treet (og «Viser: …» vises). På andre sider åpner et klikk i treet kunden/bygget/anlegget. */
export const SCOPED_PATHS = ['/', '/kontroller', '/avvik', '/ordre', '/dokumenter', '/arshjul'];

const KEY = 'ik.scope';
const ScopeContext = createContext<{ scope: Scope; setScope: (s: Scope) => void } | null>(null);

function load(): Scope {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Scope) : { kind: 'all' };
  } catch {
    return { kind: 'all' };
  }
}

export function ScopeProvider({ children }: { children: ReactNode }) {
  const [scope, setScope] = useState<Scope>(load);
  useEffect(() => {
    try { localStorage.setItem(KEY, JSON.stringify(scope)); } catch { /* privat modus o.l. */ }
  }, [scope]);
  return <ScopeContext.Provider value={{ scope, setScope }}>{children}</ScopeContext.Provider>;
}

export function useScope() {
  const ctx = useContext(ScopeContext);
  if (!ctx) throw new Error('useScope utenfor ScopeProvider');
  return ctx;
}

/** Hører anlegget (med bygg/kunde) til valgt utvalg? */
export function inScope(scope: Scope, place: Pick<InstallationWithPlace, 'id' | 'buildings'> | null | undefined): boolean {
  if (scope.kind === 'all') return true;
  if (!place) return false;
  switch (scope.kind) {
    case 'installation': return place.id === scope.id;
    case 'building': return place.buildings?.id === scope.id;
    case 'customer': return place.buildings?.customer_id === scope.id;
  }
}

export const scopeLink = (s: Scope) =>
  s.kind === 'customer' ? `/kunder/${s.id}` : s.kind === 'building' ? `/bygg/${s.id}` : s.kind === 'installation' ? `/anlegg/${s.id}` : '/kunder';
