import { IconSearch } from '@tabler/icons-react';
import { CardTable } from '../components/CardTable';
import { useDeviationHover } from '../components/DeviationHover';
import { useOrderInScope } from '../components/Nav';
import { Alert, Anchor, Badge, Button, Card, Checkbox, Group, Modal, Paper, SegmentedControl, Select, Stack, Table, Text, TextInput, Textarea, Title } from '@mantine/core';
import { DateInput } from '@mantine/dates';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import dayjs from 'dayjs';
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { FormModal } from '../components/FormModal';
import { PageHeader, SeverityBadge, StatusBadge, TitleWithPlace, confirmDelete, notifyError, notifyOk, Loading } from '../components/Ui';
import { useMe } from '../lib/auth';
import { blanksToNull, insertRow, newId, nowIso, softDelete, updateRow } from '../lib/db';
import { ORDER_STATUS, devNumber, fmtDate, fmtDateTime, orderNumber } from '../lib/labels';
import { profileName, q, useProfiles } from '../lib/queries';
import { supabase } from '../lib/supabase';
import type { DeviationAction, DeviationWithPlace, WorkOrder } from '../lib/types';
import { DEVIATION_SELECT } from './Deviations';

export const useOrders = () =>
  useQuery({
    queryKey: ['work_orders'],
    queryFn: () => q<WorkOrder[]>(supabase.from('work_orders').select('*').is('deleted_at', null).order('created_at', { ascending: false })),
  });

/** Brukere som kan være utførende (admin, tekniker, utbedrer). */
function useAssignees() {
  const profiles = useProfiles();
  return (profiles.data ?? []).filter((p) => p.active && p.role !== 'forvalter')
    .map((p) => ({ value: p.id, label: `${p.full_name || p.email}${p.role === 'utbedrer' ? ' (utbedrer)' : ''}` }));
}

/** Opprett ordre fra merkede avvik. */
export function CreateOrderModal({ deviations, opened, onClose, onCreated }: {
  deviations: DeviationWithPlace[]; opened: boolean; onClose: () => void; onCreated?: (id: string) => void;
}) {
  const { orgId } = useMe();
  const qc = useQueryClient();
  const assignees = useAssignees();
  const first = deviations[0]?.installations?.buildings;
  const sameBuilding = deviations.every((d) => d.installations?.buildings?.id === first?.id);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [assignee, setAssignee] = useState<string | null>(null);
  const [due, setDue] = useState<Date | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (opened) {
      setTitle(sameBuilding && first ? `Utbedring ${first.customers?.name ? `${first.customers.name} – ` : ''}${first.name}` : 'Utbedring av avvik');
      setDescription(''); setAssignee(null); setDue(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opened]);

  async function create() {
    if (!title.trim()) return notifyError(new Error('Tittel må fylles ut'));
    if (!assignee) return notifyError(new Error('Velg utførende'));
    setBusy(true);
    try {
      const order = await insertRow<WorkOrder>('work_orders', orgId, {
        title: title.trim(), description: description.trim() || null, assignee_id: assignee,
        due_date: due ? dayjs(due).format('YYYY-MM-DD') : null, building_id: sameBuilding ? first?.id ?? null : null,
      });
      for (const d of deviations) await updateRow('deviations', d.id, { work_order_id: order.id });
      notifyOk(`Ordre ${orderNumber(order)} er opprettet`);
      qc.invalidateQueries({ queryKey: ['work_orders'] });
      qc.invalidateQueries({ queryKey: ['deviations'] });
      onClose();
      onCreated?.(order.id);
    } catch (e) { notifyError(e); } finally { setBusy(false); }
  }

  const alreadyInOrder = deviations.filter((d) => d.work_order_id).length;
  return (
    <Modal opened={opened} onClose={onClose} title={`Opprett ordre (${deviations.length} avvik)`} size="lg">
      <Stack>
        {alreadyInOrder > 0 && <Alert color="orange">{alreadyInOrder} av avvikene ligger allerede i en ordre og flyttes til den nye.</Alert>}
        <TextInput label="Tittel" required value={title} onChange={(e) => setTitle(e.currentTarget.value)} />
        <Select label="Utførende" required data={assignees} value={assignee} onChange={setAssignee} searchable
          description="Utførende ser ordren i appen etter synk, og kan registrere utbedring og lukke avvik og ordre." />
        <DateInput label="Frist" value={due} onChange={setDue} clearable valueFormat="DD.MM.YYYY" />
        <Textarea label="Beskrivelse / beskjed til utførende" autosize minRows={2} value={description} onChange={(e) => setDescription(e.currentTarget.value)} />
        <Paper withBorder p="xs">
          <Stack gap={4}>
            {deviations.map((d) => <Text key={d.id} size="sm">{devNumber(d)} {d.title}</Text>)}
          </Stack>
        </Paper>
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>Avbryt</Button>
          <Button loading={busy} onClick={create}>Opprett ordre</Button>
        </Group>
      </Stack>
    </Modal>
  );
}

export function OrdersPage() {
  const nav = useNavigate();
  const orders = useOrders();
  const profiles = useProfiles();
  const [status, setStatus] = useState('apen');
  const [search, setSearch] = useState('');
  const orderIn = useOrderInScope();
  const devs = useQuery({
    queryKey: ['deviations', 'in_orders'],
    queryFn: () => q<{ id: string; work_order_id: string; status: string }[]>(
      supabase.from('deviations').select('id, work_order_id, status').not('work_order_id', 'is', null).is('deleted_at', null)),
  });
  const rows = useMemo(() => {
    const s = search.trim().toLowerCase();
    return (orders.data ?? []).filter((o) => orderIn(o) && (status === 'alle' || o.status === status) &&
      (!s || [o.title, o.description, orderNumber(o), profileName(profiles.data, o.assignee_id)].filter(Boolean).some((x) => x!.toLowerCase().includes(s))));
  }, [orders.data, status, search, profiles.data, orderIn]);
  const count = (id: string) => {
    const list = (devs.data ?? []).filter((d) => d.work_order_id === id);
    return `${list.filter((d) => d.status !== 'apen').length} / ${list.length}`;
  };

  return (
    <>
      <PageHeader title="Ordre" subtitle="Utbedring av avvik. Opprett ordre ved å merke avvik under «Avvik»." />
      <Paper withBorder p="sm" mb="md">
        <Group>
          <TextInput placeholder="Søk nr, tittel, utførende …" leftSection={<IconSearch size={16} />} value={search} onChange={(e) => setSearch(e.currentTarget.value)} w={280} />
          <SegmentedControl value={status} onChange={setStatus}
            data={[{ value: 'apen', label: 'Åpne' }, { value: 'lukket', label: 'Lukket' }, { value: 'alle', label: 'Alle' }]} />
        </Group>
      </Paper>
      {orders.isLoading ? <Loading what="ordre" /> : (
        <Paper withBorder>
          <CardTable minWidth={700}>
            <Table highlightOnHover striped>
              <Table.Thead><Table.Tr>
                <Table.Th w={70}>Nr</Table.Th><Table.Th>Ordre</Table.Th><Table.Th>Utførende</Table.Th>
                <Table.Th>Frist</Table.Th><Table.Th>Lukkede avvik</Table.Th><Table.Th>Status</Table.Th>
              </Table.Tr></Table.Thead>
              <Table.Tbody>
                {rows.map((o) => (
                  <Table.Tr key={o.id} style={{ cursor: 'pointer' }} onClick={() => nav(`/ordre/${o.id}`)}>
                    <Table.Td>{orderNumber(o)}</Table.Td>
                    <Table.Td>{o.title}</Table.Td>
                    <Table.Td>{profileName(profiles.data, o.assignee_id)}</Table.Td>
                    <Table.Td>{fmtDate(o.due_date)}</Table.Td>
                    <Table.Td>{count(o.id)}</Table.Td>
                    <Table.Td><Badge color={ORDER_STATUS[o.status].color}>{ORDER_STATUS[o.status].label}</Badge></Table.Td>
                  </Table.Tr>
                ))}
                {rows.length === 0 && <Table.Tr><Table.Td colSpan={6}><Text c="dimmed" ta="center" py="md">Ingen ordre</Text></Table.Td></Table.Tr>}
              </Table.Tbody>
            </Table>
          </CardTable>
        </Paper>
      )}
    </>
  );
}

export function OrderDetailPage() {
  const { id = '' } = useParams();
  const nav = useNavigate();
  const qc = useQueryClient();
  const { userId, isForvalter } = useMe();
  const profiles = useProfiles();
  const assignees = useAssignees();
  const [editing, setEditing] = useState(false);
  const [closing, setClosing] = useState(false);
  const [comment, setComment] = useState('');
  const [closeDeviations, setCloseDeviations] = useState(true);
  const order = useQuery({
    queryKey: ['work_order', id],
    queryFn: () => q<WorkOrder>(supabase.from('work_orders').select('*').eq('id', id).single()),
  });
  const hover = useDeviationHover();
  const devs = useQuery({
    queryKey: ['deviations', 'order', id],
    queryFn: () => q<DeviationWithPlace[]>(supabase.from('deviations').select(DEVIATION_SELECT).eq('work_order_id', id).is('deleted_at', null).order('number')),
  });
  const actions = useQuery({
    queryKey: ['deviation_actions', 'order', id],
    enabled: devs.isSuccess,
    queryFn: async () => {
      const ids = (devs.data ?? []).map((d) => d.id);
      return ids.length ? q<DeviationAction[]>(supabase.from('deviation_actions').select('*').in('deviation_id', ids).is('deleted_at', null).order('performed_at')) : [];
    },
  });
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['work_order', id] });
    qc.invalidateQueries({ queryKey: ['work_orders'] });
    qc.invalidateQueries({ queryKey: ['deviations'] });
    qc.invalidateQueries({ queryKey: ['deviation_actions'] });
  };

  if (order.isLoading) return <Loading what="ordren" />;
  const o = order.data;
  if (!o) return <Text c="red">Fant ikke ordren</Text>;
  const list = devs.data ?? [];
  const open = list.filter((d) => d.status === 'apen');

  async function closeOrder() {
    try {
      if (closeDeviations) {
        for (const d of open) {
          const now = nowIso();
          await supabase.from('deviation_actions').insert({
            id: newId(), org_id: o!.org_id, deviation_id: d.id, performed_by: userId, performed_at: now,
            comment: comment.trim() || `Lukket med ordre ${orderNumber(o!)}`, new_status: 'lukket', created_at: now, client_updated_at: now,
          }).throwOnError();
          await updateRow('deviations', d.id, { status: 'lukket', closed_at: now, closed_by: userId });
        }
      }
      await updateRow('work_orders', id, { status: 'lukket', closing_comment: comment.trim() || null, closed_at: nowIso(), closed_by: userId });
      notifyOk('Ordren er lukket');
      setClosing(false);
      refresh();
    } catch (e) { notifyError(e); }
  }

  return (
    <>
      <PageHeader title={`${orderNumber(o)} ${o.title}`} crumbs={[{ label: 'Ordre', to: '/ordre' }]}
        subtitle={`Utførende: ${profileName(profiles.data, o.assignee_id)} · opprettet ${fmtDateTime(o.created_at)}${o.created_by ? ` av ${profileName(profiles.data, o.created_by)}` : ''}`}
        actions={<>
          <Badge color={ORDER_STATUS[o.status].color}>{ORDER_STATUS[o.status].label}</Badge>
          <Button size="xs" variant="default" onClick={() => setEditing(true)}>Endre</Button>
          {o.status === 'apen'
            ? <Button size="xs" onClick={() => { setComment(''); setCloseDeviations(true); setClosing(true); }}>Lukk ordre</Button>
            : <Button size="xs" variant="default" onClick={async () => { try { await updateRow('work_orders', id, { status: 'apen', closed_at: null, closed_by: null }); refresh(); } catch (e) { notifyError(e); } }}>Gjenåpne</Button>}
          {!isForvalter && <Button size="xs" variant="subtle" color="red" onClick={() => confirmDelete('ordren', async () => {
            for (const d of list) await updateRow('deviations', d.id, { work_order_id: null });
            await softDelete('work_orders', id); refresh(); nav('/ordre');
          })}>Slett</Button>}
        </>} />
      <Card withBorder mb="md">
        <Group gap="xl">
          <div><Text size="xs" c="dimmed">Frist</Text><Text>{fmtDate(o.due_date)}</Text></div>
          <div><Text size="xs" c="dimmed">Lukkede avvik</Text><Text>{list.length - open.length} / {list.length}</Text></div>
          {o.status !== 'apen' && <div><Text size="xs" c="dimmed">Lukket</Text><Text>{fmtDateTime(o.closed_at)} av {profileName(profiles.data, o.closed_by)}</Text></div>}
        </Group>
        {o.description && <Text mt="sm" style={{ whiteSpace: 'pre-wrap' }}>{o.description}</Text>}
        {o.closing_comment && <Alert mt="sm" color="green" title="Kommentar ved lukking">{o.closing_comment}</Alert>}
      </Card>
      <Card withBorder p={0}>
        <Title order={4} p="sm">Avvik i ordren</Title>
        {hover.layer}
        <CardTable minWidth={700}>
          <Table>
            <Table.Thead><Table.Tr><Table.Th w={60}>Nr</Table.Th><Table.Th>Avvik</Table.Th><Table.Th>Kategori</Table.Th><Table.Th>Status</Table.Th><Table.Th>Siste utbedring</Table.Th><Table.Th w={90} /></Table.Tr></Table.Thead>
            <Table.Tbody>
              {list.map((d) => {
                const last = (actions.data ?? []).filter((a) => a.deviation_id === d.id).at(-1);
                return (
                  <Table.Tr key={d.id} {...hover.bind(d)}>
                    <Table.Td>{devNumber(d)}</Table.Td>
                    <Table.Td style={{ maxWidth: 360 }}><Anchor component={Link} to={`/avvik/${d.id}`}><TitleWithPlace title={d.title} place={d.installations} /></Anchor></Table.Td>
                    <Table.Td><SeverityBadge d={d} /></Table.Td>
                    <Table.Td><StatusBadge status={d.status} /></Table.Td>
                    <Table.Td><Text size="sm">{last ? `${fmtDate(last.performed_at)}: ${last.comment ?? ''}` : '–'}</Text></Table.Td>
                    <Table.Td><Button size="compact-xs" variant="subtle" color="red"
                      onClick={async () => { try { await updateRow('deviations', d.id, { work_order_id: null }); refresh(); } catch (e) { notifyError(e); } }}>Fjern</Button></Table.Td>
                  </Table.Tr>
                );
              })}
              {list.length === 0 && <Table.Tr><Table.Td colSpan={6}><Text c="dimmed" ta="center" py="md">Ingen avvik i ordren</Text></Table.Td></Table.Tr>}
            </Table.Tbody>
          </Table>
        </CardTable>
      </Card>
      <FormModal opened={editing} onClose={() => setEditing(false)} title="Endre ordre"
        fields={[
          { key: 'title', label: 'Tittel', type: 'text', required: true },
          { key: 'assignee_id', label: 'Utførende', type: 'select', options: assignees, required: true, searchable: true },
          { key: 'due_date', label: 'Frist', type: 'date' },
          { key: 'description', label: 'Beskrivelse / beskjed til utførende', type: 'textarea' },
        ]}
        initial={o as unknown as Record<string, unknown>}
        onSubmit={async (raw) => {
          const v = blanksToNull(raw);
          await updateRow('work_orders', id, { title: v.title, assignee_id: v.assignee_id, due_date: v.due_date, description: v.description });
          refresh();
        }} />
      <Modal opened={closing} onClose={() => setClosing(false)} title={`Lukk ordre ${orderNumber(o)}`}>
        <Stack>
          <Textarea label="Kommentar" autosize minRows={3} value={comment} onChange={(e) => setComment(e.currentTarget.value)} />
          {open.length > 0 && <Checkbox checked={closeDeviations} onChange={(e) => setCloseDeviations(e.currentTarget.checked)}
            label={`Lukk også ${open.length} avvik som fortsatt er åpne (med kommentaren over)`} />}
          <Group justify="flex-end">
            <Button variant="default" onClick={() => setClosing(false)}>Avbryt</Button>
            <Button onClick={closeOrder}>Lukk ordre</Button>
          </Group>
        </Stack>
      </Modal>
    </>
  );
}
