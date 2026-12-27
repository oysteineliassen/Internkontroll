import { Badge, Button, Checkbox, Chip, CloseButton, Group, MultiSelect, Paper, SegmentedControl, Select, Table, Text, TextInput } from '@mantine/core';
import { IconLayoutGrid, IconList, IconSearch } from '@tabler/icons-react';

const VIEW_KEY = 'ik.avvik.visning';
const FILTER_KEY = 'ik.avvik.filtre';
const DEFAULT_STATUSES = ['apen'];
const NO_STATUSES: string[] = [];
const same = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));
type Filters = { statuses: string[]; category: string[]; discipline: string | null; overdueOnly: boolean; mine: boolean; noOrder: boolean; sort: string };
function loadFilters(): Filters | null { try { const v = localStorage.getItem(FILTER_KEY); return v ? JSON.parse(v) as Filters : null; } catch { return null; } }
function saveFilters(f: Filters) { try { localStorage.setItem(FILTER_KEY, JSON.stringify(f)); } catch { /* privat modus */ } }

function QuickChip({ on, onClick, children }: { on: boolean; onClick: () => void; children: string }) {
  return <Chip checked={on} onChange={onClick} variant={on ? 'filled' : 'outline'} color="dark" size="sm">{children}</Chip>;
}
import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { useMe } from '../lib/auth';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useShowMore } from '../components/ShowMore';
import { DeviationCards } from '../components/DeviationCards';
import { DeviationBulkMenu } from '../components/DeviationBulk';
import { DeviationModal } from '../components/DeviationModal';
import { useDeviationHover } from '../components/DeviationHover';
import { inScope, useScope } from '../lib/scope';
import { PageHeader, SeverityBadge, StatusBadge, TitleWithPlace, Loading } from '../components/Ui';
import { CATEGORIES, DISCIPLINES, STATUSES, categoryOf, categoryRank, devNumber, disciplineLabel, fmtDate, fmtMoney, isOverdue, statusLabel } from '../lib/labels';
import { PLACE_SELECT, placeLabel, profileName, q, useMyBuildingIds, useProfiles } from '../lib/queries';
import { supabase } from '../lib/supabase';
import type { DeviationWithPlace } from '../lib/types';
import { CreateOrderModal, useOrders } from './Orders';
import { useInspections } from './Inspections';
import { orderNumber } from '../lib/labels';

import { useTenants } from '../components/BuildingTenants';
import { COMMON, COMMON_LABEL, deviationTenantText } from '../lib/tenants';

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

/** Avvikslisten. Med `inspection` vises bare avvikene fra den kontrollen (Avvik-fanen på kontrollen). */
export function DeviationsPage({ inspection }: { inspection?: string }) {
  // Inne på en kontroll vises alle statuser, og filtrene derfra huskes ikke til den vanlige listen
  const base = inspection ? NO_STATUSES : DEFAULT_STATUSES;
  const nav = useNavigate();
  const { data, isLoading, error } = useDeviations();
  const profiles = useProfiles();
  const { scope } = useScope();
  // Filtre kan komme fra oversikten via URL (?status=apen,utbedret&alvor=3&forfalt=1)
  // Uten URL-filtre brukes brukerens sist valgte filtre (huskes i nettleseren)
  const [params, setParams] = useSearchParams();
  const fromUrl = !!inspection || params.has('status') || params.has('kat') || params.has('forfalt') || params.has('kontroll') || params.has('saksnr');
  // Fra Kontroller-lista: bare avvikene fra én kontroll (?kontroll=<id>&kt=<navn>)
  const inspectionId = inspection ?? params.get('kontroll');
  const clearInspection = () => { const n = new URLSearchParams(params); n.delete('kontroll'); n.delete('kt'); setParams(n, { replace: true }); };
  // Fra søket: alle avvik fra kontrollene med et prosjektnummer (?saksnr=37293)
  const caseNo = (!inspection && params.get('saksnr')?.trim()) || null;
  const clearCase = () => { const n = new URLSearchParams(params); n.delete('saksnr'); setParams(n, { replace: true }); };
  const inspections = useInspections();
  const caseIds = useMemo(() => (caseNo ? new Set((inspections.data ?? [])
    .filter((k) => (k.project_number ?? k.case_number ?? '').trim().toLowerCase() === caseNo.toLowerCase()).map((k) => k.id)) : null), [caseNo, inspections.data]);
  const saved = fromUrl ? null : loadFilters();
  const [search, setSearch] = useState('');
  const [statuses, setStatuses] = useState<string[]>(params.get('status')?.split(',').filter(Boolean) ?? saved?.statuses ?? base);
  const [category, setCategory] = useState<string[]>(params.get('kat')?.split(',').filter(Boolean) ?? saved?.category ?? []);
  const [discipline, setDiscipline] = useState<string | null>(saved?.discipline ?? null);
  const [overdueOnly, setOverdueOnly] = useState(params.get('forfalt') === '1' || (saved?.overdueOnly ?? false));
  const [mine, setMine] = useState(saved?.mine ?? false);
  const [noOrder, setNoOrder] = useState(saved?.noOrder ?? false);
  const [sort, setSort] = useState<string>(saved?.sort ?? 'severity');
  const [more, setMore] = useState(false);
  // Leietaker: id, COMMON (fellesareal) eller 'ingen' (ikke angitt)
  const [tenant, setTenant] = useState<string | null>(params.get('leietaker'));
  const tenants = useTenants(null);
  const tenantOpts = useMemo(() => {
    const bName = new Map((data ?? []).map((d) => [d.installations?.buildings?.id ?? '', d.installations?.buildings?.name ?? '']));
    return [{ value: COMMON, label: COMMON_LABEL }, { value: 'ingen', label: 'Leietaker ikke angitt' },
      ...(tenants.data ?? []).map((t) => ({ value: t.id, label: bName.get(t.building_id) ? `${t.name} – ${bName.get(t.building_id)}` : t.name }))];
  }, [tenants.data, data]);
  const { userId } = useMe();
  const myBuildings = useMyBuildingIds(userId);
  useEffect(() => { if (!inspection) saveFilters({ statuses, category, discipline, overdueOnly, mine, noOrder, sort }); }, [statuses, category, discipline, overdueOnly, mine, noOrder, sort]);
  const [selected, setSelected] = useState<string[]>([]);
  const [ordering, setOrdering] = useState(false);
  const orders = useOrders();
  const [view, setView] = useState<'kort' | 'liste'>(() => { try { return localStorage.getItem(VIEW_KEY) === 'liste' ? 'liste' : 'kort'; } catch { return 'kort'; } });

  const rows = useMemo(() => {
    const s = search.trim().toLowerCase();
    const list = (data ?? []).filter((d) =>
      (inspectionId ? d.inspection_id === inspectionId : caseIds ? !!d.inspection_id && caseIds.has(d.inspection_id) : inScope(scope, d.installations)) &&
      (statuses.length === 0 || statuses.includes(d.status)) &&
      (category.length === 0 || category.includes(categoryOf(d))) &&
      (!discipline || d.installations?.discipline === discipline) &&
      (!overdueOnly || isOverdue(d)) &&
      (!mine || d.created_by === userId || d.responsible_profile_id === userId || myBuildings.has(d.installations?.buildings?.id ?? '')) &&
      (!noOrder || !d.work_order_id) &&
      (!tenant || (tenant === COMMON ? !!d.common_area : tenant === 'ingen' ? !d.common_area && !d.tenant_id : d.tenant_id === tenant)) &&
      (!s || [d.title, d.description, d.location, placeLabel(d.installations), devNumber(d), d.responsible_text, deviationTenantText(d, tenants.data)]
        .filter(Boolean).some((x) => x!.toLowerCase().includes(s))),
    );
    const by: Record<string, (a: DeviationWithPlace, b: DeviationWithPlace) => number> = {
      severity: (a, b) => categoryRank(b) - categoryRank(a) || (a.due_date ?? '9').localeCompare(b.due_date ?? '9'),
      due: (a, b) => (a.due_date ?? '9999').localeCompare(b.due_date ?? '9999'),
      number: (a, b) => (b.number ?? 1e9) - (a.number ?? 1e9),
      place: (a, b) => placeLabel(a.installations).localeCompare(placeLabel(b.installations), 'nb'),
    };
    return [...list].sort(by[sort]);
  }, [data, inspectionId, caseIds, scope, search, statuses, category, discipline, overdueOnly, mine, noOrder, sort, userId, myBuildings, tenant, tenants.data]);

  // Avviket åpnes i popup over lista (?vis=<id>); nettleserens tilbakeknapp lukker den
  const openId = params.get('vis');
  const openDev = (id: string) => { const n = new URLSearchParams(params); n.set('vis', id); setParams(n); };
  const closeDev = () => {
    if (window.history.state?.idx > 0) nav(-1);
    else { const n = new URLSearchParams(params); n.delete('vis'); setParams(n, { replace: true }); }
  };
  const toggleSel = (id: string) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  const total = inspection ? (data ?? []).filter((d) => d.inspection_id === inspection).length : data?.length ?? 0;
  const selSet = useMemo(() => new Set(selected), [selected]);
  const selectedRows = useMemo(() => rows.filter((d) => selSet.has(d.id)), [rows, selSet]);
  const allSel = rows.length > 0 && selectedRows.length === rows.length;
  const { shown: visible, more: moreRows } = useShowMore(rows);
  const hover = useDeviationHover('Klikk for å velge · dobbeltklikk for å åpne');

  const actions = (
    <>
      <DeviationBulkMenu selected={selectedRows} all={rows} setSelected={setSelected} onOrder={() => setOrdering(true)} onOpen={openDev} />
      <SegmentedControl size="xs" value={view} onChange={(v) => { setView(v as 'kort' | 'liste'); try { localStorage.setItem(VIEW_KEY, v); } catch { /* privat modus */ } }}
        data={[{ value: 'kort', label: <Group gap={4} wrap="nowrap"><IconLayoutGrid size={14} />Kort</Group> }, { value: 'liste', label: <Group gap={4} wrap="nowrap"><IconList size={14} />Liste</Group> }]} />
    </>
  );

  return (
    <>
      <DeviationModal id={openId} onClose={closeDev} />
      {hover.layer}
      {inspection
        ? <Group justify="space-between" mb="sm"><Text size="sm" c="dimmed">{rows.length} av {total} avvik</Text><Group gap="xs">{actions}</Group></Group>
        : <PageHeader title="Avvik" subtitle={`${rows.length} av ${total} avvik`} actions={actions} />}
      <CreateOrderModal opened={ordering} onClose={() => setOrdering(false)} onCreated={() => setSelected([])}
        deviations={(data ?? []).filter((d) => selected.includes(d.id))} />
      {/* Ett søkefelt + hurtigfiltre; resten bak «Flere filtre». Aktive filtre vises som brikker. */}
      <Group gap="xs" mb={6} wrap="wrap">
        <TextInput leftSection={<IconSearch size={16} />} placeholder="Søk tittel, nr, kunde, sted …" aria-label="Søk"
          value={search} onChange={(e) => setSearch(e.currentTarget.value)} style={{ flex: '1 1 260px', maxWidth: 420 }} />
        <QuickChip on={same(statuses, DEFAULT_STATUSES)} onClick={() => setStatuses(same(statuses, DEFAULT_STATUSES) ? [] : DEFAULT_STATUSES)}>Åpne</QuickChip>
        <QuickChip on={category.length === 1 && category[0] === '3'} onClick={() => setCategory(category.length === 1 && category[0] === '3' ? [] : ['3'])}>Haster</QuickChip>
        <QuickChip on={overdueOnly} onClick={() => setOverdueOnly(!overdueOnly)}>Passert frist</QuickChip>
        <QuickChip on={same(statuses, ['utbedret'])} onClick={() => setStatuses(same(statuses, ['utbedret']) ? base : ['utbedret'])}>Utbedret</QuickChip>
        <QuickChip on={mine} onClick={() => setMine(!mine)}>Mine</QuickChip>
        <QuickChip on={noOrder} onClick={() => setNoOrder(!noOrder)}>Uten ordre</QuickChip>
        <Button variant="subtle" size="xs" onClick={() => setMore(!more)}>{more ? 'Færre filtre' : 'Flere filtre'}</Button>
      </Group>
      {more && (
        <Group gap="xs" mb={6} wrap="wrap">
          <MultiSelect aria-label="Status" placeholder={statuses.length ? undefined : 'Alle statuser'} data={STATUSES} value={statuses} onChange={setStatuses} w={250} clearable />
          <MultiSelect aria-label="Kategori" placeholder={category.length ? undefined : 'Alle kategorier'} data={CATEGORIES.map((c) => ({ value: c.value, label: c.label }))} value={category} onChange={setCategory} clearable w={230} />
          <Select aria-label="Fag" placeholder="Alle fag" data={DISCIPLINES} value={discipline} onChange={setDiscipline} clearable w={170} />
          {!tenants.isError && <Select aria-label="Leietaker" placeholder="Alle leietakere" data={tenantOpts} value={tenant} onChange={setTenant} clearable searchable w={240} />}
          <Select aria-label="Sorter" value={sort} onChange={(v) => setSort(v ?? 'severity')} w={170} allowDeselect={false}
            data={[{ value: 'severity', label: 'Sorter: kategori' }, { value: 'due', label: 'Sorter: frist' }, { value: 'number', label: 'Sorter: nummer' }, { value: 'place', label: 'Sorter: kunde/sted' }]} />
        </Group>
      )}
      {(() => {
        const active: [string, () => void][] = [
          ...(inspectionId && !inspection ? [[`Kontroll: ${params.get('kt') || 'valgt kontroll'}`, clearInspection] as [string, () => void]] : []),
          ...(caseNo ? [[`Prosjektnr. ${caseNo}`, clearCase] as [string, () => void]] : []),
          ...(statuses.length && !same(statuses, base) ? [[`Status: ${statuses.map(statusLabel).join(', ')}`, () => setStatuses(base)] as [string, () => void]] : []),
          ...(statuses.length === 0 && !inspection ? [['Alle statuser', () => setStatuses(base)] as [string, () => void]] : []),
          ...(category.length ? [[`Kategori: ${category.map((c) => CATEGORIES.find((x) => x.value === c)?.label ?? c).join(', ')}`, () => setCategory([])] as [string, () => void]] : []),
          ...(discipline ? [[`Fag: ${disciplineLabel(discipline)}`, () => setDiscipline(null)] as [string, () => void]] : []),
          ...(overdueOnly ? [['Passert frist', () => setOverdueOnly(false)] as [string, () => void]] : []),
          ...(mine ? [['Mine', () => setMine(false)] as [string, () => void]] : []),
          ...(noOrder ? [['Uten ordre', () => setNoOrder(false)] as [string, () => void]] : []),
          ...(tenant ? [[`Leietaker: ${tenantOpts.find((o) => o.value === tenant)?.label ?? '–'}`, () => setTenant(null)] as [string, () => void]] : []),
          ...(search.trim() ? [[`Søk: «${search.trim()}»`, () => setSearch('')] as [string, () => void]] : []),
        ];
        if (!active.length) return <Text size="xs" c="dimmed" mb="md">{inspection ? '' : 'Viser åpne avvik'}</Text>;
        return (
          <Group gap={6} mb="md">
            {active.map(([label, clear]) => (
              <Badge key={label} variant="light" color="gray" size="lg" radius="xl" tt="none" fw={500}
                rightSection={<CloseButton size="xs" aria-label={`Fjern ${label}`} onClick={clear} />}>{label}</Badge>
            ))}
            <Button variant="subtle" size="xs" color="red" onClick={() => { setStatuses(base); setCategory([]); setDiscipline(null); setOverdueOnly(false); setMine(false); setNoOrder(false); setTenant(null); setSearch(''); if (inspectionId && !inspection) clearInspection(); if (caseNo) clearCase(); }}>Nullstill</Button>
          </Group>
        );
      })()}
      {isLoading ? <Loading what="avvik" /> : error ? <Text c="red">{String(error)}</Text> : view === 'kort' ? <DeviationCards rows={rows} selected={selected} onToggle={toggleSel} onOpen={openDev} empty={total ? undefined : 'Ingen avvik'} /> : (
        <Paper withBorder>
          <Table.ScrollContainer minWidth={860}>
            <Table highlightOnHover striped>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th w={36}>
                    <Checkbox aria-label="Merk alle" checked={allSel}
                      indeterminate={selected.length > 0 && !allSel}
                      onChange={(e) => setSelected(e.currentTarget.checked ? rows.map((d) => d.id) : [])} />
                  </Table.Th>
                  <Table.Th w={60}>Nr</Table.Th><Table.Th>Avvik</Table.Th>
                  <Table.Th>Fag</Table.Th><Table.Th>Kategori</Table.Th><Table.Th>Status</Table.Th>
                  <Table.Th>Frist</Table.Th><Table.Th>Ansvarlig / ordre</Table.Th><Table.Th ta="right">Kostnad</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {visible.map((d) => (
                  <Table.Tr key={d.id} style={{ cursor: 'pointer', userSelect: 'none' }} bg={selSet.has(d.id) ? 'var(--mantine-color-blue-0)' : undefined}
                    {...hover.bind(d)} onClick={() => toggleSel(d.id)} onDoubleClick={() => openDev(d.id)}>
                    <Table.Td onClick={(e) => e.stopPropagation()}>
                      <Checkbox aria-label="Merk" checked={selSet.has(d.id)}
                        onChange={(e) => { const on = e.currentTarget.checked; setSelected((s) => on ? [...s, d.id] : s.filter((x) => x !== d.id)); }} />
                    </Table.Td>
                    <Table.Td>{devNumber(d)}</Table.Td>
                    <Table.Td style={{ maxWidth: 380 }}><TitleWithPlace title={d.title} place={d.installations} />
                      {(d.tenant_id || d.common_area) && <Text size="xs" c="dimmed">{deviationTenantText(d, tenants.data)}</Text>}</Table.Td>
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
                {rows.length === 0 && <Table.Tr><Table.Td colSpan={9}><Text c="dimmed" ta="center" py="md">{total ? 'Ingen avvik med valgte filtre' : 'Ingen avvik'}</Text></Table.Td></Table.Tr>}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
          {moreRows}
        </Paper>
      )}
    </>
  );
}
