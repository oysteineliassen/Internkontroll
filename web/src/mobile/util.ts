import { notifications } from '@mantine/notifications';
import type { SyncReport } from '../offline/engine';

export function notifyError(e: unknown) {
  notifications.show({ color: 'red', message: e instanceof Error ? e.message : String(e), position: 'top-center' });
}
export function notifyOk(message: string) {
  notifications.show({ color: 'green', message, position: 'top-center', autoClose: 2500 });
}

/** Kort melding etter synk. */
export function notifySync(r: SyncReport) {
  const parts = [r.pushed && `${r.pushed} sendt`, r.pulled && `${r.pulled} hentet`, r.uploads && `${r.uploads} bilder opp`, r.downloads && `${r.downloads} bilder ned`].filter(Boolean);
  if (r.outcome === 'OK') notifyOk(`Synkronisert${parts.length ? `: ${parts.join(', ')}` : ''}`);
  else if (r.outcome === 'PARTIAL') notifications.show({ color: 'orange', position: 'top-center', message: `Synket, men noe feilet (se Synkstatus). ${parts.join(', ')}` });
  else if (r.outcome === 'NETWORK_ERROR') notifications.show({ color: 'orange', position: 'top-center', message: 'Ingen nettforbindelse. Endringene er lagret på telefonen – prøv igjen når du har nett.' });
  else if (r.outcome === 'AUTH_ERROR') notifyError(new Error('Innloggingen er utløpt. Logg inn på nytt (endringene er lagret på telefonen).'));
  else notifyError(new Error(r.message ?? 'Synk feilet'));
}
