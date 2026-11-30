import { Box, Button, Checkbox, Group, Modal, Stack, Text, Textarea } from '@mantine/core';
import { IconCircleCheck, IconRefresh, IconRotate } from '@tabler/icons-react';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { fmtDate, fmtDateTime } from '../lib/labels';
import type { WorkOrder } from '../lib/types';
import { closeWorkOrder, type Local, reopenWorkOrder } from '../offline/repo';
import { syncNow } from '../offline/sync';
import { useOrderDeviations, useRow } from './data';
import { DeviationRow } from './Home';
import { ActionMenu, BottomBar, DarkHeader, Empty, GroupHeader, Screen } from './ui';
import { notifyError, notifyOk, notifySync } from './util';

/** Ordre for utbedring: avvikene i ordren, og lukking med kommentar. */
export function OrderPage() {
  const { id = '' } = useParams();
  const nav = useNavigate();
  const order = useRow<Local<WorkOrder>>('work_orders', id);
  const devs = useOrderDeviations(id) ?? [];
  const [menu, setMenu] = useState(false);
  const [closing, setClosing] = useState(false);
  const [comment, setComment] = useState('');
  const [closeAll, setCloseAll] = useState(true);
  if (order === undefined) return null;
  if (order === null) return <Screen top={<DarkHeader title="Ordre" onBack={() => nav(-1)} />}><Empty>Fant ikke ordren</Empty></Screen>;
  const open = devs.filter((d) => d.deviation.status !== 'lukket').length;
  return (
    <Screen top={<DarkHeader title={`O-${order.number ?? 'ny'} ${order.title}`} onBack={() => nav(-1)} />}
      bottom={<BottomBar onMenu={() => setMenu(true)} />}>
      <Box m={12} p={12} bg="white" style={{ borderRadius: 12 }}>
        <Text fw={600}>{order.status === 'lukket' ? `Lukket ${fmtDateTime(order.closed_at)}` : `${open} av ${devs.length} avvik er åpne`}</Text>
        {order.due_date && <Text size="sm">Frist: {fmtDate(order.due_date)}</Text>}
        {order.description && <Text size="sm" mt={6} style={{ whiteSpace: 'pre-wrap' }}>{order.description}</Text>}
        {order.closing_comment && <Text size="sm" mt={6}>Kommentar ved lukking: {order.closing_comment}</Text>}
        <Text size="xs" c="dimmed" mt={6}>Åpne et avvik for å registrere utbedring (kommentar, bilder og status).</Text>
        {order.status === 'apen' && <Button mt="sm" color="dark" onClick={() => { setComment(''); setCloseAll(true); setClosing(true); }}>Lukk ordren</Button>}
      </Box>
      <GroupHeader title="Avvik i ordren" count={devs.length} collapsed={false} onToggle={() => {}} />
      {devs.map((d) => <DeviationRow key={d.deviation.id} d={d} onClick={() => nav(`/m/avvik/${d.deviation.id}`)} />)}
      {devs.length === 0 && <Empty>Ingen avvik i ordren ennå. Synkroniser for å hente dem.</Empty>}
      <ActionMenu opened={menu} onClose={() => setMenu(false)} items={[
        order.status === 'lukket'
          ? { label: 'Gjenåpne ordren', icon: IconRotate, onClick: () => reopenWorkOrder(order).catch(notifyError) }
          : { label: 'Lukk ordren', icon: IconCircleCheck, onClick: () => { setComment(''); setCloseAll(true); setClosing(true); } },
        { label: 'Synkroniser', icon: IconRefresh, divider: true, onClick: async () => notifySync(await syncNow()) },
      ]} />
      <Modal opened={closing} onClose={() => setClosing(false)} title="Lukk ordre" centered>
        <Stack>
          <Textarea label="Kommentar" autosize minRows={3} value={comment} onChange={(e) => setComment(e.currentTarget.value)} />
          {open > 0 && <Checkbox checked={closeAll} onChange={(e) => setCloseAll(e.currentTarget.checked)} label={`Lukk også ${open} avvik som er åpne (med kommentaren over)`} />}
          <Group justify="flex-end">
            <Button variant="default" onClick={() => setClosing(false)}>Avbryt</Button>
            <Button color="dark" onClick={() => { setClosing(false); closeWorkOrder(order, comment, closeAll).then(() => notifyOk('Ordren er lukket. Trykk synk for å sende.')).catch(notifyError); }}>Lukk ordre</Button>
          </Group>
        </Stack>
      </Modal>
    </Screen>
  );
}
