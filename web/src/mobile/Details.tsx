import { Box, Button, Image, Stack, Text, Textarea, TextInput } from '@mantine/core';
import { IconCamera, IconChevronRight } from '@tabler/icons-react';
import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { controlNumber, disciplineLabel, fmtDate, plannedLabel } from '../lib/labels';
import { addPhoto, saveInspection } from '../offline/repo';
import { useCard } from './data';
import { LeaveDialog, useLeaveGuard } from './LeaveGuard';
import { C, DarkHeader, Row, Screen, useBlobUrl, useFilePicker } from './ui';
import { notifyError, notifyOk } from './util';

/** «Detaljer» (som i Norik): stort forsidebilde, sted, tittel og kommentar, kontaktinfo. */
export function DetailsPage() {
  const { id = '' } = useParams();
  const nav = useNavigate();
  const card = useCard(id);
  const cover = useBlobUrl(card?.coverId);
  const [title, setTitle] = useState('');
  const [summary, setSummary] = useState('');
  const [filled, setFilled] = useState(false);
  useEffect(() => { if (card) { setTitle(card.inspection.title ?? ''); setSummary(card.inspection.summary ?? ''); setFilled(true); } }, [card?.inspection.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const guard = useLeaveGuard(filled && !!card && card.inspection.status !== 'fullfort'
    && (title !== (card.inspection.title ?? '') || summary !== (card.inspection.summary ?? '')));
  const [openCamera, input] = useFilePicker((f) => {
    if (!card?.building) return notifyError(new Error('Kontrollen mangler bygg'));
    addPhoto({ table: 'buildings', id: card.building.id }, f, 'forside').then(() => notifyOk('Forsidebildet er lagret')).catch(notifyError);
  });
  if (!card) return null;
  const i = card.inspection;
  const locked = i.status === 'fullfort';
  const save = () => saveInspection({ ...i, title: title.trim() || null, summary: summary.trim() || null }).then(guard.leave).catch(notifyError);
  const b = card.building;
  const info: [string, string | null | undefined][] = [
    ...((b?.contact_name || b?.contact_phone
      ? [['Kontaktperson (bygg)', b.contact_name], ['Telefon', b.contact_phone], ['E-post', b.contact_email]]
      : [['Kontaktperson', card.customer?.contact_name], ['Telefon', card.customer?.contact_phone], ['E-post', card.customer?.contact_email]]) as [string, string | null | undefined][]),
    ['Planlagt', i.planned_date ? fmtDate(i.planned_date) : i.planned_year ? plannedLabel(i) : null],
    ['Beskjed fra planlegging', i.comment], ['Kontrollnummer', `${controlNumber(i)}${i.number != null ? ` (id ${i.number})` : ''}`],
  ];
  return (
    <Screen top={<DarkHeader title="Detaljer" onBack={guard.back} right={<Button variant="transparent" c="white" disabled={locked} onClick={save}>Lagre</Button>} />}>
      {input}
      <LeaveDialog guard={guard} onSave={save} text="Tittel eller kommentar er endret, men ikke lagret." />
      <Box pos="relative" onClick={openCamera} style={{ aspectRatio: '4 / 3', background: '#E9ECEF', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}>
        {cover ? <Image src={cover} h="100%" w="100%" fit="cover" /> : <Stack align="center" gap={4}><IconCamera size={40} /><Text>Ta forsidebilde av bygget</Text></Stack>}
        <Box pos="absolute" right={10} bottom={10} p={8} bg="white" style={{ borderRadius: '50%', display: 'flex' }}><IconCamera size={20} /></Box>
      </Box>
      <Row onClick={() => nav(`/m/anlegg/${i.installation_id}`)}>
        <Box style={{ flex: 1, minWidth: 0 }}>
          <Text fw={600}>{[card.customer?.name, b?.name].filter(Boolean).join(' / ')}</Text>
          <Text size="xs" c="dimmed">{[disciplineLabel(card.installation?.discipline ?? ''), card.installation?.name, b?.address, [b?.postal_code, b?.city].filter(Boolean).join(' ')].filter(Boolean).join(' · ')}</Text>
        </Box>
        <IconChevronRight size={18} color="#868E96" />
      </Row>
      <Stack p={12} gap="sm">
        <TextInput label="Tittel" disabled={locked} value={title} maxLength={100} onChange={(e) => setTitle(e.currentTarget.value)} description={`${title.length} / 100`} />
        <Textarea label="Kommentar / oppsummering" disabled={locked} autosize minRows={2} value={summary} onChange={(e) => setSummary(e.currentTarget.value)} />
        {info.filter(([, v]) => v).map(([k, v]) => (
          <Box key={k}><Text size="xs" c="dimmed">{k}</Text><Text>{v}</Text></Box>
        ))}
      </Stack>
      <Box h={24} style={{ background: C.page }} />
    </Screen>
  );
}
