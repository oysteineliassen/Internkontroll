import { Anchor, Button, Group, Modal, Stack, Text } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconRefresh } from '@tabler/icons-react';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { localDb, SYNC_TABLES, type AttachmentRow } from '../offline/localdb';
import { describeCounts } from '../offline/syncLabels';
import { fmtDateTime } from '../lib/labels';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { findConflicts, setPendingReview, unreviewedConflicts } from '../offline/conflicts';
import { syncNow } from '../offline/sync';
import { notifySync } from './util';

/**
 * Synk med gjennomgang: sjekker først om noe vi har endret, også er endret et annet sted.
 * I så fall vises sakene side om side før noe sendes. Etter synk varsles det om overstyrte endringer.
 */
function useSyncRunner() {
  const nav = useNavigate();
  return async (opts: { skipReview?: boolean } = {}) => {
    if (!opts.skipReview && navigator.onLine) {
      try {
        await supabase.auth.getSession();
        const found = await findConflicts();
        if (found.length) { setPendingReview(found); nav('/m/konflikter?synk=1'); return; }
      } catch { /* sjekken er en ekstra sikring – synk likevel, motoren håndterer feil */ }
    }
    const r = await syncNow();
    notifySync(r);
    const left = await unreviewedConflicts();
    if (left.length) {
      notifications.show({
        color: 'orange', position: 'top-center', autoClose: 10000,
        message: <Text size="sm">{left.length} {left.length === 1 ? 'endring' : 'endringer'} ble ikke lagret fordi noen andre endret det samme. <Anchor size="sm" onClick={() => nav('/m/konflikter')}>Se gjennom</Anchor></Text>,
      });
    }
  };
}

// ---------------------------------------------------------------- bekreftelse før synk

/** Åpent bekreftelsesvindu (én for hele appen). title = egen overskrift, f.eks. etter «Fullfør». */
let request: { title?: string } | null = null;
const listeners = new Set<() => void>();
const setRequest = (r: { title?: string } | null) => { request = r; listeners.forEach((l) => l()); };

/**
 * Synk-knappene: viser først hva som sendes, og synker etter «Synkroniser».
 * skipReview (fra konfliktgjennomgangen) er allerede bekreftet og synker direkte.
 */
export function useSyncAction() {
  const run = useSyncRunner();
  return async (opts: { skipReview?: boolean; title?: string } = {}) => {
    if (opts.skipReview) return run(opts);
    // Ingenting å sende → bare hent, uten å spørre først
    if (!opts.title) {
      const o = await outgoing();
      if (Object.keys(o.by).length === 0 && o.files === 0) return run(opts);
    }
    setRequest({ title: opts.title });
  };
}

interface Outgoing { by: Record<string, number>; files: number; bytes: number; lastOk: string | null }
async function outgoing(): Promise<Outgoing> {
  const db = localDb();
  const by: Record<string, number> = {};
  for (const t of SYNC_TABLES) {
    if (!t.push || t.name === 'attachments') continue;
    const n = await db.t(t.name).where('_dirty').equals(1).count();
    if (n) by[t.name] = n;
  }
  const files = ((await db.t('attachments').where('_file').anyOf('LOCAL_PENDING', 'FAILED').toArray()) as AttachmentRow[]).filter((a) => a.deleted_at == null);
  if (files.length) by.attachments = files.length;
  const lastOk = (await db.runs.orderBy('id').reverse().toArray()).find((r) => r.outcome === 'OK' || r.outcome === 'PARTIAL')?.finishedAt ?? null;
  return { by, files: files.length, bytes: files.reduce((s, a) => s + Number(a.size_bytes ?? 0), 0), lastOk };
}

const mb = (b: number) => (b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} kB` : `${(b / 1024 / 1024).toFixed(1).replace('.', ',')} MB`);

/** Vinduet «Synkronisere?» med hva som sendes og hentes. Monteres én gang i appen. */
export function SyncConfirm() {
  const req = useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => request);
  const run = useSyncRunner();
  const [info, setInfo] = useState<Outgoing | null>(null);
  useEffect(() => { if (req) { setInfo(null); void outgoing().then(setInfo); } }, [req]);
  const nothing = info != null && Object.keys(info.by).length === 0;
  return (
    <Modal opened={req != null} onClose={() => setRequest(null)} title={<Text fw={700}>{req?.title ?? 'Synkronisere?'}</Text>} centered>
      <Stack gap="sm">
        {req?.title && <Text size="sm">Vil du synkronisere nå? Uten nett ligger alt trygt på telefonen til du synkroniserer.</Text>}
        {!info ? <Text size="sm" c="dimmed">Teller endringer …</Text> : <>
          <div>
            <Text size="sm" fw={600}>Sendes til kontoret</Text>
            <Text size="sm">{nothing ? 'Ingenting å sende – bare henter endringer.' : describeCounts(info.by, 6)}</Text>
            {info.files > 0 && <Text size="xs" c="dimmed">Bilder og filer: ca. {mb(info.bytes)}{navigator.onLine ? '' : ' – du er uten nett'}</Text>}
          </div>
          <div>
            <Text size="sm" fw={600}>Hentes</Text>
            <Text size="sm">Endringer fra kontoret {info.lastOk ? `siden ${fmtDateTime(info.lastOk)}` : '(første synk – alt du trenger)'}. Du ser hva som ble hentet etterpå.</Text>
          </div>
        </>}
        <Group justify="flex-end" mt="xs">
          <Button variant="default" onClick={() => setRequest(null)}>{req?.title ? 'Senere' : 'Avbryt'}</Button>
          <Button color="dark" leftSection={<IconRefresh size={16} />} disabled={!info} onClick={() => { setRequest(null); void run(); }}>Synkroniser</Button>
        </Group>
      </Stack>
    </Modal>
  );
}
