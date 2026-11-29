import { Anchor, Badge, Card, Grid, Group, Loader, SimpleGrid, Stack, Text, Title } from '@mantine/core';
import { Link } from 'react-router-dom';
import { PageHeader, SeverityBadge } from '../components/Ui';
import { useAuth } from '../lib/auth';
import { devNumber, dueState, fmtDate, isOverdue } from '../lib/labels';
import { placeLabel } from '../lib/queries';
import { useDeviations } from './Deviations';
import { useSchedule } from './Schedule';

function Stat({ label, value, color, to }: { label: string; value: number; color?: string; to: string }) {
  return (
    <Card withBorder component={Link} to={to} style={{ textDecoration: 'none' }}>
      <Text size="sm" c="dimmed">{label}</Text>
      <Text fz={32} fw={700} c={color}>{value}</Text>
    </Card>
  );
}

export function DashboardPage() {
  const { profile } = useAuth();
  const deviations = useDeviations();
  const schedule = useSchedule();
  if (deviations.isLoading || schedule.isLoading) return <Loader />;
  const open = (deviations.data ?? []).filter((d) => d.status !== 'lukket');
  const overdue = open.filter((d) => isOverdue(d));
  const high = open.filter((d) => d.severity === 3);
  const tasks = (schedule.data ?? []).filter((t) => t.active);
  const due = tasks.filter((t) => ['overdue', 'soon'].includes(dueState(t.next_due)));

  return (
    <>
      <PageHeader title={`Hei, ${profile?.full_name?.split(' ')[0] ?? ''}`} subtitle="Oversikt over avvik og årshjul" />
      <SimpleGrid cols={{ base: 2, md: 4 }} mb="md">
        <Stat label="Åpne avvik" value={open.length} to="/avvik" />
        <Stat label="Høy alvorlighet (3)" value={high.length} color={high.length ? 'red' : undefined} to="/avvik" />
        <Stat label="Avvik med passert frist" value={overdue.length} color={overdue.length ? 'red' : undefined} to="/avvik" />
        <Stat label="Årshjul: forfall neste 30 dager" value={due.length} color={due.length ? 'orange' : undefined} to="/arshjul" />
      </SimpleGrid>
      <Grid>
        <Grid.Col span={{ base: 12, md: 6 }}>
          <Card withBorder>
            <Title order={4} mb="xs">Viktigste åpne avvik</Title>
            <Stack gap={6}>
              {[...open].sort((a, b) => b.severity - a.severity || (a.due_date ?? '9').localeCompare(b.due_date ?? '9')).slice(0, 10).map((d) => (
                <Group key={d.id} justify="space-between" wrap="nowrap">
                  <div>
                    <Anchor component={Link} to={`/avvik/${d.id}`} size="sm">{devNumber(d)} {d.title}</Anchor>
                    <Text size="xs" c="dimmed">{placeLabel(d.installations)}</Text>
                  </div>
                  <Group gap={4} wrap="nowrap">
                    {isOverdue(d) && <Badge color="red" size="xs">Forfalt</Badge>}
                    <SeverityBadge severity={d.severity} />
                  </Group>
                </Group>
              ))}
              {open.length === 0 && <Text c="dimmed" size="sm">Ingen åpne avvik 🎉</Text>}
            </Stack>
          </Card>
        </Grid.Col>
        <Grid.Col span={{ base: 12, md: 6 }}>
          <Card withBorder>
            <Title order={4} mb="xs">Årshjul – forfall</Title>
            <Stack gap={6}>
              {due.slice(0, 10).map((t) => (
                <Group key={t.id} justify="space-between" wrap="nowrap">
                  <div>
                    <Anchor component={Link} to={`/anlegg/${t.installation_id}`} size="sm">{t.title}</Anchor>
                    <Text size="xs" c="dimmed">{placeLabel(t.installations)}</Text>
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
