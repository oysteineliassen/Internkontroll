import { Alert, Anchor, Badge, Button, Card, Group, Loader, Stack, Table, Text, Title } from '@mantine/core';
import { IconFileTypePdf } from '@tabler/icons-react';
import { useState } from 'react';
import { downloadInspectionReport } from '../lib/report/generate';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { PageHeader, PhotoGrid, StatusBadge, notifyError } from '../components/Ui';
import { updateRow } from '../lib/db';
import { RESULTS, devNumber, fmtDateTime } from '../lib/labels';
import { PLACE_SELECT, placeLabel, profileName, q, useProfiles } from '../lib/queries';
import { supabase } from '../lib/supabase';
import type { Attachment, Deviation, Inspection, InspectionResult, InstallationWithPlace } from '../lib/types';

export function InspectionPage() {
  const { id = '' } = useParams();
  const qc = useQueryClient();
  const profiles = useProfiles();
  const [making, setMaking] = useState(false);
  const insp = useQuery({
    queryKey: ['inspection', id],
    queryFn: () => q<Inspection & { installations: InstallationWithPlace }>(supabase.from('inspections').select(`*, installations(${PLACE_SELECT})`).eq('id', id).single()),
  });
  const results = useQuery({
    queryKey: ['inspection_results', id],
    queryFn: () => q<InspectionResult[]>(supabase.from('inspection_results').select('*').eq('inspection_id', id).is('deleted_at', null).order('sort_order')),
  });
  const deviations = useQuery({
    queryKey: ['deviations', 'inspection', id],
    queryFn: () => q<Deviation[]>(supabase.from('deviations').select('*').eq('inspection_id', id).is('deleted_at', null)),
  });
  const photos = useQuery({
    queryKey: ['inspection_photos', id],
    enabled: results.isSuccess,
    queryFn: async () => {
      const ids = (results.data ?? []).map((r) => r.id);
      return ids.length ? q<Attachment[]>(supabase.from('attachments').select('*').in('inspection_result_id', ids).is('deleted_at', null)) : [];
    },
  });

  if (insp.isLoading || results.isLoading) return <Loader />;
  const k = insp.data;
  if (!k) return <Text c="red">Fant ikke kontrollen</Text>;
  const rs = results.data ?? [];
  const counts = { ok: 0, avvik: 0, ia: 0, none: 0 };
  rs.forEach((r) => { counts[r.result ?? 'none']++; });
  let lastSection: string | null = null;

  async function toggleStatus() {
    try {
      await updateRow('inspections', id, k!.status === 'fullfort'
        ? { status: 'utkast', completed_at: null }
        : { status: 'fullfort', completed_at: new Date().toISOString() });
      qc.invalidateQueries({ queryKey: ['inspection', id] });
      qc.invalidateQueries({ queryKey: ['inspections'] });
    } catch (e) { notifyError(e); }
  }

  return (
    <>
      <PageHeader title={k.title ?? 'Kontroll'}
        crumbs={[{ label: 'Kunder', to: '/kunder' }, { label: placeLabel(k.installations), to: `/anlegg/${k.installation_id}` }]}
        subtitle={`Utført av ${profileName(profiles.data, k.performed_by)} · startet ${fmtDateTime(k.started_at)}${k.completed_at ? ` · fullført ${fmtDateTime(k.completed_at)}` : ''}`}
        actions={<>
          {k.status === 'fullfort' ? <Badge color="green">Fullført</Badge> : <Badge color="gray">Utkast</Badge>}
          <Button variant="default" size="xs" onClick={toggleStatus}>{k.status === 'fullfort' ? 'Gjenåpne' : 'Marker fullført'}</Button>
          <Button size="xs" leftSection={<IconFileTypePdf size={14} />} loading={making}
            onClick={async () => { setMaking(true); try { await downloadInspectionReport(id); } catch (e) { notifyError(e); } finally { setMaking(false); } }}>
            Last ned rapport (PDF)
          </Button>
        </>} />
      <Group mb="md">
        <Badge color="green" variant="light">OK: {counts.ok}</Badge>
        <Badge color="red" variant="light">Avvik: {counts.avvik}</Badge>
        <Badge color="gray" variant="light">IA: {counts.ia}</Badge>
        {counts.none > 0 && <Badge color="yellow" variant="light">Ubesvart: {counts.none}</Badge>}
      </Group>
      {k.summary && <Alert mb="md" title="Oppsummering">{k.summary}</Alert>}
      <Card withBorder p={0} mb="md">
        <Table.ScrollContainer minWidth={700}>
          <Table>
            <Table.Thead><Table.Tr><Table.Th>Sjekkpunkt</Table.Th><Table.Th w={90}>Resultat</Table.Th><Table.Th w={130}>Måling</Table.Th><Table.Th>Kommentar</Table.Th></Table.Tr></Table.Thead>
            <Table.Tbody>
              {rs.map((r) => {
                const header = r.section && r.section !== lastSection ? r.section : null;
                lastSection = r.section;
                const pics = (photos.data ?? []).filter((p) => p.inspection_result_id === r.id);
                const measured = r.measurement_type === 'number' ? (r.measured_value != null ? `${r.measured_value} ${r.measurement_unit ?? ''}` : '–') : (r.measured_text ?? '–');
                return [
                  header && <Table.Tr key={`s-${r.id}`}><Table.Td colSpan={4}><Text fw={600} c="blue.7">{header}</Text></Table.Td></Table.Tr>,
                  <Table.Tr key={r.id}>
                    <Table.Td>
                      <Text size="sm">{r.item_text}</Text>
                      {r.regulation_ref && <Text size="xs" c="dimmed">{r.regulation_ref}</Text>}
                      {pics.length > 0 && <div style={{ marginTop: 6 }}><PhotoGrid photos={pics} /></div>}
                    </Table.Td>
                    <Table.Td>{r.result ? <Badge color={RESULTS[r.result].color}>{RESULTS[r.result].label}</Badge> : <Text size="sm" c="dimmed">–</Text>}</Table.Td>
                    <Table.Td><Text size="sm">{r.measurement_type === 'none' ? '' : measured}</Text></Table.Td>
                    <Table.Td><Text size="sm">{r.comment ?? ''}</Text></Table.Td>
                  </Table.Tr>,
                ];
              })}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
      </Card>
      <Card withBorder>
        <Title order={4} mb="xs">Avvik fra kontrollen</Title>
        <Stack gap={4}>
          {(deviations.data ?? []).map((d) => (
            <Group key={d.id} gap="xs">
              <Anchor component={Link} to={`/avvik/${d.id}`}>{devNumber(d)} {d.title}</Anchor> <StatusBadge status={d.status} />
            </Group>
          ))}
          {(deviations.data ?? []).length === 0 && <Text c="dimmed" size="sm">Ingen avvik</Text>}
        </Stack>
      </Card>
    </>
  );
}
