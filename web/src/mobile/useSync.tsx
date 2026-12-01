import { Anchor, Text } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { findConflicts, setPendingReview, unreviewedConflicts } from '../offline/conflicts';
import { syncNow } from '../offline/sync';
import { notifySync } from './util';

/**
 * Synk med gjennomgang: sjekker først om noe vi har endret, også er endret et annet sted.
 * I så fall vises sakene side om side før noe sendes. Etter synk varsles det om overstyrte endringer.
 */
export function useSyncAction() {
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
