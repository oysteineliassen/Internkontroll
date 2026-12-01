import { Badge, Button, Checkbox, Group, Loader, MultiSelect, Paper, SegmentedControl, Select, Table, Text, TextInput } from '@mantine/core';
import { IconLayoutGrid, IconList, IconSearch } from '@tabler/icons-react';

const VIEW_KEY = 'ik.avvik.visning';
import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { DeviationCards } from '../components/DeviationCards';
import { inScope, useScope } from '../lib/scope';
import { PageHeader, SeverityBadge, StatusBadge, TitleWithPlace } from '../components/Ui';
import { CATEGORIES, DISCIPLINES, STATUSES, categoryOf, categoryRank, devNumber, disciplineLabel, fmtDate, fmtMoney, isOverdue } from '../lib/labels';
import { PLACE_SELECT, placeLabel, profileName, q, useProfiles } from '../lib/queries';
import { supabase } from '../lib/supabase';
import type { DeviationWithPlace } from '../lib/types';
import { CreateOrderModal, useOrders } from './Orders';
import { orderNumber } from '../lib/labels';
import { IconTool } from '@tabler/icons-react';

export const DEVIATION_SELECT = `*, installations(${PLACE_SELECT})`;

export function useDeviations() {
  return useQuery({
    queryKey: ['deviations'],
    queryFn: () =>
      q<DeviationWithPlace[]>(
        supabase.from('deviations').select(DEVIATION_SELECT).is('deleted_at', null).order('created_at', { ascending: false }),
      ),
  });
}

export function DeviationsPage() {
  const nav = useNavigate();
  const { data, isLoading, error } = useDeviations();
  const profiles = useProfiles();
  const { scope } = useScope();
  // Filtre kan komme fra oversikten via URL (?status=apen,utbedret&alvor=3&forfalt=1)
  const [params] = useSearchParams();
  const [search, setSearch] = useState('');
  const [statuses, setStatuses] = useState<string[]>(params.get('status')?.split(',').filter(Boolean) ?? ['apen', 'utbedret']);
  const [category, setCategory] = useState<string[]>(params.get('kat')?.split(',').filter(Boolean) ?? []);
  const [discipline, setDiscipline] = useState<string | null>(null);
  const [overdueOnly, setOverdueOnly] = useState(params.get('forfalt') === '1');
  const [sort, setSort] = useState<string>('severity');
  const [selected, setSelected] = useState<string[]>([]);
  const [ordering, setOrdering] = useState(false);
  const orders = useOrders();
  const [view, setView] = useState<'kort' | 'liste'>(() => { try { return localStorage.getItem(VIEW_KEY) === 'liste' ? 'liste' : 'kort'; } catch { return 'kort'; } });

  const rows = useMemo(() => {
    const s = search.trim().toLowerCase();
    const list = (data ?? []).filter((d) =>
      inScope(scope, d.installations) &&
      (statuses.length === 0 || statuses.includes(d.status)) &&
      (category.length === 0 || category.includes(categoryOf(d))) &&
      (!discipline || d.installations?.discipline === discipline) &&
      (!overdueOnly || isOverdue(d)) &&
      (!s || [d.title, d.description, d.location, placeLabel(d.installations), devNumber(d), d.responsible_text]
        .filter(Boolean).some((x) => x!.toLowerCase().includes(s))),
    );
    const by: Record<string, (a: DeviationWithPlace, b: DeviationWithPlace) => number> = {
      severity: (a, b) => categoryRank(b) - categoryRank(a) || (a.due_date ?? '9').localeCompare(b.due_date ?? '9'),
      due: (a, b) => (a.due_date ?? '9999').localeCompare(b.due_date ?? '9999'),
      number: (a, b) => (b.number ?? 1e9) - (a.number ?? 1e9),
      place: (a, b) => placeLabel(a.installations).localeCompare(placeLabel(b.installations), 'nb'),
    };
    return [...list].sort(by[sort]);
  }, [data, scope, search, statuses, category, discipline, overdueOnly, sort]);

  return (
    <>
      <PageHeader title="Avvik" subtitle={`${rows.length} av ${data?.length ?? 0} avvik`} actions={<>
        {selected.length > 0 && <Button size="xs" leftSection={<IconTool size={14} />} onClick={() => setOrdering(true)}>Opprett ordre ({selected.length})</Button>}
        <SegmentedControl size="xs" value={view} onChange={(v) => { setView(v as 'kort' | 'liste'); try { localStorage.setItem(VIEW_KEY, v); } catch { /* privat modus */ } }}
          data={[{ value: 'kort', label: <Group gap={4} wrap="nowrap"><IconLayoutGrid size={14} />Kort</Group> }, { value: 'liste', label: <Group gap={4} wrap="nowrap"><IconList size={14} />Liste</Group> }]} />
      </>} />
      <CreateOrderModal opened={ordering} onClose={() => setOrdering(false)} onCreated={() => setSelected([])}
        deviations={(data ?? []).filter((d) => selected.includes(d.id))} />
      <Group gap="xs" mb="md" wrap="wrap">
        <TextInput leftSection={<IconSearch size={16} />} placeholder="Søk tittel, kunde, sted, nr …" aria-label="Søk"
          value={search} onChange={(e) => setSearch(e.currentTarget.value)} w={240} />
        <MultiSelect aria-label="Status" placeholder={statuses.length ? undefined : 'Alle statuser'} data={STATUSES} value={statuses} onChange={setStatuses} w={250} clearable />
        <MultiSelect aria-label="Kategori" placeholder={category.length ? undefined : 'Alle kategorier'} data={CATEGORIES.map((c) => ({ value: c.value, label: c.label }))} value={category} onChange={setCategory} clearable w={230} />
        <Select aria-label="Fag" placeholder="Alle fag" data={DISCIPLINES} value={discipline} onChange={setDiscipline} clearable w={150} />
        <Select aria-label="Sorter" value={sort} onChange={(v) => setSort(v ?? 'severity')} w={170} allowDeselect={false}
          data={[{ value: 'severity', label: 'Sorter: kategori' }, { value: 'due', label: 'Sorter: frist' }, { value: 'number', label: 'Sorter: nummer' }, { value: 'place', label: 'Sorter: kunde/sted' }]} />
        <Checkbox label="Kun forfalte" checked={overdueOnly} onChange={(e) => setOverdueOnly(e.currentTarget.checked)} />
      </Group>
      {isLoading ? <Loader /> : error ? <Text c="red">{String(error)}</Text> : view === 'kort' ? <DeviationCards rows={rows} /> : (
        <Paper withBorder>
          <Table.ScrollContainer minWidth={860}>
            <Table highlightOnHover striped>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th w={36}>
                    <Checkbox aria-label="Merk alle" checked={rows.length > 0 && rows.every((d) => selected.includes(d.id))}
                      indeterminate={selected.length > 0 && !rows.every((d) => selected.includes(d.id))}
                      onChange={(e) => setSelected(e.currentTarget.checked ? rows.map((d) => d.id) : [])} />
                  </Table.Th>
                  <Table.Th w={60}>Nr</Table.Th><Table.Th>Avvik</Table.Th>
                  <Table.Th>Fag</Table.Th><Table.Th>Kategori</Table.Th><Table.Th>Status</Table.Th>
                  <Table.Th>Frist</Table.Th><Table.Th>Ansvarlig / ordre</Table.Th><Table.Th ta="right">Kostnad</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {rows.map((d) => (
                  <Table.Tr key={d.id} style={{ cursor: 'pointer' }} onClick={() => nav(`/avvik/${d.id}`)}>
                    <Table.Td onClick={(e) => e.stopPropagation()}>
                      <Checkbox aria-label="Merk" checked={selected.includes(d.id)}
                        onChange={(e) => { const on = e.currentTarget.checked; setSelected((s) => on ? [...s, d.id] : s.filter((x) => x !== d.id)); }} />
                    </Table.Td>
                    <Table.Td>{devNumber(d)}</Table.Td>
                    <Table.Td style={{ maxWidth: 380 }}><TitleWithPlace title={d.title} place={d.installations} /></Table.Td>
                    <Table.Td>{d.installations ? disciplineLabel(d.installations.discipline) : '–'}</Table.Td>
                    <Table.Td><SeverityBadge d={d} /></Table.Td>
                    <Table.Td><StatusBadge status={d.status} /></Table.Td>
                    <Table.Td>
                      {fmtDate(d.due_date)} {isOverdue(d) && <Badge color="red" size="xs" ml={4}>Forfalt</Badge>}
                    </Table.Td>
                    <Table.Td>
                      {d.work_order_id ? (() => { const o = orders.data?.find((x) => x.id === d.work_order_id); return o ? <Badge variant="light" color="grape">{orderNumber(o)} · {profileName(profiles.data, o.assignee_id)}</Badge> : null; })()
                        : d.responsible_profile_id ? profileName(profiles.data, d.responsible_profile_id) : d.responsible_text ?? '–'}
                    </Table.Td>
                    <Table.Td ta="right">{fmtMoney(d.cost_estimate)}</Table.Td>
                  </Table.Tr>
                ))}
                {rows.length === 0 && <Table.Tr><Table.Td colSpan={9}><Text c="dimmed" ta="center" py="md">Ingen avvik med valgte filtre</Text></Table.Td></Table.Tr>}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
        </Paper>
      )}
    </>
  );
}
