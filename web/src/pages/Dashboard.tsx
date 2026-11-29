import { Anchor, Badge, Card, Grid, Group, Loader, Select, SimpleGrid, Stack, Text, Title, UnstyledButton } from '@mantine/core';
import { useQuery } from '@tanstack/react-query';
import dayjs from 'dayjs';
import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ScopeChip } from '../components/ClientTree';
import { ControlsChart, type MonthBucket } from '../components/ControlsChart';
import { PageHeader, SeverityBadge } from '../components/Ui';
import { categoryOf, categoryRank, devNumber, dueState, fmtDate, fmtMoney, isOverdue } from '../lib/labels';
import { placeLabel, q, useInstallationsWithPlace } from '../lib/queries';
import { inScope, scopeLink, useScope } from '../lib/scope';
import { supabase } from '../lib/supabase';
import type { Inspection } from '../lib/types';
import { useDeviations } from './Deviations';
import { useSchedule } from './Schedule';

type InspectionLite = Pick<Inspection, 'id' | 'installation_id' | 'status' | 'started_at' | 'completed_at' | 'planned_year' | 'planned_month' | 'planned_date' | 'schedule_task_id' | 'created_at'>;

function Tile({ value, label, sub, tone, onClick }: { value: string | number; label: string; sub?: string; tone?: 'alert' | 'warn'; onClick?: () => void }) {
  const alert = tone === 'alert';
  return (
    <UnstyledButton onClick={onClick} style={{ display: 'block' }}>
      <Card withBorder h="100%" bg={alert ? 'red.7' : undefined} style={{ transition: 'transform .1s' }}>
        <Text fz={30} fw={700} lh={1.1} c={alert ? 'white' : tone === 'warn' ? 'orange.7' : undefined}>{value}</Text>
        <Text size="sm" fw={600} mt={6} tt="uppercase" c={alert ? 'white' : undefined}>{label}</Text>
        {sub && <Text size="sm" c={alert ? 'red.0' : 'dimmed'}>{sub}</Text>}
      </Card>
    </UnstyledButton>
  );
}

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
      <PageHeader title={scope.kind === 'all' ? 'Oversikt' : scope.label}
        subtitle={scope.kind === 'all' ? 'Alle kunder – velg en kunde, et bygg eller anlegg i listen til venstre for å filtrere' : undefined}
        actions={scope.kind !== 'all' && <><ScopeChip /><Anchor component={Link} to={scopeLink(scope)} size="sm">Åpne</Anchor></>} />

      <Title order={3} mb="sm">Avvik</Title>
      <SimpleGrid cols={{ base: 2, sm: 4, xl: 7 }} mb="xl">
        <Tile tone={stats.open.length ? 'alert' : undefined} value={stats.open.length} label="Åpne" sub={`Kostnad: ${fmtMoney(stats.openSum)}`} onClick={() => toDev('status=apen,utbedret')} />
        <Tile value={stats.sev3.length} label="3 – Haster" sub={`Kostnad: ${fmtMoney(stats.sum(stats.sev3))}`} onClick={() => toDev('status=apen,utbedret&kat=3')} />
        <Tile value={stats.sev2.length} label="2 – Må utbedres" sub={`Kostnad: ${fmtMoney(stats.sum(stats.sev2))}`} onClick={() => toDev('status=apen,utbedret&kat=2')} />
        <Tile value={stats.sev1.length} label="1 – Bør utbedres" sub={`Kostnad: ${fmtMoney(stats.sum(stats.sev1))}`} onClick={() => toDev('status=apen,utbedret&kat=1')} />
        {/* «Annet» = ikke gradert + observasjoner + anbefalinger */}
        <Tile value={stats.other.length} label="Annet" sub={`Kostnad: ${fmtMoney(stats.sum(stats.other))}`} onClick={() => toDev('status=apen,utbedret&kat=annet,observasjon,anbefaling')} />
        <Tile tone={stats.overdue.length ? 'warn' : undefined} value={stats.overdue.length} label="Passert frist" sub="Ikke lukket" onClick={() => toDev('status=apen,utbedret&forfalt=1')} />
        <Tile value={`${stats.closedPct} %`} label="Lukket" sub={`${stats.closed} av ${stats.total}`} onClick={() => toDev('status=lukket')} />
      </SimpleGrid>

      <Card withBorder mb="xl">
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
