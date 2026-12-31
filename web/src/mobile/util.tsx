import { Button, Group, Text } from '@mantine/core';
import { describeCounts } from '../offline/syncLabels';
import { notifications } from '@mantine/notifications';
import type { SyncReport } from '../offline/engine';

export function notifyError(e: unknown) {
  notifications.show({ color: 'red', message: e instanceof Error ? e.message : String(e), position: 'top-center' });
}
export function notifyOk(message: string) {
  notifications.show({ color: 'green', message, position: 'top-center', autoClose: 2500 });
}
/** Melding med «Angre», for noe som endrer mye på en gang. */
export function notifyUndo(message: string, undo: () => Promise<unknown>) {
  const id = notifications.show({
    color: 'green', position: 'top-center', autoClose: 8000,
    message: <Group justify="space-between" wrap="nowrap" gap={8}><Text size="sm">{message}</Text>
      <Button size="compact-sm" variant="light" style={{ flex: 'none' }} onClick={() => { notifications.hide(id); undo().then(() => notifyOk('Angret')).catch(notifyError); }}>Angre</Button></Group>,
  });
}

/** Kort melding etter synk. */
export function notifySync(r: SyncReport) {
  const parts = syncSummary(r);
  const body = parts.length ? parts.join('\n') : 'Alt er oppdatert – ingenting nytt å sende eller hente.';
  if (r.outcome === 'OK') notifications.show({ color: 'green', position: 'top-center', autoClose: 4000, title: 'Synkronisert', message: <Text size="sm" style={{ whiteSpace: 'pre-line' }}>{body}</Text> });
  else if (r.outcome === 'PARTIAL') notifications.show({ color: 'orange', position: 'top-center', title: 'Synket, men noe feilet (se Synkstatus)', message: <Text size="sm" style={{ whiteSpace: 'pre-line' }}>{body}</Text> });
  else if (r.outcome === 'NETWORK_ERROR') notifications.show({ color: 'orange', position: 'top-center', message: 'Ingen nettforbindelse. Endringene er lagret på telefonen – prøv igjen når du har nett.' });
  else if (r.outcome === 'AUTH_ERROR') notifyError(new Error('Innloggingen er utløpt. Logg inn på nytt (endringene er lagret på telefonen).'));
  else notifyError(new Error(r.message ?? 'Synk feilet'));
}

/** «Sendt: 5 avvik og 20 sjekkpunkter» / «Hentet: …» / «Bilder: 3 opp, 4 ned» (bilder telles via opp-/nedlasting). */
export function syncSummary(r: { pushedBy?: Record<string, number>; pulledBy?: Record<string, number>; uploads: number; downloads: number; pushed: number; pulled: number }) {
  const noFiles = (m?: Record<string, number>) => Object.fromEntries(Object.entries(m ?? {}).filter(([t]) => t !== 'attachments'));
  const sent = describeCounts(noFiles(r.pushedBy)) || (r.pushedBy ? '' : r.pushed ? `${r.pushed} endringer` : '');
  const got = describeCounts(noFiles(r.pulledBy)) || (r.pulledBy ? '' : r.pulled ? `${r.pulled} endringer` : '');
  return [
    sent && `Sendt: ${sent}`,
    got && `Hentet: ${got}`,
    (r.uploads || r.downloads) && `Bilder: ${[r.uploads && `${r.uploads} opp`, r.downloads && `${r.downloads} ned`].filter(Boolean).join(', ')}`,
  ].filter(Boolean) as string[];
}
