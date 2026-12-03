import { Box, Button, Group, Modal, Stack, Text, TextInput, UnstyledButton } from '@mantine/core';
import { IconCloudDownload, IconPlus } from '@tabler/icons-react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { PlanMarkerEditor } from '../components/PlanMarkerEditor';
import { PLAN_CAPTION_PREFIX, PLAN_MAX_SIDE } from '../lib/planMarker';
import type { PlanMarker } from '../lib/types';
import { localDb, type AttachmentRow } from '../offline/localdb';
import { addPhoto } from '../offline/repo';
import { C, Thumb, useBlobUrl, useFilePicker } from './ui';
import { notifyError } from './util';

/** Plantegningene til et bygg (lokalt, nyeste først). */
export const usePlans = (buildingId: string | null | undefined) =>
  useLiveQuery(async () => {
    if (!buildingId) return [];
    return ((await localDb().t('attachments').where('building_id').equals(buildingId).toArray()) as AttachmentRow[])
      .filter((a) => a.kind === 'plantegning' && a.deleted_at == null)
      .sort((a, b) => String(a.caption ?? '').localeCompare(String(b.caption ?? ''), 'nb'));
  }, [buildingId]) ?? [];

/** Legg til tegning: navn + ta bilde eller velg fra galleri (lagres på telefonen, lastes opp ved synk). */
export function useAddPlan(buildingId: string | null | undefined, onAdded?: (id: string) => void): [() => void, React.ReactNode] {
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState('');
  const [pick, input] = useFilePicker((f) => {
    if (!buildingId) return;
    addPhoto({ table: 'buildings', id: buildingId }, f, 'plantegning', { caption: name.trim() || 'Plantegning', maxSide: PLAN_MAX_SIDE })
      .then((id) => onAdded?.(id)).catch(notifyError);
  });
  const node = (
    <>
      {input}
      <Modal opened={naming} onClose={() => setNaming(false)} title="Ny tegning" centered zIndex={400}>
        <Stack gap="sm">
          <TextInput label="Navn" placeholder="F.eks. O-plan 1. etg" value={name} onChange={(e) => setName(e.currentTarget.value)} data-autofocus />
          <Text size="xs" c="dimmed">Ta bilde av orienteringsplanen eller tegningen, eller velg et bilde fra galleriet. Tegningen lagres på bygget og kan brukes igjen.</Text>
          <Group justify="flex-end">
            <Button variant="default" onClick={() => setNaming(false)}>Avbryt</Button>
            <Button color="dark" onClick={() => { setNaming(false); pick(); }}>Ta bilde / velg</Button>
          </Group>
        </Stack>
      </Modal>
    </>
  );
  return [() => { setName(''); setNaming(true); }, node];
}

/**
 * «Merk på tegning»: velg tegning (eller legg til ny), merk plassering, lagre.
 * onSaved får markøren og bildene (oversikt + utsnitt) som skal legges på avviket.
 */
export function PlanMarkFlow({ buildingId, opened, initial, onClose, onSaved }: {
  buildingId: string | null | undefined; opened: boolean; initial?: PlanMarker | null;
  onClose: () => void; onSaved: (m: PlanMarker, images: { overview: Blob; detail: Blob }, planName: string) => Promise<void> | void;
}) {
  const plans = usePlans(buildingId);
  const [chosen, setChosen] = useState<AttachmentRow | null>(null);
  const url = useBlobUrl(chosen?.id);
  const [addPlan, addNode] = useAddPlan(buildingId, (id) => {
    void localDb().t('attachments').get(id).then((a) => a && setChosen(a as AttachmentRow));
  });
  const preselected = initial ? plans.find((p) => p.id === initial.attachment_id) : null;
  const current = chosen ?? (opened && preselected ? preselected : null);
  return (
    <>
      {addNode}
      <Modal opened={opened && !current} onClose={onClose} title="Merk på tegning – velg tegning" centered>
        <Stack gap={0}>
          {!buildingId && <Text size="sm" c="dimmed">Fant ikke bygget for avviket.</Text>}
          {plans.map((p) => (
            <UnstyledButton key={p.id} onClick={() => setChosen(p)} py={8} style={{ borderBottom: `1px solid ${C.line}` }}>
              <Group gap={10} wrap="nowrap">
                {p._file === 'REMOTE_ONLY'
                  ? <Box w={56} h={56} style={{ borderRadius: 6, background: '#E9ECEF', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><IconCloudDownload color="#868E96" /></Box>
                  : <Thumb attachmentId={p.id} size={56} />}
                <Box style={{ flex: 1, minWidth: 0 }}>
                  <Text fw={600} truncate>{String(p.caption ?? '') || 'Plantegning'}</Text>
                  {p._file === 'REMOTE_ONLY' && <Text size="xs" c="dimmed">Ikke lastet ned ennå – synkroniser med nett</Text>}
                </Box>
              </Group>
            </UnstyledButton>
          ))}
          {buildingId && plans.length === 0 && <Text size="sm" c="dimmed" mb="sm">Bygget har ingen tegninger ennå.</Text>}
          {buildingId && <Button mt="sm" variant="light" leftSection={<IconPlus size={16} />} onClick={addPlan}>Ny tegning (ta bilde / velg)</Button>}
        </Stack>
      </Modal>
      <PlanMarkerEditor opened={opened && !!current && current._file !== 'REMOTE_ONLY'} title={String(current?.caption ?? '') || 'Plantegning'} imageUrl={url}
        initial={initial && current && initial.attachment_id === current.id ? initial : null}
        onClose={() => { setChosen(null); onClose(); }}
        onSave={async (m, images) => {
          try { await onSaved({ ...m, attachment_id: current!.id }, images, String(current!.caption ?? '') || PLAN_CAPTION_PREFIX); setChosen(null); onClose(); }
          catch (e) { notifyError(e); }
        }} />
    </>
  );
}
