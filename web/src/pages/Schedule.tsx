import { Badge, Button, Card, Group, Loader, SegmentedControl, Table, Text } from '@mantine/core';
import { IconPlus } from '@tabler/icons-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { FormModal, type Field } from '../components/FormModal';
import { ScopeChip } from '../components/ClientTree';
import { PageHeader, confirmDelete } from '../components/Ui';
import { inScope, useScope } from '../lib/scope';
import { useMe } from '../lib/auth';
import { blanksToNull, insertRow, softDelete, updateRow } from '../lib/db';
import { disciplineLabel, dueState, fmtDate } from '../lib/labels';
import { PLACE_SELECT, placeLabel, profileName, q, useInstallationsWithPlace, useProfiles, useTemplates } from '../lib/queries';
import { supabase } from '../lib/supabase';
import type { InstallationWithPlace, ScheduleTask, ScheduleTaskWithPlace } from '../lib/types';

export function useSchedule() {
  return useQuery({
    queryKey: ['schedule'],
    queryFn: () => q<ScheduleTaskWithPlace[]>(
      supabase.from('schedule_tasks').select(`*, installations(${PLACE_SELECT})`).is('deleted_at', null).order('next_due', { nullsFirst: false }),
    ),
  });
}

/** Opprett/rediger årshjuloppgave. fixedInstallation låser anlegget (brukes fra anleggssiden). */
export function ScheduleTaskModal({ task, fixedInstallation, onClose }: {
  task: ScheduleTask | 'new' | null; fixedInstallation?: InstallationWithPlace; onClose: () => void;
}) {
  const { orgId } = useMe();
  const qc = useQueryClient();
  const installations = useInstallationsWithPlace();
  const templates = useTemplates();
  const profiles = useProfiles();
  const editingTask = task && task !== 'new' ? task : null;
  const instId = editingTask?.installation_id ?? fixedInstallation?.id;
  const discipline = (installations.data ?? []).find((x) => x.id === instId)?.discipline ?? fixedInstallation?.discipline;

  const fields: Field[] = [
    ...(fixedInstallation || editingTask ? [] : [{
      key: 'installation_id', label: 'Anlegg', type: 'select' as const, required: true, searchable: true,
      options: (installations.data ?? []).map((x) => ({ value: x.id, label: `${placeLabel(x)} (${disciplineLabel(x.discipline)})` }))
        .sort((a, b) => a.label.localeCompare(b.label, 'nb')),
    }]),
    { key: 'title', label: 'Oppgave', type: 'text', required: true, placeholder: 'F.eks. «Årlig kontroll brannalarm»' },
    { key: 'description', label: 'Beskrivelse', type: 'textarea' },
    { key: 'template_id', label: 'Sjekklistemal', type: 'select', clearable: true,
      options: (templates.data ?? []).filter((t) => !discipline || t.discipline === discipline).map((t) => ({ value: t.id, label: t.name })) },
    { key: 'interval_months', label: 'Intervall (måneder)', type: 'number', required: true, min: 1 },
    { key: 'next_due', label: 'Neste forfall', type: 'date', required: true,
      description: 'Når en kontroll knyttet til oppgaven fullføres, skrives forfallet fram med ett intervall.' },
    { key: 'assigned_to', label: 'Ansvarlig', type: 'select', clearable: true,
      options: (profiles.data ?? []).filter((p) => p.active && p.role !== 'kunde').map((p) => ({ value: p.id, label: p.full_name || p.email || p.id })) },
    { key: 'active', label: 'Aktiv', type: 'checkbox' },
  ];

  const refresh = () => qc.invalidateQueries({ queryKey: ['schedule'] });

  return (
    <FormModal opened={task != null} onClose={onClose} title={editingTask ? 'Rediger oppgave' : 'Ny oppgave i årshjulet'} fields={fields}
      initial={editingTask
        ? { ...editingTask }
        : { installation_id: fixedInstallation?.id ?? null, title: '', interval_months: 12, next_due: null, active: true, template_id: null, assigned_to: null }}
      onSubmit={async (raw) => {
        const v = blanksToNull(raw);
        const values = {
          title: v.title, description: v.description, template_id: v.template_id, interval_months: v.interval_months,
          next_due: v.next_due, assigned_to: v.assigned_to, active: Boolean(v.active),
        };
        if (editingTask) await updateRow('schedule_tasks', editingTask.id, values);
        else await insertRow('schedule_tasks', orgId, { ...values, installation_id: v.installation_id ?? fixedInstallation?.id });
        refresh();
      }} />
  );
}

export function SchedulePage() {
  const schedule = useSchedule();
  const profiles = useProfiles();
  const qc = useQueryClient();
  const { scope } = useScope();
  const [filter, setFilter] = useState('soon');
  const [task, setTask] = useState<ScheduleTask | 'new' | null>(null);

  const rows = useMemo(() => (schedule.data ?? []).filter((t) => inScope(scope, t.installations)).filter((t) => {
    const st = dueState(t.next_due, undefined, 60);
    if (filter === 'overdue') return t.active && st === 'overdue';
    if (filter === 'soon') return t.active && (st === 'overdue' || st === 'soon');
    if (filter === 'inactive') return !t.active;
    return true;
  }), [schedule.data, filter, scope]);

  return (
    <>
      <PageHeader title="Årshjul" subtitle="Gjentakende kontroller og oppgaver per anlegg"
        actions={<><ScopeChip /><Button leftSection={<IconPlus size={16} />} onClick={() => setTask('new')}>Ny oppgave</Button></>} />
      <SegmentedControl mb="md" value={filter} onChange={setFilter}
        data={[{ value: 'soon', label: 'Neste 60 dager' }, { value: 'overdue', label: 'Forfalt' }, { value: 'all', label: 'Alle' }, { value: 'inactive', label: 'Inaktive' }]} />
      {schedule.isLoading ? <Loader /> : (
        <Card withBorder p={0}>
          <Table.ScrollContainer minWidth={800}>
            <Table highlightOnHover>
              <Table.Thead><Table.Tr>
                <Table.Th>Neste forfall</Table.Th><Table.Th>Oppgave</Table.Th><Table.Th>Kunde › bygg › anlegg</Table.Th>
                <Table.Th>Intervall</Table.Th><Table.Th>Sist utført</Table.Th><Table.Th>Ansvarlig</Table.Th><Table.Th />
              </Table.Tr></Table.Thead>
              <Table.Tbody>
                {rows.map((t) => {
                  const st = dueState(t.next_due, undefined, 60);
                  return (
                    <Table.Tr key={t.id}>
                      <Table.Td><Badge color={st === 'overdue' ? 'red' : st === 'soon' ? 'orange' : 'gray'} variant="light">{fmtDate(t.next_due)}</Badge></Table.Td>
                      <Table.Td fw={500} style={{ cursor: 'pointer' }} onClick={() => setTask(t)}>{t.title}</Table.Td>
                      <Table.Td>{t.installations ? <Link to={`/anlegg/${t.installation_id}`}>{placeLabel(t.installations)}</Link> : '–'}</Table.Td>
                      <Table.Td>{t.interval_months} mnd</Table.Td>
                      <Table.Td>{fmtDate(t.last_done_at)}</Table.Td>
                      <Table.Td>{profileName(profiles.data, t.assigned_to)}</Table.Td>
                      <Table.Td>
                        <Group gap={4} wrap="nowrap">
                          <Button size="compact-xs" variant="subtle" onClick={() => setTask(t)}>Rediger</Button>
                          <Button size="compact-xs" variant="subtle" color="red"
                            onClick={() => confirmDelete('oppgaven', async () => { await softDelete('schedule_tasks', t.id); qc.invalidateQueries({ queryKey: ['schedule'] }); })}>Slett</Button>
                        </Group>
                      </Table.Td>
                    </Table.Tr>
                  );
                })}
                {rows.length === 0 && <Table.Tr><Table.Td colSpan={7}><Text c="dimmed" ta="center" py="md">Ingen oppgaver</Text></Table.Td></Table.Tr>}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
        </Card>
      )}
      <ScheduleTaskModal task={task} onClose={() => setTask(null)} />
    </>
  );
}
