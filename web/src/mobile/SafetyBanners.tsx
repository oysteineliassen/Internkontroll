import { Button, CloseButton, Group, Text } from '@mantine/core';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { localDataLost, useSyncState } from '../offline/sync';
import { fmtDateTime } from '../lib/labels';
import { usePending } from './data';

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
let deferred: InstallEvent | null = null;
const subs = new Set<() => void>();
// Chrome på Android sender dette når appen kan installeres (ikke når den allerede er installert)
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e as InstallEvent; subs.forEach((f) => f()); });
window.addEventListener('appinstalled', () => { deferred = null; subs.forEach((f) => f()); });

const standalone = () => window.matchMedia?.('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent);

function Bar({ bg, border, color, children, action, onClose }: { bg: string; border: string; color: string; children: React.ReactNode; action?: React.ReactNode; onClose?: () => void }) {
  return (
    <Group px={12} py={8} gap={8} wrap="nowrap" style={{ background: bg, borderBottom: `1px solid ${border}` }}>
      <Text size="sm" c={color} style={{ flex: 1 }}>{children}</Text>
      {action}
      {onClose && <CloseButton size="sm" onClick={onClose} aria-label="Skjul" />}
    </Group>
  );
}

/**
 * Sikringer på forsiden i appen:
 *  - lokale data ser ut til å være slettet av telefonen/nettleseren → synk nå
 *  - appen er ikke installert (Installer-knapp på Android) eller varig lagring er ikke på
 */
export function SafetyBanners({ userId }: { userId: string }) {
  const nav = useNavigate();
  const [lost, setLost] = useState(false);
  const [persisted, setPersisted] = useState<boolean | null>(null);
  const [, force] = useState(0);
  const [hidden, setHidden] = useState(() => { try { return sessionStorage.getItem('m.installHidden') === '1'; } catch { return false; } });
  const sync = useSyncState();
  // Sjekkes på nytt etter hver synk, så meldingen forsvinner når dataene er hentet igjen
  useEffect(() => {
    if (sync.running) return;
    void localDataLost(userId).then(setLost);
    void navigator.storage?.persisted?.().then(setPersisted).catch(() => setPersisted(null));
  }, [userId, sync.running, sync.last]);
  useEffect(() => {
    const f = () => force((n) => n + 1);
    subs.add(f);
    return () => { subs.delete(f); };
  }, [userId]);
  const pending = usePending();
  const [online, setOnline] = useState(() => navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true); const off = () => setOnline(false);
    window.addEventListener('online', on); window.addEventListener('offline', off);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); };
  }, []);
  const unsent = (pending?.changes ?? 0) + (pending?.uploads ?? 0);
  const hide = () => { setHidden(true); try { sessionStorage.setItem('m.installHidden', '1'); } catch { /* privat modus */ } };
  return (
    <>
      {lost && (
        <Bar bg="#FDECEC" border="#f3b4b4" color="#7a1010" action={<Button size="xs" color="red" onClick={() => nav('/m/synk')}>Synk nå</Button>}>
          <b>Dataene på telefonen ser ut til å være slettet</b> (av telefonen eller nettleseren). Synk for å hente kontrollene igjen.
        </Bar>
      )}
      {unsent > 0 && (!online || sync.authProblem) && (
        <Bar bg="#FFF6E5" border="#F0C36D" color="#5a3d00">
          <b>{unsent} {unsent === 1 ? 'endring er' : 'endringer er'} bare lagret på telefonen</b>
          {!online ? ' – du er uten nett. Sendes automatisk når nettet er tilbake.' : ' – logg inn på nytt for å sende.'}
          {pending?.lastOk ? ` Sist sendt ${fmtDateTime(pending.lastOk.finishedAt)}.` : ''}
        </Bar>
      )}
      {!hidden && !standalone() && (
        <Bar bg="#E8F0FE" border="#b6cdf7" color="#173a7a" onClose={hide}
          action={deferred ? <Button size="xs" onClick={async () => { await deferred!.prompt(); deferred = null; force((n) => n + 1); }}>Installer</Button> : undefined}>
          <b>Installer appen</b> for at data skal ligge trygt på telefonen{deferred ? '.' : isIos() ? ': Del → «Legg til på Hjem-skjerm».' : ': menyen ⋮ → «Installer app».'}
        </Bar>
      )}
      {!hidden && standalone() && persisted === false && (
        <Bar bg="#FFF6E5" border="#F0C36D" color="#5a3d00" onClose={hide}>
          <b>Varig lagring er ikke bekreftet.</b> Synk ofte, og ikke tøm nettleserdata før alt er sendt.
        </Bar>
      )}
    </>
  );
}
