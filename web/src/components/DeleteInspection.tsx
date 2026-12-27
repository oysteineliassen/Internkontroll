import { Button, Group, Loader, Modal, Radio, Stack, Text } from '@mantine/core';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { softDelete } from '../lib/db';
import { q } from '../lib/queries';
import { supabase } from '../lib/supabase';
import type { Deviation } from '../lib/types';
import { notifyError, notifyOk } from './Ui';

/** «Slette kontrollen?»: har kontrollen avvik, må brukeren velge om de skal beholdes eller slettes. */
export function DeleteInspectionModal({ id, opened, onClose, onDeleted }: { id: string; opened: boolean; onClose: () => void; onDeleted: () => void }) {
  const [what, setWhat] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (opened) setWhat(null); }, [opened]);
  // Hentes på nytt hver gang vinduet åpnes: teknikeren kan ha sendt inn flere avvik
  const devs = useQuery({
    queryKey: ['slett_kontroll', id], enabled: opened, staleTime: 0, gcTime: 0,
    queryFn: () => q<Pick<Deviation, 'id' | 'status' | 'work_order_id'>[]>(
      supabase.from('deviations').select('id, status, work_order_id').eq('inspection_id', id).is('deleted_at', null)),
  });
  const list = devs.data ?? [];
  const n = list.length;
  const openCount = list.filter((d) => d.status === 'apen').length;
  const ordered = list.filter((d) => d.work_order_id).length;
  async function remove() {
    setBusy(true);
    try {
      // Avvikene først: stopper det underveis, står kontrollen igjen og det kan prøves på nytt
      if (what === 'slett') for (const d of list) await softDelete('deviations', d.id);
      await softDelete('inspections', id);
      notifyOk(what === 'slett' ? `Kontrollen og ${n} avvik er slettet` : n ? 'Kontrollen er slettet. Avvikene er beholdt.' : 'Kontrollen er slettet');
      onClose(); onDeleted();
    } catch (e) { notifyError(e); void devs.refetch(); } finally { setBusy(false); }
  }
  return (
    <Modal opened={opened} onClose={onClose} title="Slette kontrollen?" centered>
      <Stack gap="sm">
        <Text size="sm">Kontrollen forsvinner for alle brukere, også i appen ved neste synk.</Text>
        {devs.isPending && <Group gap="xs"><Loader size="xs" /><Text size="sm" c="dimmed">Sjekker om kontrollen har avvik …</Text></Group>}
        {devs.isError && <Text size="sm" c="red.8">Fikk ikke sjekket om kontrollen har avvik. Lukk vinduet og prøv igjen.</Text>}
        {n > 0 && (
          <Radio.Group value={what} onChange={setWhat} label={`Kontrollen har ${n} avvik${openCount ? `, ${openCount === n ? (n === 1 ? 'og det er åpent' : 'alle er åpne') : `${openCount} er åpne`}` : ''}. Hva skal skje med ${n === 1 ? 'det' : 'dem'}?`}>
            <Stack gap="xs" mt="xs">
              <Radio value="behold" label={n === 1 ? 'Behold avviket' : 'Behold avvikene'} description="Blir liggende på anlegget og under «Avvik»." />
              <Radio value="slett" label={n === 1 ? 'Slett avviket også' : 'Slett avvikene også'}
                description={ordered ? `${ordered} ligger i en ordre og forsvinner derfra.` : undefined} />
            </Stack>
          </Radio.Group>
        )}
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>Avbryt</Button>
          <Button color="red" loading={busy} disabled={!devs.isSuccess || (n > 0 && !what)} onClick={remove}>Slett</Button>
        </Group>
      </Stack>
    </Modal>
  );
}
