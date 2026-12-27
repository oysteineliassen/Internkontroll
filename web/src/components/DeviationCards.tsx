import { Badge, Box, Button, Group, Image, Paper, SimpleGrid, Text, UnstyledButton } from '@mantine/core';
import { IconCheck, IconMapPin, IconPhotoOff } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { categoryInfo, devNumber, fmtDate, isOverdue } from '../lib/labels';
import { useSignedUrls } from '../lib/photos';
import { q } from '../lib/queries';
import { supabase } from '../lib/supabase';
import { useDeviationHover } from './DeviationHover';
import type { Attachment, DeviationWithPlace } from '../lib/types';

const PAGE = 48;

/** Første bilde per avvik: bilde på avviket, ellers bilde på sjekkpunktet avviket kom fra (som i rapporten). */
function useFirstPhotos(rows: DeviationWithPlace[]) {
  const devIds = rows.map((d) => d.id);
  const resIds = rows.map((d) => d.inspection_result_id).filter((x): x is string => !!x);
  return useQuery({
    queryKey: ['avvik-forsidebilder', devIds, resIds],
    enabled: rows.length > 0,
    queryFn: async () => {
      const [onDev, onRes] = await Promise.all([
        q<Attachment[]>(supabase.from('attachments').select('*').in('deviation_id', devIds).like('mime_type', 'image/%').is('deleted_at', null).order('created_at')),
        resIds.length ? q<Attachment[]>(supabase.from('attachments').select('*').in('inspection_result_id', resIds).like('mime_type', 'image/%').is('deleted_at', null).order('created_at')) : Promise.resolve([]),
      ]);
      const out: Record<string, Attachment> = {};
      for (const d of rows) {
        const a = onDev.find((x) => x.deviation_id === d.id) ?? onRes.find((x) => d.inspection_result_id && x.inspection_result_id === d.inspection_result_id);
        if (a) out[d.id] = a;
      }
      return out;
    },
  });
}

/** Avvik som bildekort (grad, nummer, tittel, sted og frist). */
/** Ett klikk velger kortet, dobbeltklikk åpner avviket. */
export function DeviationCards({ rows, selected, onToggle, onOpen, empty = 'Ingen avvik med valgte filtre' }: {
  empty?: string;
  rows: DeviationWithPlace[]; selected: string[]; onToggle: (id: string) => void; onOpen: (id: string) => void;
}) {
  const [count, setCount] = useState(PAGE);
  const shown = rows.slice(0, count);
  const hover = useDeviationHover('Klikk for å velge · dobbeltklikk for å åpne');
  const photos = useFirstPhotos(shown);
  const urls = useSignedUrls(photos.data ? Object.values(photos.data) : undefined);
  if (rows.length === 0) return <Text c="dimmed" ta="center" py="xl">{empty}</Text>;
  return (
    <>
      {hover.layer}
      <SimpleGrid cols={{ base: 1, xs: 2, md: 3, xl: 4 }} spacing="sm">
        {shown.map((d) => {
          const c = categoryInfo(d);
          const a = photos.data?.[d.id];
          const url = a ? urls.data?.[a.storage_path] : undefined;
          const overdue = isOverdue(d);
          const place = [d.installations?.buildings?.name, d.location].filter(Boolean).join(' · ') || d.installations?.name;
          return (
            <UnstyledButton key={d.id} onClick={() => onToggle(d.id)} onDoubleClick={() => onOpen(d.id)} {...hover.bind(d)}
              aria-pressed={selected.includes(d.id)} style={{ userSelect: 'none' }}>
              <Paper withBorder radius="md" style={{ overflow: 'hidden', height: '100%', position: 'relative',
                outline: selected.includes(d.id) ? '3px solid var(--mantine-color-blue-6)' : undefined, outlineOffset: -1,
                background: selected.includes(d.id) ? 'var(--mantine-color-blue-0)' : undefined }}>
                {selected.includes(d.id) && <Box pos="absolute" top={8} right={8} style={{ zIndex: 1, background: 'var(--mantine-color-blue-6)', borderRadius: 12, width: 24, height: 24, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><IconCheck size={16} color="white" /></Box>}
                {url
                  ? <Image src={url} h={140} fit="cover" alt={d.title} />
                  : <Box h={140} bg="gray.1" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    {photos.isLoading ? null : <Group gap={4} c="dimmed"><IconPhotoOff size={16} /><Text size="xs">Ingen bilde</Text></Group>}
                  </Box>}
                <Box p="sm">
                  <Group gap={6}>
                    <Badge size="sm" radius="sm" variant="light" color={c.color}>{c.label}</Badge>
                    {d.status === 'utbedret' && <Badge size="sm" radius="sm" variant="light" color="green">Utbedret</Badge>}
                  </Group>
                  <Text fw={600} size="sm" mt={6} lineClamp={2}>{devNumber(d)} {d.title}</Text>
                  {place && <Group gap={3} wrap="nowrap" mt={2}><IconMapPin size={13} color="#868E96" /><Text size="xs" c="dimmed" truncate>{place}</Text></Group>}
                  <Text size="xs" mt={2} c={overdue ? 'red.7' : 'dimmed'} fw={overdue ? 600 : 400}>
                    {d.status !== 'apen' ? `Utbedret ${fmtDate(d.closed_at)}` : d.due_date ? `Frist ${fmtDate(d.due_date)}${overdue ? ' – passert' : ''}` : 'Ingen frist'}
                  </Text>
                </Box>
              </Paper>
            </UnstyledButton>
          );
        })}
      </SimpleGrid>
      {rows.length > count && (
        <Group justify="center" mt="md"><Button variant="default" onClick={() => setCount((n) => n + PAGE)}>Vis flere ({rows.length - count} til)</Button></Group>
      )}
    </>
  );
}
