import { Alert, Anchor, Button, Card, Group, Select, Stack, Table, Text, UnstyledButton } from '@mantine/core';
import { IconFileSpreadsheet } from '@tabler/icons-react';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { CardTable } from '../components/CardTable';
import { HoursInput } from '../components/HoursInput';
import { useBuildingsAll } from '../components/Nav';
import { Loading, PageHeader, notifyError } from '../components/Ui';
import { useMe } from '../lib/auth';
import { updateRow } from '../lib/db';
import { DISCIPLINES, controlNumber, disciplineLabel, fmtDate } from '../lib/labels';
import { placeLabel, profileName, useProfiles } from '../lib/queries';
import { downloadFile, toXlsx } from '../lib/sheet';
import type { Discipline } from '../lib/types';
import { defaultYear, fmtHours, groupTotals, totals, yearInspections, yearSheet, yearsWith, type YearInspection, type YearTotals } from '../lib/yearReport';
import { useInspections } from './Inspections';

const ALL = 'alle';
const sumText = (t: YearTotals) => `${t.count} ${t.count === 1 ? 'kontroll' : 'kontroller'} · ${fmtHours(t.hours)} timer`;

/** Kontroller og timer per tekniker per år, til den årlige rapporteringen for personsertifikat. Admin ser alle, andre seg selv. */
export function YearReportPage() {
  const { isAdmin, userId } = useMe();
  const inspections = useInspections();
  const profiles = useProfiles();
  const buildings = useBuildingsAll();
  const [year, setYear] = useState(() => defaultYear());
  const [chosen, setChosen] = useState<string>(ALL);
  const [show, setShow] = useState<string>(ALL); // alle, 'f:<fag>' eller 's:<sertifikat>'
  const person = isAdmin ? (chosen === ALL ? null : chosen) : userId;
  const who = (id: string | null) => (id ? profileName(profiles.data, id) : 'Ikke satt');
  if (inspections.isLoading || profiles.isLoading) return <Loading what="årsrapporten" />;

  const all: YearInspection[] = inspections.data ?? [];
  const certs = (profiles.data?.find((p) => p.id === person)?.certificates ?? []).filter((c) => c.disciplines?.length);
  const disciplines: Discipline[] | null = show.startsWith('f:') ? [show.slice(2) as Discipline] : certs.find((c) => `s:${c.id}` === show)?.disciplines ?? null;
  const list = yearInspections(all, { year, person, disciplines });
  const sum = totals(list);
  const unset = isAdmin ? yearInspections(all, { year, disciplines }).filter((k) => !k.performed_by).length : 0;
  const used = new Set(yearInspections(all, { year, person }).map((k) => k.installations?.discipline));
  const hasHours = all.length === 0 || all.some((k) => k.hours_spent !== undefined);
  const choosePerson = (v: string | null) => { setChosen(v ?? ALL); setShow(ALL); };
  const name = person ? who(person) : 'Alle teknikere';
  const people = (profiles.data ?? []).filter((p) => p.role !== 'forvalter' && (p.active || all.some((k) => k.performed_by === p.id)));

  return (
    <>
      <PageHeader title={isAdmin ? 'Årsrapport' : 'Min årsrapport'} subtitle="Fullførte kontroller og timer, til årlig rapportering for personsertifikat"
        actions={<Button leftSection={<IconFileSpreadsheet size={16} />} disabled={!list.length}
          onClick={() => downloadFile(`Årsrapport ${year} - ${name.replace(/[\\/:*?"<>|]+/g, ' ')}.xlsx`,
            toXlsx(yearSheet(list, who, new Map((buildings.data ?? []).map((b) => [b.id, b]))), `Kontroller ${year}`) as unknown as BlobPart, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')}>Last ned Excel</Button>} />
      {!hasHours && <Alert color="orange" mb="md">Databasen mangler migrasjon 61. Antallet vises, men timer kan ikke føres før den er kjørt i Supabase.</Alert>}
      <Group mb="md" gap="sm" align="flex-end">
        <Select label="År" w={100} allowDeselect={false} data={yearsWith(all, year).map(String)} value={String(year)} onChange={(v) => setYear(Number(v))} />
        {isAdmin && <Select label="Tekniker" w={230} allowDeselect={false} searchable data={[{ value: ALL, label: 'Alle teknikere' }, ...people.map((p) => ({ value: p.id, label: p.full_name || p.email || 'Ukjent' }))]} value={chosen} onChange={choosePerson} />}
        <Select label="Fag eller sertifikat" w={250} allowDeselect={false} value={show} onChange={(v) => setShow(v ?? ALL)} data={[
          { value: ALL, label: 'Alle fag' },
          ...(certs.length ? [{ group: 'Sertifikat', items: certs.map((c) => ({ value: `s:${c.id}`, label: c.name })) }] : []),
          { group: 'Fag', items: DISCIPLINES.filter((d) => used.has(d.value) || show === `f:${d.value}`).map((d) => ({ value: `f:${d.value}`, label: d.label })) },
        ]} />
      </Group>

      {!person ? (<>
        <Card withBorder p={0}><CardTable minWidth={560}><Table highlightOnHover>
          <Table.Thead><Table.Tr><Table.Th>Tekniker</Table.Th><Table.Th ta="right">Kontroller</Table.Th><Table.Th ta="right">Timer</Table.Th><Table.Th ta="right">Mangler timer</Table.Th></Table.Tr></Table.Thead>
          <Table.Tbody>
            {groupTotals(list.filter((k) => k.performed_by), (k) => k.performed_by).map((g) => (
              <Table.Tr key={g.key}>
                <Table.Td><UnstyledButton onClick={() => choosePerson(g.key)}><Text size="sm" fw={600} c="blue.8">{who(g.key)}</Text></UnstyledButton></Table.Td>
                <Table.Td ta="right">{g.count}</Table.Td><Table.Td ta="right">{fmtHours(g.hours)}</Table.Td><Table.Td ta="right">{g.missing || '–'}</Table.Td>
              </Table.Tr>
            ))}
            {!list.some((k) => k.performed_by) && <Table.Tr><Table.Td colSpan={4}><Text c="dimmed" ta="center" py="md">Ingen fullførte kontroller i {year}</Text></Table.Td></Table.Tr>}
          </Table.Tbody>
        </Table></CardTable></Card>
        {unset > 0 && <Text size="sm" mt="md" c="dimmed">{unset === 1 ? '1 fullført kontroll' : `${unset} fullførte kontroller`} i {year} mangler «Utføres av» og er ikke med. Sett navnet under Kontroller med «Endre valgte».</Text>}
      </>) : (
        <Stack gap="md">
          <div>
            <Text fw={700} size="lg">{sumText(sum)}</Text>
            <Text size="sm" c="dimmed">{[sum.missing > 0 && `${sum.missing} mangler timer`, ...(disciplines?.length === 1 ? [] : groupTotals(list, (k) => k.installations?.discipline ?? null).map((g) => `${g.key ? disciplineLabel(g.key) : 'Uten fag'}: ${sumText(g)}`))].filter(Boolean).join('  |  ')}</Text>
          </div>
          <Card withBorder p={0}><CardTable minWidth={820} primary="Kontroll"><Table highlightOnHover verticalSpacing={6}>
            <Table.Thead><Table.Tr><Table.Th w={110}>Dato</Table.Th><Table.Th>Kontroll</Table.Th><Table.Th>Sted</Table.Th><Table.Th>Fag</Table.Th><Table.Th w={110}>Timer</Table.Th></Table.Tr></Table.Thead>
            <Table.Tbody>
              {list.map((k) => (
                <Table.Tr key={k.id}>
                  <Table.Td>{fmtDate(k.completed_at)}</Table.Td>
                  <Table.Td><Anchor component={Link} to={`/kontroller/${k.id}`} size="sm" fw={500}>{controlNumber(k)} {k.title ?? 'Kontroll'}</Anchor></Table.Td>
                  <Table.Td>{placeLabel(k.installations)}</Table.Td>
                  <Table.Td>{k.installations ? disciplineLabel(k.installations.discipline) : '–'}</Table.Td>
                  <Table.Td><HoursCell k={k} disabled={!hasHours} /></Table.Td>
                </Table.Tr>
              ))}
              {list.length === 0 && <Table.Tr><Table.Td colSpan={5}><Text c="dimmed" ta="center" py="md">Ingen fullførte kontroller i {year}</Text></Table.Td></Table.Tr>}
            </Table.Tbody>
          </Table></CardTable></Card>
        </Stack>
      )}
    </>
  );
}

/** Timene føres rett i listen. Lagres når man går ut av feltet eller trykker Enter. */
function HoursCell({ k, disabled }: { k: YearInspection; disabled: boolean }) {
  const qc = useQueryClient();
  const saved = k.hours_spent ?? null;
  const [v, setV] = useState<number | null>(saved);
  const [base, setBase] = useState(saved);
  if (base !== saved) { setBase(saved); setV(saved); } // endret et annet sted
  const save = async () => {
    if (v === saved) return;
    try {
      await updateRow('inspections', k.id, { hours_spent: v });
      // Listen oppdateres på stedet, så man kan føre videre uten å vente på ny henting
      qc.setQueryData<YearInspection[]>(['inspections', 'all'], (l) => l?.map((x) => (x.id === k.id ? { ...x, hours_spent: v } : x)));
      void qc.invalidateQueries({ queryKey: ['inspection', k.id] });
    } catch (e) { setV(saved); notifyError(e); }
  };
  return <HoursInput size="xs" w={80} aria-label={`Timer på ${controlNumber(k)} ${k.title ?? 'kontroll'}`} placeholder="–" disabled={disabled} value={v} onChange={setV}
    onBlur={() => void save()} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} />;
}
