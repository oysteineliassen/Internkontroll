import { Anchor, Badge, Card, Grid, Group, Image, Loader, Paper, Select, SimpleGrid, Stack, Table, Text, Title, UnstyledButton } from '@mantine/core';
import { useQuery } from '@tanstack/react-query';
import dayjs from 'dayjs';
import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { BRAND } from '../components/Nav';
import { InspectionStatusBadge } from '../components/Ui';
import { useSignedUrls } from '../lib/photos';
import { useInspections } from './Inspections';
import { ControlsChart, type MonthBucket } from '../components/ControlsChart';
import { PageHeader, SeverityBadge } from '../components/Ui';
import { categoryOf, categoryRank, controlNumber, devNumber, disciplineLabel, dueState, fmtDate, fmtMoney, isOverdue } from '../lib/labels';
import { placeLabel, profileName, q, useInstallationsWithPlace, useProfiles } from '../lib/queries';
import { inScope, scopeLink, useScope } from '../lib/scope';
import { supabase } from '../lib/supabase';
import type { Attachment, Building, Customer, Inspection } from '../lib/types';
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
  const { scope } = useScope();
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
    const open = devs.filter((d) => d.status !== 'lukket');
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

  if (deviations.isLoading || schedule.isLoading) return <Loader />;
  const due = tasks.filter((t) => ['overdue', 'soon'].includes(dueState(t.next_due)));
  const toDev = (params: string) => nav(`/avvik?${params}`);
  const nowYear = dayjs().year();

  return (
    <>
      {scope.kind === 'building' ? <BuildingHero id={scope.id} />
        : <PageHeader title={scope.kind === 'all' ? 'Oversikt' : scope.label.split(' › ').pop()}
          subtitle={scope.kind === 'all' ? 'Alle kunder – velg en kunde eller et bygg til venstre for å se bare det' : scope.label}
          actions={scope.kind !== 'all' && <Anchor component={Link} to={scopeLink(scope)} size="sm">Åpne siden</Anchor>} />}

      {scope.kind === 'building' && <Title order={4} mb="xs">Avvik</Title>}
      <SimpleGrid cols={{ base: 2, sm: 4, lg: 7 }} spacing="xs" mb="lg">
        <Tile filled={stats.open.length > 0} color={stats.open.length ? BRAND.red : GREY} value={stats.open.length} label="Åpne avvik" sub={`Kostnad ${fmtMoney(stats.openSum)}`} onClick={() => toDev('status=apen,utbedret')} />
        <Tile color="#C62828" value={stats.sev3.length} label="Haster" sub={`Grad 3 · ${fmtMoney(stats.sum(stats.sev3))}`} onClick={() => toDev('status=apen,utbedret&kat=3')} />
        <Tile color="#E65100" value={stats.sev2.length} label="Må utbedres" sub={`Grad 2 · ${fmtMoney(stats.sum(stats.sev2))}`} onClick={() => toDev('status=apen,utbedret&kat=2')} />
        <Tile color="#F9A825" value={stats.sev1.length} label="Bør utbedres" sub={`Grad 1 · ${fmtMoney(stats.sum(stats.sev1))}`} onClick={() => toDev('status=apen,utbedret&kat=1')} />
        {/* «Annet» = ikke gradert + observasjoner + anbefalinger */}
        <Tile color={GREY} value={stats.other.length} label="Annet" sub="Ikke gradert, obs., anb." onClick={() => toDev('status=apen,utbedret&kat=annet,observasjon,anbefaling')} />
        <Tile color={stats.overdue.length ? '#C62828' : GREY} value={stats.overdue.length} label="Passert frist" sub="Ikke lukket" onClick={() => toDev('status=apen,utbedret&forfalt=1')} />
        <Tile color="#2E7D32" value={`${stats.closedPct} %`} label="Lukket" sub={`${stats.closed} av ${stats.total}`} onClick={() => toDev('status=lukket')} />
      </SimpleGrid>

      {scope.kind !== 'all' && <RecentInspections />}

      <Card withBorder mb="lg">
        <Group justify="space-between" mb="sm">
          <Title order={3}>Kontroller {year}</Title>
          <Select size="xs" w={100} value={year} onChange={(v) => setYear(v ?? String(nowYear))} allowDeselect={false}
            data={[nowYear - 2, nowYear - 1, nowYear, nowYear + 1].map(String)} />
        </Group>
        <Text size="sm" c="dimmed" mb="md">Utført = fullførte kontroller · Pågår = startet i appen, ikke fullført · Planlagt = planlagte kontroller og forfall i årshjulet</Text>
        {inspections.isLoading ? <Loader size="sm" /> : <ControlsChart data={chart} />}
      </Card>

      <Grid>
        <Grid.Col span={{ base: 12, md: 6 }}>
          <Card withBorder>
            <Title order={4} mb="xs">Viktigste åpne avvik</Title>
            <Stack gap={6}>
              {[...stats.open].sort((a, b) => categoryRank(b) - categoryRank(a) || (a.due_date ?? '9').localeCompare(b.due_date ?? '9')).slice(0, 10).map((d) => (
                <Group key={d.id} justify="space-between" wrap="nowrap">
                  <div style={{ minWidth: 0 }}>
                    <Anchor component={Link} to={`/avvik/${d.id}`} size="sm">{devNumber(d)} {d.title}</Anchor>
                    <Text size="xs" c="dimmed" truncate>{placeLabel(d.installations)}</Text>
                  </div>
                  <Group gap={4} wrap="nowrap">
                    {isOverdue(d) && <Badge color="red" size="xs">Forfalt</Badge>}
                    <SeverityBadge d={d} />
                  </Group>
                </Group>
              ))}
              {stats.open.length === 0 && <Text c="dimmed" size="sm">Ingen åpne avvik</Text>}
            </Stack>
          </Card>
        </Grid.Col>
        <Grid.Col span={{ base: 12, md: 6 }}>
          <Card withBorder>
            <Title order={4} mb="xs">Årshjul – forfall neste 30 dager</Title>
            <Stack gap={6}>
              {due.slice(0, 10).map((t) => (
                <Group key={t.id} justify="space-between" wrap="nowrap">
                  <div style={{ minWidth: 0 }}>
                    <Anchor component={Link} to={`/anlegg/${t.installation_id}`} size="sm">{t.title}</Anchor>
                    <Text size="xs" c="dimmed" truncate>{placeLabel(t.installations)}</Text>
                  </div>
                  <Badge color={dueState(t.next_due) === 'overdue' ? 'red' : 'orange'} variant="light">{fmtDate(t.next_due)}</Badge>
                </Group>
              ))}
              {due.length === 0 && <Text c="dimmed" size="sm">Ingenting forfaller de neste 30 dagene</Text>}
            </Stack>
          </Card>
        </Grid.Col>
      </Grid>
    </>
  );
}

/** Bygg valgt i treet: forsidebilde, adresse, kontakt, anlegg og neste/siste kontroll. */
function BuildingHero({ id }: { id: string }) {
  const nav = useNavigate();
  const { setScope } = useScope();
  const building = useQuery({ queryKey: ['building', id], queryFn: () => q<Building>(supabase.from('buildings').select('*').eq('id', id).single()) });
  const customer = useQuery({
    queryKey: ['customer', building.data?.customer_id], enabled: !!building.data,
    queryFn: () => q<Customer>(supabase.from('customers').select('*').eq('id', building.data!.customer_id).single()),
  });
  const covers = useQuery({
    queryKey: ['covers', id],
    queryFn: () => q<Attachment[]>(supabase.from('attachments').select('*').eq('building_id', id).eq('kind', 'forside').is('deleted_at', null).order('created_at', { ascending: false })),
  });
  const urls = useSignedUrls(covers.data?.slice(0, 1));
  const installations = useInstallationsWithPlace();
  const deviations = useDeviations();
  const schedule = useSchedule();
  const inspections = useInspections();
  const b = building.data;
  if (!b) return <Loader size="sm" mb="md" />;
  const insts = (installations.data ?? []).filter((i) => i.building_id === id);
  const openFor = (instId: string) => (deviations.data ?? []).filter((d) => d.installation_id === instId && d.status !== 'lukket').length;
  const next = (schedule.data ?? []).filter((t) => t.active && t.next_due && insts.some((i) => i.id === t.installation_id))
    .map((t) => t.next_due!).sort()[0];
  const last = (inspections.data ?? []).filter((k) => k.status === 'fullfort' && k.completed_at && insts.some((i) => i.id === k.installation_id))
    .map((k) => k.completed_at!).sort().pop();
  const cover = covers.data?.[0] ? urls.data?.[covers.data[0].storage_path] : null;
  const c = customer.data;
  return (
    <Group align="stretch" gap="lg" mb="lg" wrap="wrap">
      {cover
        ? <Image src={cover} w={260} h={150} radius="md" fit="cover" alt="Bygget" />
        : <Paper withBorder w={260} h={150} radius="md" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Text size="sm" c="dimmed">Ingen forsidebilde</Text></Paper>}
      <Stack gap={2} style={{ flex: 1, minWidth: 260 }}>
        <Title order={2}>{b.name}</Title>
        <Text size="sm" c="dimmed">{[b.address, [b.postal_code, b.city].filter(Boolean).join(' ')].filter(Boolean).join(', ') || 'Ingen adresse'}{c ? ` · ${c.name}` : ''}</Text>
        {c && (c.contact_name || c.contact_phone) && <Text size="sm" c="dimmed">Kontakt: {[c.contact_name, c.contact_phone].filter(Boolean).join(' · ')}</Text>}
        <Group gap={6} mt={8}>
          {insts.map((i) => (
            <Badge key={i.id} variant="default" size="lg" radius="xl" tt="none" fw={500} style={{ cursor: 'pointer' }}
              onClick={() => setScope({ kind: 'installation', id: i.id, label: `${c?.name ?? ''} › ${b.name} › ${i.name}` })}>
              {i.name} · {disciplineLabel(i.discipline)}{openFor(i.id) ? ` · ${openFor(i.id)} avvik` : ''}
            </Badge>
          ))}
          <Badge variant="default" size="lg" radius="xl" tt="none" fw={500} style={{ cursor: 'pointer' }} onClick={() => nav(`/bygg/${id}`)}>Åpne bygget ↗</Badge>
        </Group>
        <Group gap={6} mt={4}>
          <Badge variant="light" color="gray" size="lg" radius="xl" tt="none" fw={500}>Neste kontroll: {next ? fmtDate(next) : '–'}</Badge>
          <Badge variant="light" color="gray" size="lg" radius="xl" tt="none" fw={500}>Siste kontroll: {last ? fmtDate(last) : '–'}</Badge>
        </Group>
      </Stack>
    </Group>
  );
}

/** Siste kontroller i valgt utvalg (kunde, bygg eller anlegg). */
function RecentInspections() {
  const nav = useNavigate();
  const { scope } = useScope();
  const inspections = useInspections();
  const profiles = useProfiles();
  const deviations = useDeviations();
  const rows = (inspections.data ?? []).filter((k) => inScope(scope, k.installations) && k.status !== 'planlagt')
    .sort((a, b) => (b.completed_at ?? b.started_at ?? '').localeCompare(a.completed_at ?? a.started_at ?? '')).slice(0, 6);
  if (!rows.length) return null;
  const devCount = (id: string) => (deviations.data ?? []).filter((d) => d.inspection_id === id).length;
  return (
    <>
      <Title order={4} mb="xs">Siste kontroller</Title>
      <Paper withBorder mb="lg" style={{ overflow: 'hidden' }}>
        <Table highlightOnHover verticalSpacing={6}>
          <Table.Thead><Table.Tr><Table.Th>Kontroll</Table.Th><Table.Th>Status</Table.Th><Table.Th>Dato</Table.Th><Table.Th>Avvik</Table.Th><Table.Th>Utført av</Table.Th></Table.Tr></Table.Thead>
          <Table.Tbody>
            {rows.map((k) => (
              <Table.Tr key={k.id} style={{ cursor: 'pointer' }} onClick={() => nav(`/kontroller/${k.id}`)}>
                <Table.Td style={{ borderLeft: `4px solid ${k.status === 'fullfort' ? '#2E7D32' : BRAND.red}` }}>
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
        </Table>
      </Paper>
    </>
  );
}
