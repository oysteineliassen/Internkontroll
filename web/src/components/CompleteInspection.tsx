import { Button, Group, Loader, Modal, Stack, Text } from '@mantine/core';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { completionTimes, hoursPatch, suggestedDay } from '../lib/completion';
import { updateRow } from '../lib/db';
import { controlNumber } from '../lib/labels';
import { qIn } from '../lib/queries';
import { supabase } from '../lib/supabase';
import type { Inspection } from '../lib/types';
import { CompletionDate, validDay } from './CompletionDate';
import { HOURS_LABEL, HoursInput } from './HoursInput';
import { notifyError, notifyOk } from './Ui';

/** «Fullføre kontrollen?» på nettsiden: sier fra om det som mangler, og lar datoen rettes. */
export function CompleteInspectionModal({ k, unanswered, missingTenant, opened, onClose, onDone }: {
  k: Inspection; unanswered: number; missingTenant: number; opened: boolean; onClose: () => void; onDone: () => void;
}) {
  const [day, setDay] = useState(() => suggestedDay(k));
  const [hours, setHours] = useState<number | null>(k.hours_spent ?? null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (opened) { setDay(suggestedDay(k)); setHours(k.hours_spent ?? null); } }, [opened, k.completed_at, k.hours_spent]);
  async function save() {
    setBusy(true);
    try {
      await updateRow('inspections', k.id, { status: 'fullfort', ...completionTimes(k, day), ...hoursPatch(k, hours) });
      onDone(); onClose(); notifyOk('Kontrollen er fullført');
    } catch (e) { notifyError(e); } finally { setBusy(false); }
  }
  return (
    <Modal opened={opened} onClose={onClose} title="Fullføre kontrollen?" centered>
      <Stack gap="sm">
        {unanswered > 0 && <Text c="red.8" size="sm">{unanswered === 1 ? '1 punkt er' : `${unanswered} punkter er`} ikke besvart.</Text>}
        {missingTenant > 0 && <Text c="orange.8" size="sm">{missingTenant === 1 ? '1 avvik mangler' : `${missingTenant} avvik mangler`} leietaker eller fellesareal.</Text>}
        <CompletionDate k={k} day={day} onChange={setDay} />
        <HoursInput {...HOURS_LABEL} value={hours} onChange={setHours} />
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>Avbryt</Button>
          <Button loading={busy} disabled={!validDay(day)} onClick={save}>Fullfør</Button>
        </Group>
      </Stack>
    </Modal>
  );
}

/** Fullfør flere kontroller samtidig. Gjenåpnede beholder datoen sin, resten får dagens dato. */
export function CompleteManyModal({ list, opened, onClose, onDone }: { list: Inspection[]; opened: boolean; onClose: () => void; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const ids = list.map((k) => k.id);
  const open = useQuery({
    queryKey: ['ubesvart', ids], enabled: opened && ids.length > 0, staleTime: 0,
    queryFn: () => qIn<{ id: string; inspection_id: string }>(ids, (part) =>
      supabase.from('inspection_results').select('id, inspection_id').in('inspection_id', part).is('result', null).is('deleted_at', null)),
  });
  const per = new Map<string, number>();
  for (const r of open.data ?? []) per.set(r.inspection_id, (per.get(r.inspection_id) ?? 0) + 1);
  const unfinished = list.filter((k) => per.has(k.id));
  const again = list.filter((k) => k.completed_at).length;
  async function save() {
    setBusy(true);
    try {
      for (const k of list) await updateRow('inspections', k.id, { status: 'fullfort', ...completionTimes(k, null) });
      notifyOk(list.length === 1 ? 'Kontrollen er fullført' : `${list.length} kontroller er fullført`); onClose();
    } catch (e) { notifyError(e); } finally { setBusy(false); onDone(); }
  }
  return (
    <Modal opened={opened} onClose={onClose} title={list.length === 1 ? 'Fullføre kontrollen?' : `Fullføre ${list.length} kontroller?`} centered>
      <Stack gap="sm">
        {open.isLoading && <Group gap="xs"><Loader size="xs" /><Text size="sm" c="dimmed">Sjekker ubesvarte punkter …</Text></Group>}
        {open.isError && <Text size="sm" c="orange.8">Fikk ikke sjekket om det finnes ubesvarte punkter.</Text>}
        {unfinished.length > 0 && (
          <div>
            <Text c="red.8" size="sm">{unfinished.length === 1 ? '1 kontroll har' : `${unfinished.length} kontroller har`} ubesvarte punkter:</Text>
            {unfinished.slice(0, 5).map((k) => <Text key={k.id} size="sm">{controlNumber(k)} {k.title ?? 'Kontroll'}: {per.get(k.id)} ubesvart</Text>)}
            {unfinished.length > 5 && <Text size="sm" c="dimmed">og {unfinished.length - 5} til</Text>}
          </div>
        )}
        <Text size="sm" c="dimmed">
          {again === 0 ? 'Kontrolldatoen blir i dag.' : again === list.length ? 'Kontrolldatoen fra sist beholdes.'
            : `${again} har vært fullført før og beholder datoen sin. Resten får dagens dato.`}
        </Text>
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>Avbryt</Button>
          <Button loading={busy} disabled={open.isLoading} onClick={save}>Fullfør</Button>
        </Group>
      </Stack>
    </Modal>
  );
}
