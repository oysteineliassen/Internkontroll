import { Box, Button, Group, Text, UnstyledButton } from '@mantine/core';
import { IconAlertCircle, IconCheck, IconChevronRight, IconCircleCheck, IconMapPin } from '@tabler/icons-react';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { categoryInfo, categoryOf, controlNumber, fmtDate } from '../lib/labels';
import type { PreviousDeviation } from '../lib/previousDeviations';
import type { Deviation } from '../lib/types';
import { deleteActionDraft } from '../offline/drafts';
import { confirmStillOpen, type Local, registerAction, undoStillOpen } from '../offline/repo';
import { useCard, usePhotos, usePreviousDeviations } from './data';
import { ActionModal } from './Deviation';
import { C, DarkHeader, Empty, Screen, Thumb } from './ui';
import { notifyError, notifyOk } from './util';

const GRADE_COLOR: Record<string, string> = { '3': C.avvik, '2': '#E8590C', '1': '#B08900', observasjon: C.obs, anbefaling: C.anb };

/** Linje øverst i sjekklisten: hvor mange avvik fra før som er gått gjennom. Gul til alle er besvart. */
export function PreviousBanner({ list, onOpen }: { list: PreviousDeviation<Local<Deviation>>[]; onOpen: () => void }) {
  if (!list.length) return null;
  const done = list.filter((x) => x.answer).length;
  const all = done === list.length;
  const color = all ? undefined : '#5a3d00';
  return (
    <UnstyledButton onClick={onOpen} m={12} mb={0} p={12} style={{ display: 'flex', alignItems: 'center', gap: 10, width: 'calc(100% - 24px)', borderRadius: 10,
      background: all ? 'white' : '#FFF6E5', border: `1px solid ${all ? C.line : '#F0C36D'}` }}>
      {all ? <IconCircleCheck size={22} color={C.ok} style={{ flex: 'none' }} /> : <IconAlertCircle size={22} color="#B7791F" style={{ flex: 'none' }} />}
      <Box style={{ flex: 1, minWidth: 0 }}>
        <Text size="sm" fw={700} c={color}>{list.length} avvik fra før</Text>
        <Text size="sm" c={color ?? 'dimmed'}>{all ? 'Alle er gått gjennom' : done ? `${done} av ${list.length} er gått gjennom` : 'Er de fortsatt åpne, eller utbedret?'}</Text>
      </Box>
      <IconChevronRight size={18} color="#868E96" style={{ flex: 'none' }} />
    </UnstyledButton>
  );
}

/** Åpne avvik fra før på anlegget: «Fortsatt åpent» eller «Utbedret» på hvert av dem. */
export function PreviousDeviationsPage() {
  const { id = '' } = useParams();
  const nav = useNavigate();
  const card = useCard(id);
  const list = usePreviousDeviations(id);
  const [closing, setClosing] = useState<Local<Deviation> | null>(null);
  if (card === undefined || list === undefined) return null;
  if (card === null) return <Screen top={<DarkHeader title="Avvik fra før" onBack={() => nav(-1)} />}><Empty>Fant ikke kontrollen</Empty></Screen>;
  const k = card.inspection;
  const locked = k.status === 'fullfort';
  const done = list.filter((x) => x.answer).length;
  const run = (p: Promise<unknown>) => void p.catch(notifyError);

  return (
    <Screen scrollKey={`fra-for-${id}`} top={<DarkHeader title="Avvik fra før" onBack={() => nav(-1)} />}>
      <Box px={16} pt={14} pb={6}>
        <Text size="sm" fw={600}>{[card.building?.name, card.installation?.name].filter(Boolean).join(' · ')}</Text>
        <Text size="sm" c="dimmed">{locked ? `Kontroll ${controlNumber(k)} er fullført.` : `${done} av ${list.length} er gått gjennom.`}</Text>
      </Box>
      {list.length === 0 && <Empty>Ingen åpne avvik fra før</Empty>}
      {list.map((x) => (
        <PreviousCard key={x.deviation.id} x={x} locked={locked} onOpen={() => nav(`/m/avvik/${x.deviation.id}`)}
          onStillOpen={() => run(x.answer === 'apen' && x.actionId ? undoStillOpen(x.actionId) : confirmStillOpen(x.deviation, k))}
          onFixed={() => setClosing(x.deviation)} />
      ))}
      <Box h={24} />
      {closing && (
        <ActionModal deviationId={closing.id} resume={false} opened onClose={() => setClosing(null)} status={closing.status} initial="utbedret"
          onSave={(comment, status, photos) => registerAction(closing, comment, status, photos, k.id).then(() => deleteActionDraft(closing.id))
            .then(() => { setClosing(null); notifyOk(status === 'utbedret' ? 'Avviket er satt til utbedret' : 'Utbedringen er registrert'); }).catch(notifyError)} />
      )}
    </Screen>
  );
}

function PreviousCard({ x, locked, onOpen, onStillOpen, onFixed }: {
  x: PreviousDeviation<Local<Deviation>>; locked: boolean; onOpen: () => void; onStillOpen: () => void; onFixed: () => void;
}) {
  const d = x.deviation;
  const photo = (usePhotos('deviation_id', d.id) ?? []).find((a) => a.mime_type.startsWith('image/'));
  const color = GRADE_COLOR[categoryOf(d)] ?? '#8D99AE';
  const choice = (on: boolean, tint: string) => (on
    ? { variant: 'filled' as const, color: tint, leftSection: <IconCheck size={16} /> }
    : { variant: 'default' as const });
  return (
    <Box mx={12} mb={10} bg="white" style={{ borderRadius: 12, borderLeft: `4px solid ${color}`, overflow: 'hidden' }}>
      <UnstyledButton onClick={onOpen} p={12} pb={10} w="100%" aria-label={`Åpne avvik ${d.title}`}>
        <Group gap={12} wrap="nowrap" align="flex-start">
          <Box style={{ flex: 1, minWidth: 0 }}>
            <Text size="xs"><Text span size="xs" fw={700} c={color}>{categoryInfo(d).label}</Text><Text span size="xs" c="dimmed">{`  ${[d.number != null && `Nr. ${d.number}`, fmtDate(d.created_at)].filter(Boolean).join(' · ')}`}</Text></Text>
            <Text fw={700} lh={1.3} mt={2} lineClamp={3}>{d.title}</Text>
            {d.location && <Group gap={4} mt={4} wrap="nowrap"><IconMapPin size={14} color="#5F6B7A" style={{ flex: 'none' }} /><Text size="sm" lineClamp={2}>{d.location}</Text></Group>}
            {d.action_text && <Text size="sm" c="dimmed" mt={4} lineClamp={2}>Tiltak: {d.action_text}</Text>}
          </Box>
          {photo && <Thumb attachmentId={photo.id} size={72} />}
        </Group>
      </UnstyledButton>
      <Group grow gap={8} px={12} pb={12}>
        <Button {...choice(x.answer === 'apen', C.header)} disabled={locked && x.answer !== 'apen'} px={8} onClick={() => !locked && onStillOpen()}>Fortsatt åpent</Button>
        <Button {...choice(x.answer === 'utbedret', C.ok)} disabled={locked && x.answer !== 'utbedret'} px={8} onClick={() => !locked && x.answer !== 'utbedret' && onFixed()}>Utbedret</Button>
      </Group>
    </Box>
  );
}
