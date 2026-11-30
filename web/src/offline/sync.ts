import { useSyncExternalStore } from 'react';
import { supabase } from '../lib/supabase';
import { SyncEngine, type SyncReport } from './engine';
import { localDb, SYNC_TABLES } from './localdb';
import { SupabaseFiles, SupabaseRemote } from './remote';

/*
 * Kjører synk for mobilappen og holder status for skjermene (kjører nå, utløpt innlogging).
 * Synk skjer KUN når brukeren trykker «Synkroniser».
 */

interface State { running: boolean; authProblem: boolean; last: SyncReport | null }
let state: State = { running: false, authProblem: false, last: null };
const listeners = new Set<() => void>();
const set = (patch: Partial<State>) => { state = { ...state, ...patch }; listeners.forEach((l) => l()); };

export function useSyncState(): State {
  return useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => state);
}

let engine: SyncEngine | null = null;

export async function syncNow(): Promise<SyncReport> {
  engine ??= new SyncEngine(localDb(), new SupabaseRemote(supabase), new SupabaseFiles(supabase), SYNC_TABLES);
  set({ running: true });
  try {
    if (!navigator.onLine) {
      const r: SyncReport = {
        startedAt: new Date().toISOString(), finishedAt: new Date().toISOString(), outcome: 'NETWORK_ERROR',
        message: 'Ingen nettforbindelse', pushed: 0, pulled: 0, conflicts: 0, uploads: 0, downloads: 0, rowErrors: [], tableErrors: [],
      };
      await saveRun(r);
      set({ last: r });
      return r;
    }
    // Forny innloggingen først (tokenet kan ha gått ut mens telefonen var uten nett).
    await supabase.auth.getSession();
    const r = await engine.sync();
    await saveRun(r);
    set({ last: r, authProblem: r.outcome === 'AUTH_ERROR' });
    // Be nettleseren beholde dataene (ikke slette dem ved lite lagringsplass).
    void navigator.storage?.persist?.();
    return r;
  } finally {
    set({ running: false });
  }
}

async function saveRun(r: SyncReport) {
  const db = localDb();
  await db.runs.add({
    startedAt: r.startedAt, finishedAt: r.finishedAt, outcome: r.outcome,
    message: r.message ?? (r.tableErrors[0] ? `${r.tableErrors[0].table}: ${r.tableErrors[0].message}` : r.rowErrors[0]?.message ?? null),
    pushed: r.pushed, pulled: r.pulled, conflicts: r.conflicts, uploads: r.uploads, downloads: r.downloads,
    errors: r.rowErrors.length + r.tableErrors.length,
  });
  // Behold de siste 50 rundene og 200 konfliktene
  const runs = await db.runs.orderBy('id').primaryKeys();
  if (runs.length > 50) await db.runs.bulkDelete(runs.slice(0, runs.length - 50));
  const conflicts = await db.conflicts.orderBy('id').primaryKeys();
  if (conflicts.length > 200) await db.conflicts.bulkDelete(conflicts.slice(0, conflicts.length - 200));
}

/**
 * Ny bruker på enheten: tøm lokale data fra forrige bruker (som appen).
 * Kalles etter vellykket innlogging.
 */
export async function claimDevice(userId: string) {
  const db = localDb();
  const owner = await db.getMeta<string>('owner');
  if (owner && owner !== userId) await db.clearAll();
  await db.setMeta('owner', userId);
}
