import { ActionIcon, Box, Button, Group, Indicator, Modal, Tabs, Text, TextInput } from '@mantine/core';
import { IconAlertCircle, IconBuildingFactory2, IconCloudUp, IconLogout, IconMenu2, IconRefresh, IconSearch, IconTool, IconX } from '@tabler/icons-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { categoryOf, CATEGORIES, controlNumber, disciplineLabel, fmtDate, fmtDateTime, statusLabel } from '../lib/labels';
import { supabase } from '../lib/supabase';
import { useSyncState } from '../offline/sync';
import { type DeviationCard, type InspectionCard, type OrderCard, useMyCompleted, useMyInspections, useMyOpenDeviations, useMyOrders, useOrgName, usePending, useProfile } from './data';
import { ActionMenu, BottomBar, C, DarkHeader, Empty, GroupHeader, Row, Screen, Thumb } from './ui';
import { useSyncAction } from './useSync';

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'mai', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'des'];
export function shortPlanned(i: { planned_date?: string | null; planned_year?: number | null; planned_month?: number | null }) {
  const y = i.planned_date ? +i.planned_date.slice(0, 4) : i.planned_year;
  const m = i.planned_date ? +i.planned_date.slice(5, 7) : i.planned_month;
  if (!y) return null;
  return m ? `${MONTHS[m - 1]} '${String(y % 100).padStart(2, '0')}` : String(y);
}

/** Startskjerm: «Kontroller» (mine) og «Tiltak» (mine ordre + åpne avvik). Utbedrer ser bare Tiltak. */
export function HomePage({ userId }: { userId: string }) {
  const nav = useNavigate();
  const profile = useProfile(userId);
  const org = useOrgName();
  const inspections = useMyInspections(userId) ?? [];
  const completed = useMyCompleted(userId) ?? [];
  const [showDone, setShowDone] = useState(false);
  const orders = useMyOrders(userId) ?? [];
  const deviations = useMyOpenDeviations(userId) ?? [];
  const pending = usePending();
  const sync = useSyncState();
  const utbedrer = profile?.role === 'utbedrer';
  const [tab, setTab] = useState<string>(() => sessionStorage.getItem('m.tab') ?? 'kontroller');
  const active = utbedrer ? 'tiltak' : tab;
  const [menu, setMenu] = useState(false);
  const [searching, setSearching] = useState(false);
  const [q, setQ] = useState('');
  const [logout, setLogout] = useState(false);
  const s = q.trim().toLowerCase();
  const hit = (...v: (string | null | undefined)[]) => !s || v.some((x) => x?.toLowerCase().includes(s));
  const openOrders = orders.filter((o) => o.order.status === 'apen').length;
  const pendingCount = (pending?.changes ?? 0) + (pending?.uploads ?? 0);
  const neverSynced = pending != null && pending.lastOk == null;

  const runSync = useSyncAction();
  const doSync = () => runSync();

  return (
    <Screen
      top={<>
        <DarkHeader title={org ?? 'Internkontroll'} left={<ActionIcon variant="transparent" c="white" size="lg" onClick={() => setMenu(true)} aria-label="Meny"><IconMenu2 /></ActionIcon>} />
        {!utbedrer ? (
          <Tabs value={active} color={C.header} onChange={(v) => { setTab(v ?? 'kontroller'); sessionStorage.setItem('m.tab', v ?? 'kontroller'); }} bg="white">
            <Tabs.List grow>
              <Tabs.Tab value="kontroller" fw={600}>Kontroller {inspections.length}</Tabs.Tab>
              <Tabs.Tab value="tiltak" fw={600}>Tiltak {deviations.length + openOrders}</Tabs.Tab>
            </Tabs.List>
          </Tabs>
        ) : <Box bg="white" p={12}><Text fw={600}>Mine ordre og avvik</Text></Box>}
        {(pending?.overridden ?? 0) > 0 && (
          <Group px={12} py={8} gap={8} wrap="nowrap" style={{ background: '#FDECEC', borderBottom: '1px solid #f3b4b4' }}>
            <Text size="sm" c="#7a1010" style={{ flex: 1 }}><b>{pending!.overridden} {pending!.overridden === 1 ? 'endring' : 'endringer'} ble overstyrt</b> av noen andre</Text>
            <Button size="xs" color="red" onClick={() => nav('/m/konflikter')}>Se gjennom</Button>
          </Group>
        )}
        {(() => {
          // Påminnelse: usendte endringer og ingen vellykket synk de siste 2 timene (synk skjer aldri automatisk)
          const waiting = (pending?.changes ?? 0) + (pending?.uploads ?? 0);
          const last = pending?.lastOk?.finishedAt;
          if (!waiting || (last && Date.now() - Date.parse(last) < 2 * 3600_000)) return null;
          return (
            <Group px={12} py={8} gap={8} wrap="nowrap" style={{ background: '#FFF6E5', borderBottom: '1px solid #F0C36D' }}>
              <Text size="sm" c="#5a3d00" style={{ flex: 1 }}>
                <b>{waiting} {waiting === 1 ? 'endring' : 'endringer'} er ikke sendt</b>{last ? ` · siste synk ${fmtDateTime(last)}` : ' · aldri synkronisert'}
              </Text>
              <Button size="xs" color="dark" onClick={() => nav('/m/synk')}>Synk</Button>
            </Group>
          );
        })()}
        {searching && (
          <Box bg="white" p={8}>
            <TextInput autoFocus placeholder="Søk" leftSection={<IconSearch size={16} />} value={q} onChange={(e) => setQ(e.currentTarget.value)}
              rightSection={<ActionIcon variant="subtle" onClick={() => { setQ(''); setSearching(false); }}><IconX size={16} /></ActionIcon>} />
          </Box>
        )}
        {sync.authProblem && (
          <Box bg="#FFF4E5" p={10}><Text size="sm">Innloggingen er utløpt. Endringene er lagret på telefonen. <Text span fw={600} c="blue" onClick={() => setLogout(true)}>Logg inn på nytt</Text></Text></Box>
        )}
      </>}
      bottom={<BottomBar onMenu={() => setMenu(true)}
        left={<Indicator label={pendingCount > 99 ? '99+' : pendingCount} size={18} disabled={pendingCount === 0} color="red">
          <ActionIcon variant="subtle" color="dark" size="xl" loading={sync.running} onClick={doSync} aria-label="Synkroniser"><IconRefresh /></ActionIcon>
        </Indicator>}
        right={<ActionIcon variant="subtle" color="dark" size="xl" onClick={() => setSearching((v) => !v)} aria-label="Søk"><IconSearch /></ActionIcon>} />}
    >
      {profile && !profile.org_id && <Box p="md"><Text size="sm">Brukeren din er ikke knyttet til en organisasjon. Be admin legge deg til.</Text></Box>}
      {active === 'kontroller'
        ? <InspectionList list={inspections.filter((c) => hit(c.inspection.title, c.customer?.name, c.building?.name, c.installation?.name, controlNumber(c.inspection)))}
            empty={neverSynced ? 'Ingen data ennå. Trykk på synk-knappen nederst til venstre for å hente kontrollene dine (krever nett).'
              : 'Ingen kontroller tildelt deg. Kontroller planlegges på nettsiden, eller startes fra «Kunder og anlegg» i menyen.'}
            onOpen={(id) => nav(`/m/kontroll/${id}`)} />
        : null}
      {active === 'kontroller' && completed.length > 0 && <Box mt="md">
        {/* Fullførte i egen gruppe nederst – ligger på telefonen i 30 dager, deretter bare på nettsiden */}
        <GroupHeader title="Fullført siste 30 dager" count={completed.length} collapsed={!showDone} onToggle={() => setShowDone((v) => !v)} />
        {showDone && completed.filter((c) => hit(c.inspection.title, c.customer?.name, c.building?.name, c.installation?.name, controlNumber(c.inspection))).map((c) => (
          <Row key={c.inspection.id} onClick={() => nav(`/m/kontroll/${c.inspection.id}`)}>
            <Thumb attachmentId={c.coverId} />
            <Box style={{ flex: 1, minWidth: 0 }}>
              <Text fw={600} lineClamp={2}>{[controlNumber(c.inspection) !== '–' ? controlNumber(c.inspection) : null, c.inspection.title ?? disciplineLabel(c.installation?.discipline ?? '')].filter(Boolean).join(' ')}</Text>
              <Text size="sm" c="dimmed" fs="italic" truncate>{[c.customer?.name, c.building?.name].filter(Boolean).join(' · ')}</Text>
              <Group gap={10}>
                <Text size="xs" c="dimmed">Fullført {fmtDate(c.inspection.completed_at)}</Text>
                {c.inspection._dirty === 1 && <Text size="xs" c="orange">Ikke synket</Text>}
              </Group>
            </Box>
          </Row>
        ))}
      </Box>}
      {active !== 'kontroller' && <MeasuresList
            orders={orders.filter((o) => hit(o.order.title, o.customer?.name, o.building?.name, `O-${o.order.number}`))}
            deviations={deviations.filter((d) => hit(d.deviation.title, d.customer?.name, d.building?.name, d.installation?.name))}
            empty={neverSynced ? 'Ingen data ennå. Trykk på synk-knappen nederst til venstre (krever nett).'
              : utbedrer ? 'Ingen ordre tildelt deg. Ordre opprettes på nettsiden og vises her etter synk.'
              : 'Ingen åpne tiltak. Her vises åpne avvik du har registrert, og ordre der du er utførende.'}
            onOrder={(id) => nav(`/m/ordre/${id}`)} onDeviation={(id) => nav(`/m/avvik/${id}`)} />}

      <ActionMenu opened={menu} onClose={() => setMenu(false)} items={[
        { label: 'Synkroniser', icon: IconRefresh, onClick: doSync },
        { label: `Synkstatus${pendingCount ? ` (${pendingCount} venter)` : ''}`, icon: IconCloudUp, onClick: () => nav('/m/synk') },
        !utbedrer && { label: 'Kunder og anlegg', icon: IconBuildingFactory2, onClick: () => nav('/m/kunder') },
        { label: `Logg ut${profile ? ` (${profile.full_name || profile.email})` : ''}`, icon: IconLogout, divider: true, onClick: () => setLogout(true) },
      ]} />
      <Modal opened={logout} onClose={() => setLogout(false)} title="Logge ut?" centered>
        <Text size="sm">{pendingCount > 0
          ? `Du har ${pendingCount} endringer/bilder som ikke er synket. De beholdes på telefonen og synkes når du logger inn igjen med samme bruker – men slettes hvis en annen bruker logger inn.`
          : 'Lokale data beholdes på telefonen.'}</Text>
        <Group justify="flex-end" mt="md">
          <Button variant="default" onClick={() => setLogout(false)}>Avbryt</Button>
          <Button color="dark" onClick={async () => { setLogout(false); await supabase.auth.signOut({ scope: 'local' }); }}>Logg ut</Button>
        </Group>
      </Modal>
    </Screen>
  );
}

function InspectionList({ list, empty, onOpen }: { list: InspectionCard[]; empty: string; onOpen: (id: string) => void }) {
  const [collapsed, setCollapsed] = useState<string[]>([]);
  if (list.length === 0) return <Empty>{empty}</Empty>;
  const groups = new Map<string, InspectionCard[]>();
  for (const c of list) {
    const k = c.customer?.name ?? 'Uten kunde';
    groups.set(k, [...(groups.get(k) ?? []), c]);
  }
  return <>{[...groups].map(([name, cards]) => (
    <Box key={name}>
      <GroupHeader title={name} count={cards.length} collapsed={collapsed.includes(name)}
        onToggle={() => setCollapsed((c) => (c.includes(name) ? c.filter((x) => x !== name) : [...c, name]))} />
      {!collapsed.includes(name) && cards.map((c) => {
        const i = c.inspection;
        const pct = c.total ? Math.floor((c.answered * 100) / c.total) : 0;
        const nr = controlNumber(i);
        return (
          <Row key={i.id} onClick={() => onOpen(i.id)}>
            <Thumb attachmentId={c.coverId} />
            <Box style={{ flex: 1, minWidth: 0 }}>
              <Text fw={600} lineClamp={2}>{[nr !== '–' ? nr : null, i.title ?? disciplineLabel(c.installation?.discipline ?? '')].filter(Boolean).join(' ')}</Text>
              <Text size="sm" c="dimmed" fs="italic" truncate>{c.building?.name ?? c.installation?.name}</Text>
              <Group gap={10}>
                <Text size="xs" c="dimmed">{i.status === 'planlagt' ? 'Planlagt' : `${pct}% ferdig`}</Text>
                {shortPlanned(i) && <Text size="xs" c="dimmed">{shortPlanned(i)}</Text>}
                {c.openDeviations > 0 && <Group gap={2}><IconAlertCircle size={13} color={C.avvik} /><Text size="xs" c={C.avvik}>{c.openDeviations}</Text></Group>}
                {i._dirty === 1 && <Text size="xs" c="orange">Ikke synket</Text>}
              </Group>
            </Box>
          </Row>
        );
      })}
    </Box>
  ))}</>;
}

function MeasuresList({ orders, deviations, empty, onOrder, onDeviation }: {
  orders: OrderCard[]; deviations: DeviationCard[]; empty: string; onOrder: (id: string) => void; onDeviation: (id: string) => void;
}) {
  const [collapsed, setCollapsed] = useState<string[]>([]);
  const toggle = (k: string) => setCollapsed((c) => (c.includes(k) ? c.filter((x) => x !== k) : [...c, k]));
  if (orders.length === 0 && deviations.length === 0) return <Empty>{empty}</Empty>;
  const openOrderIds = new Set(orders.filter((o) => o.order.status === 'apen').map((o) => o.order.id));
  const groups = new Map<string, DeviationCard[]>();
  for (const d of deviations.filter((x) => !x.deviation.work_order_id || !openOrderIds.has(x.deviation.work_order_id))) {
    const k = [d.customer?.name, d.building?.name].filter(Boolean).join(' / ') || 'Uten sted';
    groups.set(k, [...(groups.get(k) ?? []), d]);
  }
  return <>
    {orders.length > 0 && <>
      <GroupHeader title="Ordre" count={orders.length} collapsed={collapsed.includes('#o')} onToggle={() => toggle('#o')} />
      {!collapsed.includes('#o') && orders.map((o) => (
        <Row key={o.order.id} onClick={() => onOrder(o.order.id)}>
          <Box w={40} h={40} style={{ flex: 'none', borderRadius: 8, background: C.header, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><IconTool size={20} color="white" /></Box>
          <Box style={{ flex: 1, minWidth: 0 }}>
            <Text fw={600} lineClamp={2}>O-{o.order.number ?? 'ny'} {o.order.title}</Text>
            {(o.customer || o.building) && <Text size="sm" c="dimmed" fs="italic" truncate>{[o.customer?.name, o.building?.name].filter(Boolean).join(' / ')}</Text>}
            <Group gap={10}>
              <Text size="xs" c={o.order.status === 'lukket' ? 'dimmed' : C.avvik}>{o.order.status === 'lukket' ? 'Lukket' : `${o.open} av ${o.total} åpne`}</Text>
              {o.order.due_date && <Text size="xs" c="dimmed">Frist {fmtDate(o.order.due_date)}</Text>}
            </Group>
          </Box>
        </Row>
      ))}
    </>}
    {[...groups].map(([place, list]) => (
      <Box key={place}>
        <GroupHeader title={place} count={list.length} collapsed={collapsed.includes(place)} onToggle={() => toggle(place)} />
        {!collapsed.includes(place) && list.map((d) => <DeviationRow key={d.deviation.id} d={d} onClick={() => onDeviation(d.deviation.id)} />)}
      </Box>
    ))}
  </>;
}

export function DeviationRow({ d, onClick }: { d: DeviationCard; onClick: () => void }) {
  const cat = CATEGORIES.find((c) => c.value === categoryOf(d.deviation));
  return (
    <Row onClick={onClick}>
      <Box style={{ flex: 1, minWidth: 0 }}>
        <Text fw={500} lineClamp={2}>{d.deviation.number != null ? `#${d.deviation.number} ` : ''}{d.deviation.title}</Text>
        <Text size="xs" c="dimmed">{[d.installation?.name, cat?.label, statusLabel(d.deviation.status)].filter(Boolean).join(' · ')}</Text>
      </Box>
      {d.deviation._dirty === 1 && <Text size="xs" c="orange">Ikke synket</Text>}
    </Row>
  );
}

