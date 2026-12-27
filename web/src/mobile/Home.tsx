import { SafetyBanners } from './SafetyBanners';
import { setCurrentRole } from '../offline/repo';
import { ActionIcon, Box, Button, Group, Indicator, Modal, Progress, SegmentedControl, Text, TextInput } from '@mantine/core';
import { QMark } from '../components/QMark';
import { IconAlertCircle, IconBuildingFactory2, IconCloudUp, IconLogout, IconMenu2, IconRefresh, IconSearch, IconTool, IconX } from '@tabler/icons-react';
import { type ReactNode, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { categoryOf, CATEGORIES, controlNumber, disciplineLabel, fmtDate, fmtDateTime, statusLabel } from '../lib/labels';
import { supabase } from '../lib/supabase';
import { useSyncState } from '../offline/sync';
import { type DeviationCard, type InspectionCard, type OrderCard, useMyCompleted, useMyInspections, useMyOpenDeviations, useMyOrders, useOrgName, usePending, useProfile } from './data';
import { ActionMenu, BottomBar, C, Empty, GroupHeader, ListCard, Row, Screen, Thumb } from './ui';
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
  useEffect(() => { setCurrentRole(profile?.role ?? null); }, [profile?.role]);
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
        {/* Toppfelt i Avitell-profilen: Dyp blå med svak Q, hilsen, oppsummering og synkstatus */}
        <Box style={{ background: C.header, color: 'white', position: 'relative', overflow: 'hidden', paddingTop: 'env(safe-area-inset-top)' }}>
          <QMark style={{ width: 230, height: 230, right: -50, top: -40 }} />
          <Group h={52} px={8} gap={6} wrap="nowrap" style={{ position: 'relative' }}>
            <ActionIcon variant="transparent" c="white" size="lg" onClick={() => setMenu(true)} aria-label="Meny"><IconMenu2 /></ActionIcon>
            <img src={`${import.meta.env.BASE_URL}logo-q.png`} alt="" width={24} height={24} style={{ borderRadius: 4, display: 'block' }} />
            <Text fw={600} size="sm" c={C.onHeaderDim} style={{ flex: 1 }} truncate>{org ?? 'Internkontroll'}</Text>
          </Group>
          <Box px={16} pb={14} style={{ position: 'relative' }}>
            <Text fw={700} fz={24} lh={1.2}>Hei{profile?.full_name ? `, ${profile.full_name.split(' ')[0]}` : ''}</Text>
            <Text size="sm" c={C.onHeaderDim} mt={2}>
              {utbedrer ? `${openOrders} ${openOrders === 1 ? 'ordre' : 'ordre'} · ${deviations.length} avvik`
                : `${inspections.length} ${inspections.length === 1 ? 'kontroll' : 'kontroller'} · ${deviations.length + openOrders} tiltak`}
              {pending?.lastOk?.finishedAt ? ` · synket ${fmtDateTime(pending.lastOk.finishedAt)}` : ''}
            </Text>
            {!utbedrer && (
              <SegmentedControl mt={12} fullWidth radius="xl" value={active} onChange={(v) => { setTab(v); sessionStorage.setItem('m.tab', v); }}
                data={[{ value: 'kontroller', label: `Kontroller ${inspections.length}` }, { value: 'tiltak', label: `Tiltak ${deviations.length + openOrders}` }]}
                styles={{ root: { background: 'rgba(255,255,255,0.10)' }, indicator: { background: 'white' } }}
                classNames={{ label: 'ik-seg-label' }} />
            )}
          </Box>
        </Box>
        <SafetyBanners userId={userId} />
        {(pending?.overridden ?? 0) > 0 && (
          <Group px={12} py={8} gap={8} wrap="nowrap" style={{ background: '#FDECEC', borderBottom: '1px solid #f3b4b4' }}>
            <Text size="sm" c="#7a1010" style={{ flex: 1 }}><b>{pending!.overridden} {pending!.overridden === 1 ? 'endring' : 'endringer'} ble overstyrt</b> av noen andre</Text>
            <Button size="xs" color="red" onClick={() => nav('/m/konflikter')}>Se gjennom</Button>
          </Group>
        )}
        {(() => {
          // Påminnelse: usendte endringer (sendes automatisk når det er nett) og ingen vellykket synk de siste 2 timene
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
          ? `Du har ${pendingCount} endringer/bilder som ikke er synket. De beholdes på telefonen og sendes når du logger inn igjen med samme bruker. Logger en annen inn, får de spørsmål før noe slettes.`
          : 'Lokale data beholdes på telefonen.'}</Text>
        <Group justify="flex-end" mt="md">
          <Button variant="default" onClick={() => setLogout(false)}>Avbryt</Button>
          <Button color="dark" onClick={async () => { setLogout(false); await supabase.auth.signOut({ scope: 'local' }); }}>Logg ut</Button>
        </Group>
      </Modal>
    </Screen>
  );
}

export function Pill({ children, color = '#4c4f6a', bg = '#EDF2F4' }: { children: ReactNode; color?: string; bg?: string }) {
  return <Text span size="xs" fw={600} px={8} py={2} style={{ borderRadius: 10, background: bg, color, whiteSpace: 'nowrap' }}>{children}</Text>;
}

function InspectionList({ list, empty, onOpen }: { list: InspectionCard[]; empty: string; onOpen: (id: string) => void }) {
  const [collapsed, setCollapsed] = useState<string[]>([]);
  if (list.length === 0) return <Empty>{empty}</Empty>;
  const groups = new Map<string, InspectionCard[]>();
  for (const c of list) {
    const k = c.customer?.name ?? 'Uten kunde';
    groups.set(k, [...(groups.get(k) ?? []), c]);
  }
  return <Box pb={8}>{[...groups].map(([name, cards]) => (
    <Box key={name}>
      <Group px={16} pt={14} pb={6} gap={6} onClick={() => setCollapsed((c) => (c.includes(name) ? c.filter((x) => x !== name) : [...c, name]))} style={{ cursor: 'pointer' }}>
        <Text size="xs" fw={700} tt="uppercase" c="#5F6B7A" style={{ letterSpacing: 0.6, flex: 1 }} truncate>{name}</Text>
        <Text size="xs" c="dimmed">{collapsed.includes(name) ? `${cards.length} skjult` : cards.length}</Text>
      </Group>
      {!collapsed.includes(name) && cards.map((c) => {
        const i = c.inspection;
        const pct = c.total ? Math.floor((c.answered * 100) / c.total) : 0;
        const nr = controlNumber(i);
        return (
          <ListCard key={i.id} onClick={() => onOpen(i.id)}>
            <Group gap={12} wrap="nowrap" align="flex-start">
              <Thumb attachmentId={c.coverId} />
              <Box style={{ flex: 1, minWidth: 0 }}>
                <Text fw={700} lineClamp={2} lh={1.25}>{i.title ?? disciplineLabel(c.installation?.discipline ?? '')}</Text>
                <Text size="sm" c="dimmed" truncate>{c.building?.name ?? c.installation?.name}</Text>
                <Group gap={6} mt={6}>
                  {nr !== '–' && <Pill>{nr}</Pill>}
                  {shortPlanned(i) && <Pill>{shortPlanned(i)}</Pill>}
                  {c.openDeviations > 0 && <Pill color={C.avvik} bg="#FDECEC"><IconAlertCircle size={12} style={{ marginRight: 3, verticalAlign: -1 }} />{c.openDeviations} avvik</Pill>}
                  {i._dirty === 1 && <Pill color="#8a5a00" bg="#FFF3D6">Ikke synket</Pill>}
                </Group>
              </Box>
            </Group>
            <Group gap={8} mt={10} wrap="nowrap">
              <Progress value={i.status === 'planlagt' ? 0 : pct} color="#388697" size={6} radius="xl" style={{ flex: 1 }} bg="#EDF2F4" />
              <Text size="xs" fw={600} c={i.status === 'planlagt' ? 'dimmed' : '#2B6B78'} w={82} ta="right">{i.status === 'planlagt' ? 'Ikke startet' : `${c.answered} av ${c.total}`}</Text>
            </Group>
          </ListCard>
        );
      })}
    </Box>
  ))}</Box>;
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
        <ListCard key={o.order.id} onClick={() => onOrder(o.order.id)}>
          <Group gap={12} wrap="nowrap" align="flex-start">
            <Box w={44} h={44} style={{ flex: 'none', borderRadius: 10, background: C.header, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><IconTool size={22} color="white" /></Box>
            <Box style={{ flex: 1, minWidth: 0 }}>
              <Text fw={700} lineClamp={2} lh={1.25}>{o.order.title}</Text>
              {(o.customer || o.building) && <Text size="sm" c="dimmed" truncate>{[o.customer?.name, o.building?.name].filter(Boolean).join(' · ')}</Text>}
              <Group gap={6} mt={6}>
                <Pill>O-{o.order.number ?? 'ny'}</Pill>
                {o.order.status !== 'apen' ? <Pill>Lukket</Pill> : <Pill color={C.avvik} bg="#FDECEC">{o.open} av {o.total} åpne</Pill>}
                {o.order.due_date && <Pill>Frist {fmtDate(o.order.due_date)}</Pill>}
              </Group>
            </Box>
          </Group>
        </ListCard>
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
  const sev = categoryOf(d.deviation);
  const dot = sev === '3' ? C.avvik : sev === '2' ? '#E8590C' : sev === '1' ? '#E0A800' : '#8D99AE';
  return (
    <ListCard onClick={onClick}>
      <Group gap={10} wrap="nowrap" align="flex-start">
        <Box mt={6} w={10} h={10} style={{ flex: 'none', borderRadius: 5, background: dot }} />
        <Box style={{ flex: 1, minWidth: 0 }}>
          <Text fw={600} lineClamp={2} lh={1.3}>{d.deviation.title}</Text>
          <Group gap={6} mt={6}>
            {d.deviation.number != null && <Pill>#{d.deviation.number}</Pill>}
            {cat && <Pill>{cat.label}</Pill>}
            <Pill>{statusLabel(d.deviation.status)}</Pill>
            {d.deviation._dirty === 1 && <Pill color="#8a5a00" bg="#FFF3D6">Ikke synket</Pill>}
          </Group>
          {d.installation?.name && <Text size="xs" c="dimmed" mt={4} truncate>{d.installation.name}</Text>}
        </Box>
      </Group>
    </ListCard>
  );
}

