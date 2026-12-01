import { Alert, Badge, Box, Button, Group, Stack, Text } from '@mantine/core';
import { IconRefresh } from '@tabler/icons-react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { fmtDateTime } from '../lib/labels';
import { localDb, SYNC_TABLES } from '../offline/localdb';
import { retryFailedUploads } from '../offline/repo';
import { useSyncState } from '../offline/sync';
import { useSyncAction } from './useSync';
import { syncSummary } from './util';
import { usePending } from './data';
import { DarkHeader, Screen } from './ui';

const OUTCOME: Record<string, [string, string]> = {
  OK: ['OK', 'green'], PARTIAL: ['Delvis', 'orange'], NETWORK_ERROR: ['Uten nett', 'gray'], AUTH_ERROR: ['Innlogging', 'red'], FAILED: ['Feilet', 'red'],
};

/** Synkstatus: hva som venter, siste runder, feil og konflikter. */
export function SyncPage() {
  const nav = useNavigate();
  const pending = usePending();
  const sync = useSyncState();
  const runSync = useSyncAction();
  const runs = useLiveQuery(() => localDb().runs.orderBy('id').reverse().limit(10).toArray(), []) ?? [];
  const conflicts = useLiveQuery(() => localDb().conflicts.orderBy('id').reverse().limit(10).toArray(), []) ?? [];
  const rowErrors = useLiveQuery(async () => {
    const out: { table: string; id: string; err: string }[] = [];
    for (const t of SYNC_TABLES) for (const r of await localDb().t(t.name).where('_dirty').equals(1).toArray()) if (r._err) out.push({ table: t.name, id: r.id, err: r._err });
    return out;
  }, []) ?? [];
  const [storage, setStorage] = useState<{ usage: number; quota: number; persisted: boolean } | null>(null);
  useEffect(() => {
    (async () => {
      const est = await navigator.storage?.estimate?.();
      const persisted = (await navigator.storage?.persisted?.()) ?? false;
      if (est) setStorage({ usage: est.usage ?? 0, quota: est.quota ?? 0, persisted });
    })();
  }, [runs.length]);

  return (
    <Screen top={<DarkHeader title="Synkstatus" onBack={() => nav(-1)} />}>
      <Stack p={12}>
        <Box p={12} bg="white" style={{ borderRadius: 12 }}>
          <Text>{pending?.changes ?? 0} endringer venter</Text>
          <Text>{pending?.uploads ?? 0} bilder venter på opplasting</Text>
          {(pending?.downloads ?? 0) > 0 && <Text size="sm" c="dimmed">{pending?.downloads} bilder ligger bare på serveren (lastes ned ved behov – kun egne kontroller, avvik og ordre hentes automatisk)</Text>}
          <Text size="sm" c="dimmed" mt={4}>Sist synkronisert: {pending?.lastOk ? fmtDateTime(pending.lastOk.finishedAt) : 'aldri'}</Text>
          <Button mt="sm" color="dark" fullWidth leftSection={<IconRefresh size={16} />} loading={sync.running} onClick={() => void runSync()}>Synkroniser nå</Button>
          {(pending?.failed ?? 0) > 0 && (
            <Alert color="red" mt="sm" p="xs">
              {pending?.failed} bilde(r) kunne ikke lastes opp.
              <Button size="xs" variant="white" ml="xs" onClick={() => retryFailedUploads()}>Prøv igjen</Button>
            </Alert>
          )}
        </Box>
        {storage && (
          <Box p={12} bg="white" style={{ borderRadius: 12 }}>
            <Text size="sm">Lagring på telefonen: {(storage.usage / 1e6).toFixed(1)} MB{storage.quota ? ` av ${(storage.quota / 1e9).toFixed(1)} GB` : ''}</Text>
            <Text size="xs" c={storage.persisted ? 'green' : 'orange'}>
              {storage.persisted ? 'Varig lagring er slått på.' : 'Varig lagring er ikke bekreftet. Legg appen på hjemskjermen, og ikke slett nettleserdata før alt er synket.'}
            </Text>
          </Box>
        )}
        {rowErrors.length > 0 && (
          <Box p={12} bg="white" style={{ borderRadius: 12 }}>
            <Text fw={600}>Avvist av serveren</Text>
            {rowErrors.map((e) => <Text key={e.id} size="sm">{e.table}: {e.err}</Text>)}
          </Box>
        )}
        <Box p={12} bg="white" style={{ borderRadius: 12 }}>
          <Text fw={600} mb={4}>Siste synkroniseringer</Text>
          {runs.map((r) => (
            <Group key={r.id} gap={8} wrap="nowrap" py={4} align="flex-start">
              <Badge size="sm" color={OUTCOME[r.outcome]?.[1]}>{OUTCOME[r.outcome]?.[0] ?? r.outcome}</Badge>
              <div style={{ minWidth: 0 }}>
                <Text size="xs" fw={600}>{fmtDateTime(r.finishedAt)}{r.message ? ` · ${r.message}` : ''}</Text>
                <Text size="xs" c="dimmed" style={{ whiteSpace: 'pre-line' }}>{syncSummary(r).join('\n') || 'Ingenting nytt'}</Text>
              </div>
            </Group>
          ))}
          {runs.length === 0 && <Text size="sm" c="dimmed">Ingen ennå</Text>}
        </Box>
        {conflicts.length > 0 && (
          <Box p={12} bg="white" style={{ borderRadius: 12 }}>
            <Group justify="space-between" mb={4}><Text fw={600}>Konflikter (siste)</Text>
              <Button size="xs" variant="light" color="orange" onClick={() => nav('/m/konflikter')}>Se gjennom</Button></Group>
            {conflicts.map((c) => <Text key={c.id} size="xs">{fmtDateTime(c.at)} · {c.table} · {c.resolution === 'SERVER_WON' ? 'serverens versjon beholdt' : 'din versjon beholdt'}</Text>)}
          </Box>
        )}
      </Stack>
    </Screen>
  );
}
