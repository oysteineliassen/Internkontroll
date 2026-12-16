import { CardTable } from '../components/CardTable';
import { CoverEditor, coverOriginal } from '../components/CoverEditor';
import { MediaOrMap, useBuildingPoints, CustomerLogo } from '../components/PlaceMedia';
import { ActionIcon, Anchor, Badge, Button, Card, FileButton, Grid, Group, Image, Loader, Menu, Paper, ScrollArea, SegmentedControl, Select, SimpleGrid, Stack, Table, Text, Title, UnstyledButton } from '@mantine/core';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { IconCamera, IconCrop, IconPlus } from '@tabler/icons-react';
import { FormModal } from '../components/FormModal';
import { blanksToNull, insertRow } from '../lib/db';
import { buildingFields, pick } from './Customers';
import dayjs from 'dayjs';
import { type ReactNode, useMemo, useState } from 'react';
import { useMe } from '../lib/auth';
import { useOrderInScope } from '../components/Nav';
import { useOrders } from './Orders';
import { Link, useNavigate } from 'react-router-dom';
import { BRAND } from '../components/Nav';
import { QMark } from '../components/QMark';
import { InspectionStatusBadge, Loading, inspectionEdge, inspectionRowBg, notifyError, notifyOk } from '../components/Ui';
import { uploadPhoto, useSignedUrls } from '../lib/photos';
import { useInspections } from './Inspections';
import { ControlsChart, type MonthBucket } from '../components/ControlsChart';
import { PageHeader, SeverityBadge } from '../components/Ui';
import { categoryOf, plannedLabel, controlNumber, devNumber, disciplineLabel, fmtDate, orderNumber, fmtMoney, isOverdue } from '../lib/labels';
import { placeLabel, profileName, q, useCustomers, useInstallationsWithPlace, useProfiles } from '../lib/queries';
import { inScope, scopeLink, useScope } from '../lib/scope';
import { supabase } from '../lib/supabase';
import type { Attachment, Building, Customer, DeviationWithPlace, Inspection } from '../lib/types';
import { useDeviations } from './Deviations';
import { useSchedule } from './Schedule';

type InspectionLite = Pick<Inspection, 'id' | 'installation_id' | 'status' | 'started_at' | 'completed_at' | 'planned_year' | 'planned_month' | 'planned_date' | 'schedule_task_id' | 'created_at'>;

/** Liten flis med fargekant øverst (grad). «Åpne» er rød når det finnes åpne avvik. */
function Tile({ value, label, sub, color, filled, onClick }: { value: string | number; label: string; sub?: string; color: string; filled?: boolean; onClick?: () => void }) {
  return (
    <UnstyledButton onClick={onClick} style={{ display: 'block' }}>
      <Paper withBorder h="100%" px="sm" py={10} radius="md"
        style={{ borderTop: `4px solid ${color}`, background: filled ? BRAND.red : undefined, borderColor: filled ? BRAND.red : undefined }}>
        <Text fz={26} fw={700} lh={1.1} c={filled ? 'white' : color === GREY ? undefined : color}>{value}</Text>
        <Text fz={11} fw={700} mt={4} tt="uppercase" style={{ letterSpacing: 0.3 }} c={filled ? 'white' : undefined}>{label}</Text>
        {sub && <Text fz={11} c={filled ? 'red.1' : 'dimmed'}>{sub}</Text>}
      </Paper>
    </UnstyledButton>
  );
}
const GREY = '#9E9E9E';

export function DashboardPage() {
  const nav = useNavigate();
  const { scope, setScope } = useScope();
  const { orgId } = useMe();
  const qc = useQueryClient();
  const [addingBuilding, setAddingBuilding] = useState(false);
  const deviations = useDeviations();
  const schedule = useSchedule();
  const installations = useInstallationsWithPlace();
  const [year, setYear] = useState(String(dayjs().year()));
  const inspections = useQuery({
    queryKey: ['inspections', 'year', year],
    queryFn: () => q<InspectionLite[]>(
      supabase.from('inspections').select('id, installation_id, status, started_at, completed_at, planned_year, planned_month, planned_date, schedule_task_id, created_at')
        .is('deleted_at', null).or(`planned_year.eq.${year},started_at.gte.${Number(year) - 1}-12-01,completed_at.gte.${year}-01-01`),
    ),
  });

  const placeById = useMemo(() => Object.fromEntries((installations.data ?? []).map((i) => [i.id, i])), [installations.data]);
  const devs = useMemo(() => (deviations.data ?? []).filter((d) => inScope(scope, d.installations)), [deviations.data, scope]);
  const tasks = useMemo(() => (schedule.data ?? []).filter((t) => t.active && inScope(scope, t.installations)), [schedule.data, scope]);

  const stats = useMemo(() => {
    const open = devs.filter((d) => d.status === 'apen');
    const sum = (l: typeof open) => l.reduce((s, d) => s + (d.cost_estimate ?? 0), 0);
    const byCat = (...c: string[]) => open.filter((d) => c.includes(categoryOf(d)));
    const closed = devs.length - open.length;
    return {
      open, openSum: sum(open), sev3: byCat('3'), sev2: byCat('2'), sev1: byCat('1'), other: byCat('annet', 'observasjon', 'anbefaling'),
      overdue: open.filter((d) => isOverdue(d)), closed, closedPct: devs.length ? Math.round((closed / devs.length) * 100) : 0, total: devs.length, sum,
    };
  }, [devs]);

  const chart: MonthBucket[] = useMemo(() => {
    const y = Number(year);
    const buckets = Array.from({ length: 12 }, (_, m) => ({ month: m, done: 0, ongoing: 0, planned: 0 }));
    const plannedTasks = new Set<string>();
    for (const k of inspections.data ?? []) {
      if (!inScope(scope, placeById[k.installation_id])) continue;
      if (k.status === 'planlagt') {
        if (k.schedule_task_id) plannedTasks.add(k.schedule_task_id);
        const py = k.planned_date ? dayjs(k.planned_date).year() : k.planned_year;
        const pm = k.planned_date ? dayjs(k.planned_date).month() : (k.planned_month ?? 1) - 1;
        if (py === y) buckets[pm].planned++;
        continue;
      }
      const when = dayjs(k.status === 'fullfort' && k.completed_at ? k.completed_at : (k.started_at ?? k.created_at));
      if (when.year() !== y) continue;
      if (k.status === 'fullfort') buckets[when.month()].done++;
      else buckets[when.month()].ongoing++;
    }
    for (const t of tasks) {
      if (!t.next_due || plannedTasks.has(t.id)) continue; // allerede planlagt som kontroll
      const d = dayjs(t.next_due);
      if (d.year() === y) buckets[d.month()].planned++;
    }
    return buckets;
  }, [inspections.data, tasks, placeById, scope, year]);

  const customerBuildings = useQuery({
    queryKey: ['buildings', 'customer', scope.kind === 'customer' ? scope.id : null],
    enabled: scope.kind === 'customer',
    queryFn: () => q<Building[]>(supabase.from('buildings').select('id').eq('customer_id', (scope as { id: string }).id).is('deleted_at', null)),
  });
  if (deviations.isLoading || schedule.isLoading) return <Loading what="oversikten" />;
  const toDev = (params: string) => nav(`/avvik?${params}`);
  const nowYear = dayjs().year();

  return (
    <>
      {scope.kind === 'building' ? <BuildingHero id={scope.id} />
        : scope.kind === 'customer' ? <CustomerHero id={scope.id} onAddBuilding={() => setAddingBuilding(true)} />
        : <PageHeader title={scope.kind === 'all' ? 'Oversikt' : scope.label.split(' › ').pop()}
          subtitle={scope.kind === 'all' ? undefined : scope.label}
          actions={scope.kind !== 'all' && (
            <Group gap="sm">
              <Anchor component={Link} to={scopeLink(scope)} size="sm">Åpne siden</Anchor>
            </Group>
          )} />}
      {scope.kind === 'customer' && customerBuildings.data?.length === 0 && (
        <Card withBorder mb="lg">
          <Group justify="space-between">
            <Text size="sm">Kunden har ingen bygg ennå. Opprett det første, så kan du legge inn anlegg og planlegge kontroller.</Text>
            <Button size="xs" leftSection={<IconPlus size={14} />} onClick={() => setAddingBuilding(true)}>Opprett bygg</Button>
          </Group>
        </Card>
      )}
      {scope.kind === 'customer' && (
        <FormModal opened={addingBuilding} onClose={() => setAddingBuilding(false)} title="Nytt bygg" fields={buildingFields} initial={pick(null, buildingFields)}
          onSubmit={async (v) => {
            const b = await insertRow<Building>('buildings', orgId, { ...blanksToNull(v), customer_id: scope.id });
            await qc.invalidateQueries({ queryKey: ['buildings'] });
            notifyOk('Bygget er opprettet');
            // Velg bygget i treet, så man kan gå rett videre til anlegg og kontroll
            setScope({ kind: 'building', id: b.id, label: `${scope.label} › ${b.name}` });
          }} />
      )}

      <Grid gutter="md" mb="lg">
        <Grid.Col span={{ base: 12, lg: 8 }}>
          <OurWork devs={devs} tasks={tasks} />
        </Grid.Col>
        <Grid.Col span={{ base: 12, lg: 4 }}>
          <SimpleGrid cols={2} spacing="xs">
            <Tile filled={stats.open.length > 0} color={stats.open.length ? BRAND.red : GREY} value={stats.open.length} label="Åpne avvik" sub={`Kostnad ${fmtMoney(stats.openSum)}`} onClick={() => toDev('status=apen')} />
            <Tile color={stats.overdue.length ? '#C62828' : GREY} value={stats.overdue.length} label="Passert frist" sub="Ikke utbedret" onClick={() => toDev('status=apen&forfalt=1')} />
            <Tile color="#E65100" value={stats.sev3.length} label="Haster" sub={`Grad 3 · ${fmtMoney(stats.sum(stats.sev3))}`} onClick={() => toDev('status=apen&kat=3')} />
            <Tile color="#2E7D32" value={`${stats.closedPct} %`} label="Utbedret" sub={`${stats.closed} av ${stats.total}`} onClick={() => toDev('status=utbedret')} />
          </SimpleGrid>
          <Text size="xs" c="dimmed" mt={6}>Grad 2: {stats.sev2.length} · grad 1: {stats.sev1.length} · annet: {stats.other.length}</Text>
        </Grid.Col>
      </Grid>

      {scope.kind !== 'all' && <RecentInspections />}

      <Card withBorder mb="lg">
        <Group justify="space-between" mb="sm">
          <Title order={4}>Kontroller {year}</Title>
          <Select size="xs" w={100} value={year} onChange={(v) => setYear(v ?? String(nowYear))} allowDeselect={false}
            data={[nowYear - 2, nowYear - 1, nowYear, nowYear + 1].map(String)} />
        </Group>
        <Text size="sm" c="dimmed" mb="md">Utført = fullførte kontroller · Pågår = startet i appen, ikke fullført · Planlagt = planlagte kontroller og forfall i årshjulet</Text>
        {inspections.isLoading ? <Loader size="sm" /> : <ControlsChart data={chart} />}
      </Card>
    </>
  );
}

/** Bygg valgt i treet: forsidebilde, adresse, kontakt, anlegg og neste/siste kontroll. */
/** Infofelt for valgt kunde: logo/kart, kontakt og kundeansvarlig. Trykk åpner kunden. */
function CustomerHero({ id, onAddBuilding }: { id: string; onAddBuilding: () => void }) {
  const nav = useNavigate();
  const customer = useQuery({ queryKey: ['customer', id], queryFn: () => q<Customer>(supabase.from('customers').select('*').eq('id', id).single()) });
  const buildings = useQuery({ queryKey: ['buildings', 'customer-geo', id], queryFn: () => q<Building[]>(supabase.from('buildings').select('*').eq('customer_id', id).is('deleted_at', null)) });
  const points = useBuildingPoints(buildings.data);
  const profiles = useProfiles();
  const c = customer.data;
  if (!c) return <Loader size="sm" mb="md" />;
  const am = (profiles.data ?? []).find((x) => x.id === c.account_manager_id);
  const light = { c: '#C4CADB' } as const;
  return (
    <Group align="stretch" gap="lg" mb="lg" wrap="wrap" p="md" bg={BRAND.navy} style={{ borderRadius: 12, position: 'relative', overflow: 'hidden', cursor: 'pointer' }}
      title="Åpne kunden"
      onClick={(e) => {
        const t = e.target as HTMLElement;
        if (!e.currentTarget.contains(t) || t.closest('button, a, input, [role="button"], [role="menuitem"], .mantine-Badge-root, .leaflet-container, .mantine-SegmentedControl-root')) return;
        nav(`/kunder/${id}`);
      }}>
      <QMark style={{ width: 300, height: 300, right: -30, top: -50 }} />
      <MediaOrMap mediaLabel="Logo" points={points.data} dark media={<CustomerLogo customer={c} />} />
      <Stack gap={2} style={{ flex: 1, minWidth: 260, position: 'relative' }}>
        <Title order={2} c="white">{c.name}</Title>
        {c.org_no && <Text size="sm" {...light}>Org.nr {c.org_no}</Text>}
        {c.invoice_address && <Text size="sm" {...light} style={{ whiteSpace: 'pre-line' }}>{c.invoice_address}</Text>}
        {(c.contact_name || c.contact_phone) && <Text size="sm" {...light}>Kontakt: {[c.contact_name, c.contact_phone, c.contact_email].filter(Boolean).join(' · ')}</Text>}
        {am && <Text size="sm" {...light}>Kundeansvarlig: {am.full_name ?? am.email}</Text>}
        <Text size="sm" fw={600} c="white" mt={8}>{buildings.data?.length ?? 0} bygg</Text>
        <Group gap="xs" mt={6}>
          <Button size="xs" variant="white" color="dark" leftSection={<IconPlus size={14} />} onClick={onAddBuilding}>Nytt bygg</Button>
        </Group>
      </Stack>
    </Group>
  );
}

function BuildingHero({ id }: { id: string }) {
  const nav = useNavigate();
  const { setScope } = useScope();
  // Egen nøkkel: byggesiden bruker ['building', id] med kunden innebygd (samme nøkkel ga byggesiden data uten kunde → krasj)
  const building = useQuery({ queryKey: ['building', id, 'hero'], queryFn: () => q<Building>(supabase.from('buildings').select('*').eq('id', id).single()) });
  const customer = useQuery({
    queryKey: ['customer', building.data?.customer_id], enabled: !!building.data,
    queryFn: () => q<Customer>(supabase.from('customers').select('*').eq('id', building.data!.customer_id).single()),
  });
  const covers = useQuery({
    queryKey: ['covers', id],
    queryFn: () => q<Attachment[]>(supabase.from('attachments').select('*').eq('building_id', id).eq('kind', 'forside').is('deleted_at', null).order('created_at', { ascending: false })),
  });
  const urls = useSignedUrls(covers.data?.slice(0, 1));
  const { orgId } = useMe();
  const qc = useQueryClient();
  const [uploading, setUploading] = useState(false);
  const [cropping, setCropping] = useState(false);
  /** Forsidebilde: komprimeres som andre bilder (lengste side 2000 px, JPEG). */
  async function uploadCover(f: File | null) {
    if (!f) return;
    setUploading(true);
    try { await uploadPhoto(orgId, { table: 'buildings', id }, f, 'forside'); notifyOk('Forsidebildet er lastet opp'); await qc.invalidateQueries({ queryKey: ['covers', id] }); }
    catch (e) { notifyError(e); } finally { setUploading(false); }
  }
  const points = useBuildingPoints(building.data ? [building.data] : undefined);
  const profiles = useProfiles();
  const installations = useInstallationsWithPlace();
  const deviations = useDeviations();
  const schedule = useSchedule();
  const inspections = useInspections();
  const b = building.data;
  if (!b) return <Loader size="sm" mb="md" />;
  const insts = (installations.data ?? []).filter((i) => i.building_id === id);
  const openDevs = (instId: string) => (deviations.data ?? []).filter((d) => d.installation_id === instId && d.status === 'apen' && d.kind !== 'observasjon' && d.kind !== 'anbefaling');
  // Anlegg med åpne avvik først (mest alvorlige øverst); resten bak «Alle anlegg»
  const RANK: Record<string, number> = { '3': 0, '2': 1, '1': 2, annet: 3 };
  const withDevs = insts.map((i) => {
    const ds = openDevs(i.id);
    const worst = ds.map((d) => categoryOf(d)).sort((a, b) => (RANK[a] ?? 9) - (RANK[b] ?? 9))[0];
    return { inst: i, count: ds.length, worst };
  }).filter((x) => x.count > 0).sort((a, b) => (RANK[a.worst] ?? 9) - (RANK[b.worst] ?? 9) || b.count - a.count);
  const DOT: Record<string, string> = { '3': 'var(--mantine-color-red-6)', '2': 'var(--mantine-color-orange-6)', '1': 'var(--mantine-color-yellow-6)', annet: 'var(--mantine-color-gray-5)' };
  const SHOW = 4;
  // Anleggsnavn, med fag bare når navnet ikke allerede sier det
  const instName = (i: (typeof insts)[number]) => {
    const fag = disciplineLabel(i.discipline);
    return i.name.toLowerCase().includes(fag.toLowerCase()) ? i.name : `${i.name} · ${fag}`;
  };
  const pick = (i: (typeof insts)[number]) => setScope({ kind: 'installation', id: i.id, label: `${c?.name ?? ''} › ${b!.name} › ${i.name}` });
  // Neste kontroll: årshjul og planlagte kontroller
  const nextCandidates = [
    ...(schedule.data ?? []).filter((t) => t.active && t.next_due && insts.some((i) => i.id === t.installation_id))
      .map((t) => ({ key: t.next_due!, label: fmtDate(t.next_due) })),
    ...(inspections.data ?? []).filter((k) => k.status === 'planlagt' && k.deleted_at == null && insts.some((i) => i.id === k.installation_id))
      .map((k) => ({ key: k.planned_date ?? (k.planned_year ? `${k.planned_year}-${String(k.planned_month ?? 1).padStart(2, '0')}-01` : '9999'), label: plannedLabel(k) })),
  ].sort((x, y) => x.key.localeCompare(y.key));
  const next = nextCandidates[0];
  const last = (inspections.data ?? []).filter((k) => k.status === 'fullfort' && k.completed_at && insts.some((i) => i.id === k.installation_id))
    .map((k) => k.completed_at!).sort().pop();
  const cover = covers.data?.[0] ? urls.data?.[covers.data[0].storage_path] : null;
  const c = customer.data;
  const light = { c: '#C4CADB' } as const;
  return (
    <Group align="stretch" gap="lg" mb="lg" wrap="wrap" p="md" bg={BRAND.navy} style={{ borderRadius: 12, position: 'relative', overflow: 'hidden', cursor: 'pointer' }}
      title="Åpne bygget"
      onClick={(e) => {
        // Trykk i feltet åpner bygget; knapper/merker (anlegg, menyer) og nedtrekksmenyer (portal) har egne handlinger
        const t = e.target as HTMLElement;
        if (!e.currentTarget.contains(t) || t.closest('button, a, input, [role="button"], [role="menuitem"], .mantine-Badge-root, .leaflet-container, .mantine-SegmentedControl-root')) return;
        nav(`/bygg/${id}`);
      }}>
      <QMark style={{ width: 300, height: 300, right: -30, top: -50 }} />
      <MediaOrMap mediaLabel="Bilde" points={points.data} dark media={
        <FileButton accept="image/*" onChange={uploadCover}>
          {(props) => (
            <UnstyledButton {...props} className="ik-cover" w={260} h={150} title={cover ? 'Bytt forsidebilde' : 'Last opp forsidebilde'}
              style={{ position: 'relative', borderRadius: 'var(--mantine-radius-md)', overflow: 'hidden', display: 'block' }}>
              {cover
                ? <Image src={cover} w={260} h={150} radius="md" fit="cover" alt="Bygget" />
                : <Paper withBorder w={260} h={150} radius="md" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                    <IconCamera size={22} color="var(--mantine-color-dimmed)" />
                    <Text size="sm" c="dimmed">{uploading ? 'Laster opp …' : 'Last opp forsidebilde'}</Text>
                  </Paper>}
              {cover && <span className="ik-cover-hint">{uploading ? 'Laster opp …' : 'Bytt bilde'}</span>}
              {cover && (
                <ActionIcon component="span" role="button" variant="filled" color="dark" size="sm" aria-label="Juster utsnitt" title="Juster utsnitt (zoom og flytt)"
                  style={{ position: 'absolute', right: 8, bottom: 8, opacity: 0.85 }}
                  onClick={(e: React.MouseEvent) => { e.preventDefault(); e.stopPropagation(); setCropping(true); }}>
                  <IconCrop size={14} />
                </ActionIcon>
              )}
            </UnstyledButton>
          )}
        </FileButton>} />
      {cropping && coverOriginal(covers.data) && (
        <CoverEditor buildingId={id} original={coverOriginal(covers.data)!} onClose={() => setCropping(false)} onSaved={() => qc.invalidateQueries({ queryKey: ['covers', id] })} />
      )}
      <Stack gap={2} style={{ flex: 1, minWidth: 260, position: 'relative' }}>
        <Title order={2} c="white">{b.name}</Title>
        <Text size="sm" {...light}>{[b.address, [b.postal_code, b.city].filter(Boolean).join(' ')].filter(Boolean).join(', ') || 'Ingen adresse'}{c ? ` · ${c.name}` : ''}</Text>
        {/* Byggets kontaktperson (f.eks. forvalter) først, ellers kundens */}
        {(b.contact_name || b.contact_phone)
          ? <Text size="sm" {...light}>Kontakt: {[b.contact_name, b.contact_phone, b.contact_email].filter(Boolean).join(' · ')}</Text>
          : c && (c.contact_name || c.contact_phone) && <Text size="sm" {...light}>Kontakt: {[c.contact_name, c.contact_phone].filter(Boolean).join(' · ')}</Text>}
        {(() => { const am = b.account_manager_id ?? c?.account_manager_id; const p = (profiles.data ?? []).find((x) => x.id === am);
          return p ? <Text size="sm" {...light}>Kundeansvarlig: {p.full_name ?? p.email}</Text> : null; })()}
        <Text size="sm" fw={600} c="white" mt={8}>
          {insts.length} anlegg{withDevs.length ? ` · ${withDevs.length} med åpne avvik` : ' · ingen åpne avvik'}
        </Text>
        <Group gap={6} mt={6}>
          {withDevs.slice(0, SHOW).map(({ inst: i, count, worst }) => (
            <Badge key={i.id} variant="default" size="lg" radius="xl" tt="none" fw={500} style={{ cursor: 'pointer' }} onClick={() => pick(i)}
              leftSection={<span style={{ display: 'inline-block', width: 8, height: 8, borderRadius: 4, background: DOT[worst] ?? DOT.annet }} />}>
              {instName(i)} · {count} avvik
            </Badge>
          ))}
          {insts.length > 0 && (
            <Menu position="bottom-start" withinPortal>
              <Menu.Target>
                <Badge variant="default" size="lg" radius="xl" tt="none" fw={500} style={{ cursor: 'pointer' }}>
                  {withDevs.length > SHOW ? `+${withDevs.length - SHOW} til · ` : ''}Alle anlegg ({insts.length}) ▾
                </Badge>
              </Menu.Target>
              <Menu.Dropdown>
                <ScrollArea.Autosize mah={360} type="auto">
                  {[...insts].sort((x, y) => instName(x).localeCompare(instName(y), 'nb')).map((i) => {
                    const n = openDevs(i.id).length;
                    return (
                      <Menu.Item key={i.id} onClick={() => pick(i)} rightSection={n ? <Text size="xs" c="dimmed">{n} avvik</Text> : null}>
                        {instName(i)}
                      </Menu.Item>
                    );
                  })}
                </ScrollArea.Autosize>
              </Menu.Dropdown>
            </Menu>
          )}
          <Badge variant="default" size="lg" radius="xl" tt="none" fw={500} style={{ cursor: 'pointer' }} onClick={() => nav(`/bygg/${id}`)}>Åpne bygget ↗</Badge>
        </Group>
        <Group gap={6} mt={4}>
          <Badge variant="outline" color="#8D99AE" c="white" size="lg" radius="xl" tt="none" fw={500}>Neste kontroll: {next ? next.label : '–'}</Badge>
          <Badge variant="outline" color="#8D99AE" c="white" size="lg" radius="xl" tt="none" fw={500}>Siste kontroll: {last ? fmtDate(last) : '–'}</Badge>
        </Group>
      </Stack>
    </Group>
  );
}

type RecentCtx = { devCount: (id: string) => number; who: (id: string | null) => string };
const STATUS_RANK: Record<string, number> = { utkast: 0, planlagt: 1, fullfort: 2 };
const nameOf = (k: Inspection & { installations?: { name?: string } | null }) => `${k.title ?? ''} ${k.installations?.name ?? ''}`.trim();
/** Sorteringer for «Siste kontroller». Status: pågår før fullført. Navn: kontrolltittel og anlegg, A–Å. */
const RECENT_SORTS = {
  status: { label: 'Status', cmp: (a: Inspection, b: Inspection) => (STATUS_RANK[a.status] ?? 9) - (STATUS_RANK[b.status] ?? 9) },
  navn: { label: 'Navn', cmp: (a: Inspection, b: Inspection) => nameOf(a).localeCompare(nameOf(b), 'nb', { numeric: true }) },
  dato: { label: 'Dato (nyest)', cmp: (a: Inspection, b: Inspection) => (b.completed_at ?? b.started_at ?? '').localeCompare(a.completed_at ?? a.started_at ?? '') },
  avvik: { label: 'Avvik (flest)', cmp: (a: Inspection, b: Inspection, c: RecentCtx) => c.devCount(b.id) - c.devCount(a.id) },
  utfort: { label: 'Utført av', cmp: (a: Inspection, b: Inspection, c: RecentCtx) => c.who(a.performed_by).localeCompare(c.who(b.performed_by), 'nb') },
} satisfies Record<string, { label: string; cmp: (a: Inspection, b: Inspection, c: RecentCtx) => number }>;
type RecentSort = keyof typeof RECENT_SORTS;
const RECENT_SORT_KEY = 'ik.siste.sort';

/** Siste kontroller i valgt utvalg (kunde, bygg eller anlegg). */
function RecentInspections() {
  const nav = useNavigate();
  const { scope } = useScope();
  const inspections = useInspections();
  const profiles = useProfiles();
  const deviations = useDeviations();
  const [sort, setSortState] = useState<[RecentSort, RecentSort]>(() => {
    try { const v = JSON.parse(localStorage.getItem(RECENT_SORT_KEY) ?? 'null'); if (Array.isArray(v) && v.every((x) => x in RECENT_SORTS)) return v as [RecentSort, RecentSort]; } catch { /* privat modus */ }
    return ['status', 'navn'];
  });
  const setSort = (v: [RecentSort, RecentSort]) => { setSortState(v); try { localStorage.setItem(RECENT_SORT_KEY, JSON.stringify(v)); } catch { /* privat modus */ } };
  // Klikk på en kolonne: den blir første sortering, den forrige blir nummer to
  const byColumn = (k: RecentSort) => setSort(k === sort[0] ? sort : [k, sort[0]]);
  const devCount = (id: string) => (deviations.data ?? []).filter((d) => d.inspection_id === id).length;
  // De siste seks (etter dato) i utvalget, deretter sortert som valgt
  const latest = (inspections.data ?? []).filter((k) => inScope(scope, k.installations) && k.status !== 'planlagt')
    .sort((a, b) => (b.completed_at ?? b.started_at ?? '').localeCompare(a.completed_at ?? a.started_at ?? '')).slice(0, 6);
  const ctx = { devCount, who: (id: string | null) => profileName(profiles.data, id) };
  const rows = [...latest].sort((a, b) => RECENT_SORTS[sort[0]].cmp(a, b, ctx) || RECENT_SORTS[sort[1]].cmp(a, b, ctx)
    || (b.completed_at ?? b.started_at ?? '').localeCompare(a.completed_at ?? a.started_at ?? ''));
  if (!rows.length) return null;
  const th = (k: RecentSort, label: string) => (
    <Table.Th style={{ cursor: 'pointer', userSelect: 'none', whiteSpace: 'nowrap' }} onClick={() => byColumn(k)} aria-sort={sort[0] === k ? 'ascending' : undefined}>
      {label}{sort[0] === k ? ' ▾' : sort[1] === k ? ' ▿' : ''}
    </Table.Th>
  );
  const opts = Object.entries(RECENT_SORTS).map(([value, x]) => ({ value, label: x.label }));
  return (
    <>
      <Group justify="space-between" align="flex-end" mb="xs" wrap="wrap">
        <Title order={4}>Siste kontroller</Title>
        <Group gap="xs">
          <Select size="xs" w={150} aria-label="Sorter etter" data={opts} value={sort[0]} allowDeselect={false}
            leftSection={<Text size="xs" c="dimmed" pl={6}>1.</Text>} onChange={(v) => v && setSort([v as RecentSort, v === sort[1] ? sort[0] : sort[1]])} />
          <Select size="xs" w={150} aria-label="Deretter etter" data={opts.filter((o) => o.value !== sort[0])} value={sort[1]} allowDeselect={false}
            leftSection={<Text size="xs" c="dimmed" pl={6}>2.</Text>} onChange={(v) => v && setSort([sort[0], v as RecentSort])} />
        </Group>
      </Group>
      <Paper withBorder mb="lg" style={{ overflow: 'hidden' }}>
        <CardTable minWidth={600}><Table highlightOnHover verticalSpacing={6}>
          <Table.Thead><Table.Tr>{th('navn', 'Kontroll')}{th('status', 'Status')}{th('dato', 'Dato')}{th('avvik', 'Avvik')}{th('utfort', 'Utført av')}</Table.Tr></Table.Thead>
          <Table.Tbody>
            {rows.map((k) => (
              <Table.Tr key={k.id} style={{ cursor: 'pointer', background: inspectionRowBg(k.status) }} onClick={() => nav(`/kontroller/${k.id}`)}>
                <Table.Td style={{ borderLeft: inspectionEdge(k.status) }}>
                  <Text size="sm" fw={600} span>{controlNumber(k)} {k.title ?? 'Kontroll'}</Text>
                  <Text size="sm" c="dimmed" span> · {k.installations?.name}</Text>
                </Table.Td>
                <Table.Td><InspectionStatusBadge status={k.status} /></Table.Td>
                <Table.Td>{fmtDate(k.completed_at ?? k.started_at)}</Table.Td>
                <Table.Td>{devCount(k.id)}</Table.Td>
                <Table.Td>{profileName(profiles.data, k.performed_by)}</Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table></CardTable>
      </Paper>
    </>
  );
}

/** Når en kontroll skal utføres: dato, ellers første dag i planlagt måned. */
const plannedDay = (k: Inspection) =>
  k.planned_date ?? (k.planned_year ? `${k.planned_year}-${String(k.planned_month ?? 1).padStart(2, '0')}-01` : null);

type Line = { key: string; title: string; sub: string; when: string | null; late: boolean; right?: ReactNode; onClick: () => void };

/**
 * «Vårt arbeid»: det firmaet selv har forpliktet seg til – kontroller som forfaller, åpne ordre og avvik
 * som er tildelt en av våre brukere eller ligger i en ordre. Kundenes øvrige avvik vises bare som tall.
 * «Mine» viser bare det som er tildelt innlogget bruker.
 */
function OurWork({ devs, tasks }: { devs: DeviationWithPlace[]; tasks: NonNullable<ReturnType<typeof useSchedule>['data']> }) {
  const nav = useNavigate();
  const { userId } = useMe();
  const { scope } = useScope();
  const inspections = useInspections();
  const orders = useOrders();
  const orderIn = useOrderInScope();
  const profiles = useProfiles();
  const [mine, setMine] = useState(() => { try { return localStorage.getItem('ik.vaart.mine') !== 'alle'; } catch { return true; } });
  const setMineSaved = (v: boolean) => { setMine(v); try { localStorage.setItem('ik.vaart.mine', v ? 'mine' : 'alle'); } catch { /* privat modus */ } };
  const { setScope } = useScope();
  const customers = useCustomers();
  const bAm = useQuery({ queryKey: ['buildings', 'am'], queryFn: () => q<Pick<Building, 'id' | 'name' | 'customer_id' | 'account_manager_id'>[]>(supabase.from('buildings').select('id, name, customer_id, account_manager_id').is('deleted_at', null)) });
  // Bygg der jeg er kundeansvarlig (byggets ansvarlige, ellers kundens)
  const myBuildings = useMemo(() => {
    const cAm = new Map((customers.data ?? []).map((c) => [c.id, c.account_manager_id ?? null]));
    return new Set((bAm.data ?? []).filter((b) => (b.account_manager_id ?? cAm.get(b.customer_id)) === userId).map((b) => b.id));
  }, [customers.data, bAm.data, userId]);
  const onMine = (inst: { building_id?: string; buildings?: { id: string } | null } | null | undefined) => !!inst && myBuildings.has(inst.buildings?.id ?? inst.building_id ?? '');
  const today = dayjs().format('YYYY-MM-DD');
  const horizon = dayjs().add(30, 'day').format('YYYY-MM-DD');

  // Kontroller: pågående + planlagte til og med 30 dager frem (også forfalte), og årshjulsforfall som ikke er planlagt ennå
  const insp = (inspections.data ?? []).filter((k) => inScope(scope, k.installations) && k.status !== 'fullfort'
    && (!mine || k.performed_by === userId || k.responsible_id === userId || onMine(k.installations))
    && (k.status === 'utkast' || (plannedDay(k) ?? '9') <= horizon));
  const planned = new Set((inspections.data ?? []).filter((k) => k.status === 'planlagt' && k.schedule_task_id).map((k) => k.schedule_task_id));
  const taskLines = tasks.filter((t) => t.next_due && t.next_due <= horizon && !planned.has(t.id) && (!mine || t.assigned_to === userId));
  const controls: Line[] = [
    ...insp.map((k) => ({
      key: k.id, title: `${controlNumber(k)} ${k.title ?? 'Kontroll'}`, sub: `${placeLabel(k.installations)} · ${profileName(profiles.data, k.performed_by)}`,
      when: k.status === 'utkast' ? null : plannedDay(k), late: k.status !== 'utkast' && (plannedDay(k) ?? '9') < today,
      right: k.status === 'utkast' ? <Badge size="sm" variant="light" color="red">Pågår</Badge> : undefined, onClick: () => nav(`/kontroller/${k.id}`),
    })),
    ...taskLines.map((t) => ({
      key: t.id, title: t.title, sub: `${placeLabel(t.installations)} · ikke planlagt`, when: t.next_due, late: t.next_due! < today,
      onClick: () => nav(`/anlegg/${t.installation_id}`),
    })),
  ].sort((a, b) => (a.when ?? '0').localeCompare(b.when ?? '0'));

  // Ordre: åpne, med frist
  const ord = (orders.data ?? []).filter((o) => o.status === 'apen' && orderIn(o) && (!mine || o.assignee_id === userId || (o.building_id != null && myBuildings.has(o.building_id))));
  const orderLines: Line[] = ord.sort((a, b) => (a.due_date ?? '9').localeCompare(b.due_date ?? '9')).map((o) => {
    const inOrder = devs.filter((d) => d.work_order_id === o.id);
    return { key: o.id, title: `${orderNumber(o)} ${o.title}`, sub: `${profileName(profiles.data, o.assignee_id)} · ${inOrder.length} åpne avvik`,
      when: o.due_date, late: !!o.due_date && o.due_date < today, onClick: () => nav(`/ordre/${o.id}`) };
  });

  // Avvik tildelt oss: en av våre brukere er ansvarlig, eller avviket ligger i en ordre
  const myOrders = new Set((orders.data ?? []).filter((o) => o.assignee_id === userId).map((o) => o.id));
  const assigned = devs.filter((d) => d.status === 'apen' && (d.responsible_profile_id || d.work_order_id)
    && (!mine || d.responsible_profile_id === userId || (d.work_order_id != null && myOrders.has(d.work_order_id)) || onMine(d.installations)));
  const devLines: Line[] = assigned.sort((a, b) => (a.due_date ?? '9').localeCompare(b.due_date ?? '9')).map((d) => ({
    key: d.id, title: `${devNumber(d)} ${d.title}`, sub: placeLabel(d.installations), when: d.due_date, late: isOverdue(d),
    right: <SeverityBadge d={d} />, onClick: () => nav(`/avvik?vis=${d.id}`),
  }));

  // «Alle»: ingen lange lister – bare byggene som trenger oppmerksomhet (haster eller passert frist)
  const attention = useMemo(() => {
    const m = new Map<string, { id: string; name: string; customer: string; urgent: number; overdue: number }>();
    for (const d of devs) {
      if (d.status !== 'apen') continue;
      const b = d.installations?.buildings; if (!b) continue;
      const urgent = categoryOf(d) === '3', late = isOverdue(d);
      if (!urgent && !late) continue;
      const e = m.get(b.id) ?? { id: b.id, name: b.name, customer: b.customers?.name ?? '', urgent: 0, overdue: 0 };
      if (urgent) e.urgent++; if (late) e.overdue++;
      m.set(b.id, e);
    }
    return [...m.values()].sort((a, b) => b.urgent - a.urgent || b.overdue - a.overdue).slice(0, 5);
  }, [devs]);

  const groups = [
    { title: 'Mine kontroller – forfalte og neste 30 dager', lines: controls, empty: 'Ingen kontroller på deg de neste 30 dagene', all: '/kontroller' },
    { title: 'Mine ordre', lines: orderLines, empty: 'Ingen åpne ordre', all: '/ordre' },
    { title: 'Avvik å følge opp', lines: devLines, empty: 'Ingen avvik tildelt deg eller på dine kunder', all: '/avvik' },
  ];
  const SHOW = 5;
  return (
    <Card withBorder p="md">
      <Group justify="space-between" mb="sm">
        <Title order={3}>{mine ? 'Mitt arbeid' : 'Hele firmaet'}</Title>
        <SegmentedControl size="xs" value={mine ? 'mine' : 'alle'} onChange={(v) => setMineSaved(v === 'mine')}
          data={[{ value: 'mine', label: 'Mine' }, { value: 'alle', label: 'Alle' }]} />
      </Group>
      {!mine ? (
        <Stack gap={4}>
          <Text fw={700} size="sm">Trenger oppmerksomhet</Text>
          <Text size="xs" c="dimmed" mb={4}>Byggene med flest avvik som haster eller har passert frist. Tallene til høyre viser hele bildet.</Text>
          {attention.length === 0 && <Text size="sm" c="dimmed">Ingen bygg med avvik som haster eller har passert frist 👍</Text>}
          {attention.map((a) => (
            <UnstyledButton key={a.id} w="100%" py={6} style={{ borderTop: '1px solid var(--mantine-color-gray-2)' }}
              onClick={() => setScope({ kind: 'building', id: a.id, label: `${a.customer} › ${a.name}` })}>
              <Group justify="space-between" wrap="nowrap">
                <div style={{ minWidth: 0 }}><Text size="sm" fw={500} truncate>{a.name}</Text><Text size="xs" c="dimmed" truncate>{a.customer}</Text></div>
                <Group gap={6} wrap="nowrap">
                  {a.urgent > 0 && <Badge color="red" variant="light">{a.urgent} haster</Badge>}
                  {a.overdue > 0 && <Badge color="orange" variant="light">{a.overdue} passert frist</Badge>}
                </Group>
              </Group>
            </UnstyledButton>
          ))}
        </Stack>
      ) : <Stack gap="md">
        {groups.map((g) => (
          <div key={g.title}>
            <Group justify="space-between" mb={2}>
              <Text fw={700} size="sm">{g.title} · {g.lines.length}{g.lines.some((l) => l.late) && <Text span c="red.7" fw={700}> ({g.lines.filter((l) => l.late).length} forfalt)</Text>}</Text>
              {g.lines.length > SHOW && g.all && <Anchor size="sm" component={Link} to={g.all}>Se alle →</Anchor>}
            </Group>
            {g.lines.length === 0 && <Text size="sm" c="dimmed">{g.empty}</Text>}
            {g.lines.slice(0, SHOW).map((l) => (
              <UnstyledButton key={l.key} onClick={l.onClick} w="100%" py={6} style={{ borderTop: '1px solid var(--mantine-color-gray-2)' }}>
                <Group justify="space-between" wrap="wrap" gap="sm">
                  <div style={{ minWidth: 0, flex: '1 1 180px' }}>
                    <Text size="sm" fw={500} truncate>{l.title}</Text>
                    <Text size="xs" c="dimmed" truncate>{l.sub}</Text>
                  </div>
                  <Group gap={6} wrap="nowrap" ml="auto">
                    {l.when && <Text size="xs" c={l.late ? 'red.7' : 'dimmed'} fw={l.late ? 600 : 400} style={{ whiteSpace: 'nowrap' }}>{l.late ? 'Forfalt ' : ''}{fmtDate(l.when)}</Text>}
                    {l.right}
                  </Group>
                </Group>
              </UnstyledButton>
            ))}
          </div>
        ))}
      </Stack>}
    </Card>
  );
}
