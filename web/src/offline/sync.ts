import { useSyncExternalStore } from 'react';
import { storedUserId, supabase } from '../lib/supabase';
import { SyncEngine, type SyncReport } from './engine';
import { localDb, SYNC_TABLES } from './localdb';
import { SupabaseFiles, SupabaseRemote } from './remote';
import { buildDownloadFilter } from './downloads';
import { currentUser, onAfterWrite } from './repo';
import type { AttachmentRow } from './localdb';

/*
 * Kjører synk for mobilappen og holder status for skjermene (kjører nå, utløpt innlogging).
 * Full synk (sende + hente + rydde) skjer når brukeren trykker «Synkroniser».
 * Lokale endringer SENDES i tillegg automatisk i bakgrunnen kort tid etter lagring og når
 * appen åpnes – så usynkede avvik ikke blir liggende på telefonen. Henting skjer ikke automatisk.
 */

interface State { running: boolean; authProblem: boolean; last: SyncReport | null }
let state: State = { running: false, authProblem: false, last: null };
const listeners = new Set<() => void>();
const set = (patch: Partial<State>) => { state = { ...state, ...patch }; listeners.forEach((l) => l()); };

export function useSyncState(): State {
  return useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => state);
}

let engine: SyncEngine | null = null;

function getEngine(): SyncEngine {
  // Bare bilder fra egne kontroller, avvik og ordre lastes ned (sparer nedlasting og plass).
  engine ??= new SyncEngine(localDb(), new SupabaseRemote(supabase), new SupabaseFiles(supabase), SYNC_TABLES, Date.now, {
    downloadFilter: () => buildDownloadFilter(localDb(), currentUser()),
  });
  return engine;
}

/** Husk (utenfor IndexedDB) at telefonen har hatt data, så vi kan oppdage om lagringen er tømt. */
const MARK = 'ik.local.synced';
export function markSynced(userId: string) { try { localStorage.setItem(MARK, userId); } catch { /* privat modus */ } }
export async function localDataLost(userId: string): Promise<boolean> {
  try {
    if (localStorage.getItem(MARK) !== userId) return false;
    return (await localDb().getMeta<string>('owner')) == null;
  } catch { return false; }
}

// ---------------------------------------------------------------- automatisk sending
let pushTimer: ReturnType<typeof setTimeout> | null = null;
/** Send lokale endringer om litt (samler flere lagringer til én sending). */
export function schedulePush(delayMs = 3_000) {
  if (pushTimer) clearTimeout(pushTimer);
  pushTimer = setTimeout(() => { pushTimer = null; void pushNow(); }, delayMs);
}

async function pushNow() {
  if (!navigator.onLine || state.running) return;
  const { data } = await supabase.auth.getSession();
  if (!data.session) return;
  const e = getEngine();
  if ((await e.pendingCount()) === 0 && (await localDb().t('attachments').where('_file').anyOf(['LOCAL_PENDING', 'FAILED']).count()) === 0) return;
  set({ running: true });
  let progressed = false;
  try {
    const r = await e.pushOnly();
    progressed = r.pushed > 0 || r.uploads > 0;
    if (r.pushed || r.uploads || r.outcome !== 'OK') await saveRun({ ...r, message: r.message ?? 'Sendt automatisk' });
    set({ last: r, authProblem: r.outcome === 'AUTH_ERROR' });
  } catch { /* prøver igjen neste gang */ } finally {
    set({ running: false });
  }
  // Endret mens vi sendte → send resten også (bare når forrige runde kom noen vei, så feil ikke gir evig løkke)
  if (progressed && (await e.pendingCount()) > 0) schedulePush();
}

let started = false;
/** Start automatisk sending: etter lagring, når appen åpnes/kommer fram, og når nettet kommer tilbake. */
export function startAutoPush() {
  if (started) return;
  started = true;
  onAfterWrite(() => schedulePush());
  // Synlig igjen → send om litt. Legges i bakgrunnen → send med en gang (telefonen kan stanse/rydde appen etterpå).
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') schedulePush(2_000);
    else { if (pushTimer) { clearTimeout(pushTimer); pushTimer = null; } void pushNow(); }
  });
  window.addEventListener('pagehide', () => { void pushNow(); });
  window.addEventListener('online', () => schedulePush(3_000));
  schedulePush(3_000);
}

/** Antall endringer som ikke er sendt ennå. */
export async function pendingCount(): Promise<number> { return getEngine().pendingCount(); }

export async function syncNow(): Promise<SyncReport> {
  getEngine();
  set({ running: true });
  try {
    if (!navigator.onLine) {
      const r: SyncReport = {
        startedAt: new Date().toISOString(), finishedAt: new Date().toISOString(), outcome: 'NETWORK_ERROR',
        message: 'Ingen nettforbindelse', pushed: 0, pulled: 0, conflicts: 0, uploads: 0, downloads: 0, pushedBy: {}, pulledBy: {}, rowErrors: [], tableErrors: [],
      };
      await saveRun(r);
      set({ last: r });
      return r;
    }
    // Forny innloggingen først (tokenet kan ha gått ut mens telefonen var uten nett).
    const { data } = await supabase.auth.getSession();
    if (!data.session) {
      // Aldri synk uten innlogging: serveren ville svart med tomme lister
      const offline = storedUserId() != null;
      const now = new Date().toISOString();
      const r: SyncReport = {
        startedAt: now, finishedAt: now, outcome: offline ? 'NETWORK_ERROR' : 'AUTH_ERROR',
        message: offline ? 'Får ikke kontakt med serveren' : 'Du må logge inn på nytt', pushed: 0, pulled: 0, conflicts: 0, uploads: 0, downloads: 0, pushedBy: {}, pulledBy: {}, rowErrors: [], tableErrors: [],
      };
      await saveRun(r);
      set({ last: r, authProblem: !offline });
      return r;
    }
    const r = await engine!.sync();
    await saveRun(r);
    if (r.outcome === 'OK' || r.outcome === 'PARTIAL') {
      const u = currentUser();
      if (u) { markSynced(u); if ((await localDb().getMeta<string>('owner')) == null) await localDb().setMeta('owner', u); }
    }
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
    pushedBy: r.pushedBy, pulledBy: r.pulledBy,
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
  // Be om varig lagring med en gang (ikke først etter første synk)
  void navigator.storage?.persist?.();
}

/** Last ned originalbildet (umarkert) for å endre en markering. Krever nett. */
export async function downloadOriginal(a: AttachmentRow): Promise<Blob> {
  if (!a.original_path) throw new Error('Bildet har ingen original');
  if (!navigator.onLine) throw new Error('Originalbildet er ikke på telefonen. Koble til nett for å endre markeringen.');
  const blob = await new SupabaseFiles(supabase).download(a.original_path as string);
  await localDb().files.put({ id: `orig:${a.id}`, blob });
  return blob;
}

/** Last ned ett bilde ved behov (trykk på et bilde som ikke er på telefonen). Krever nett. */
export async function downloadOne(a: AttachmentRow): Promise<void> {
  if (!navigator.onLine) throw new Error('Ingen nettforbindelse');
  const blob = await new SupabaseFiles(supabase).download(a.storage_path as string);
  const db = localDb();
  await db.transaction('rw', [db.files, db.t('attachments')], async () => {
    await db.files.put({ id: a.id, blob });
    await db.t('attachments').update(a.id, { _file: 'DOWNLOADED', _attempts: 0, _next: 0, _terr: null });
  });
}
