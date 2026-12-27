import { CustomerLogo, LogoActions, MediaOrMap, fetchLogo, useBuildingPoints } from '../components/PlaceMedia';
import { CoverEditor, coverOriginal } from '../components/CoverEditor';
import { CardTable } from '../components/CardTable';
import { useDeviationHover } from '../components/DeviationHover';
import { useShowMore } from '../components/ShowMore';
import { Anchor, Badge, Button, Card, Grid, Group, Stack, Table, Text, TextInput, Title } from '@mantine/core';
import { IconArrowsRightLeft, IconCrop, IconEdit, IconPlus, IconSearch } from '@tabler/icons-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useEffect } from 'react';
import { FormModal, type Field } from '../components/FormModal';
import { InspectionStatusBadge, ListRow, MoreMenu, PageHeader, SeverityBadge, StatusBadge, confirmDelete, Loading } from '../components/Ui';
import { useMe } from '../lib/auth';
import { blanksToNull, insertRow, softDelete, updateRow } from '../lib/db';
import { DISCIPLINES, devNumber, disciplineLabel, dueState, fmtDate, fmtDateTime } from '../lib/labels';
import { PLACE_SELECT, profileName, q, qIn, useCustomers, useProfiles } from '../lib/queries';
import { supabase } from '../lib/supabase';
import type { Building, Customer, Deviation, Inspection, InstallationWithPlace, ScheduleTask } from '../lib/types';
import { ScheduleTaskModal } from './Schedule';
import { PlanInspectionModal } from './Inspections';
import { ActionIcon, FileButton, Image } from '@mantine/core';
import { IconCamera, IconTrash } from '@tabler/icons-react';
import { PhotoGrid, notifyError, notifyOk } from '../components/Ui';
import { DropFiles } from '../components/DropFiles';
import { uploadPhoto, useSignedUrls } from '../lib/photos';
import { PLAN_MAX_SIDE } from '../lib/planMarker';
import { controlNumber, plannedLabel } from '../lib/labels';
import type { Attachment, DeviationAction, InspectionMeasurement, InspectionResult, WorkOrder } from '../lib/types';
import { HistoryTimeline, TrendList } from '../components/History';
import { MoveBuildingDialog } from '../components/MoveCustomer';
import { BuildingProject, BuildingTenants } from '../components/BuildingTenants';
import { buildHistory, buildTrends } from '../lib/history';

/** Historikk og måletrend for et anlegg: utbedringer, ordre, resultater og målinger fra fullførte kontroller. */
function useInstallationHistory(id: string, deviations: Deviation[] | undefined, inspections: Inspection[] | undefined) {
  const devIds = (deviations ?? []).map((d) => d.id);
  const orderIds = [...new Set((deviations ?? []).map((d) => d.work_order_id).filter((x): x is string => !!x))];
  const doneIds = (inspections ?? []).filter((k) => k.status === 'fullfort').map((k) => k.id);
  const extra = useQuery({
    queryKey: ['installation_history', id, devIds, orderIds, doneIds],
    enabled: deviations != null && inspections != null,
    queryFn: async () => {
      const [actions, orders, results, measurements] = await Promise.all([
        qIn<DeviationAction>(devIds, (ids) => supabase.from('deviation_actions').select('*').in('deviation_id', ids).is('deleted_at', null)),
        qIn<WorkOrder>(orderIds, (ids) => supabase.from('work_orders').select('*').in('id', ids).is('deleted_at', null)),
        qIn<InspectionResult>(doneIds, (ids) => supabase.from('inspection_results').select('*').in('inspection_id', ids).not('measured_value', 'is', null).is('deleted_at', null)),
        qIn<InspectionMeasurement>(doneIds, (ids) => supabase.from('inspection_measurements').select('*').in('inspection_id', ids).is('deleted_at', null)),
      ]);
      return { actions, orders, results, measurements };
    },
  });
  return useMemo(() => {
    const x = extra.data;
    return {
      events: buildHistory({ inspections: inspections ?? [], deviations: deviations ?? [], actions: x?.actions ?? [], orders: x?.orders ?? [] }),
      trends: [...buildTrends(inspections ?? [], x?.results ?? [], x?.measurements ?? []).values()],
    };
  }, [extra.data, inspections, deviations]);
}

export const customerFields: Field[] = [
  { key: 'name', label: 'Navn', type: 'lookup', lookup: 'company', required: true, placeholder: 'Skriv firmanavn eller org.nr' },
  { key: 'org_no', label: 'Org.nr', type: 'text' },
  { key: 'contact_name', label: 'Kontaktperson', type: 'text' },
  { key: 'contact_phone', label: 'Telefon', type: 'text' },
  { key: 'contact_email', label: 'E-post', type: 'text' },
  { key: 'account_manager_id', label: 'Kundeansvarlig (hos oss)', type: 'profile', placeholder: 'Velg prosjektleder', description: 'Kan overstyres per bygg' },
  { key: 'website', label: 'Hjemmeside', type: 'text', placeholder: 'F.eks. www.firma.no', description: 'Brukes til å hente logo' },
  { key: 'invoice_address', label: 'Fakturaadresse', type: 'textarea' },
  { key: 'mail_note', label: 'Ekstra tekst i e-post med rapporter', type: 'textarea', placeholder: 'F.eks. Vaktmester Ola Hansen følger opp kontrollene for alle barnehagene. Ta kontakt med ham ved spørsmål.', description: 'Kommer helt til slutt i e-posten til alle bygg hos kunden' },
  { key: 'notes', label: 'Notater', type: 'textarea' },
];
export const buildingFields: Field[] = [
  { key: 'name', label: 'Navn', type: 'text', required: true },
  { key: 'address', label: 'Adresse', type: 'lookup', lookup: 'address', placeholder: 'Skriv adresse, f.eks. Storgata 1 Oslo' },
  { key: 'postal_code', label: 'Postnr', type: 'text' },
  { key: 'city', label: 'Poststed', type: 'text' },
  { key: 'gnr_bnr', label: 'Gnr/bnr', type: 'text' },
  { key: 'contact_name', label: 'Kontaktperson for bygget', type: 'text', placeholder: 'F.eks. forvalter – tomt = kundens kontakt' },
  { key: 'contact_phone', label: 'Telefon', type: 'text' },
  { key: 'contact_email', label: 'E-post', type: 'text' },
  { key: 'account_manager_id', label: 'Kundeansvarlig for bygget', type: 'profile', placeholder: 'Tomt = kundens ansvarlige' },
  { key: 'report_email', label: 'E-post for servicerapporter', type: 'text', placeholder: 'Tomt = kontaktpersonens e-post', description: 'Mottaker når rapporter sendes på e-post' },
  { key: 'report_cc', label: 'Ekstra kopi av rapporter', type: 'text', placeholder: 'F.eks. eier – flere skilles med komma', description: 'I tillegg til kundeansvarlig og ansvarlig for serviceavtaler' },
  { key: 'notes', label: 'Notater', type: 'textarea' },
];
const installationFields: Field[] = [
  { key: 'discipline', label: 'Fag', type: 'select', options: DISCIPLINES, required: true },
  { key: 'name', label: 'Navn', type: 'text', required: true, placeholder: 'F.eks. «Brannalarm, AutroSafe»' },
  { key: 'manufacturer', label: 'Produsent', type: 'text' },
  { key: 'model', label: 'Modell', type: 'text' },
  { key: 'serial_no', label: 'Serienummer', type: 'text' },
  { key: 'location', label: 'Plassering', type: 'text' },
  { key: 'installed_year', label: 'Installasjonsår', type: 'number', min: 1900 },
  { key: 'description', label: 'Beskrivelse', type: 'textarea' },
];

export const pick = (row: object | null | undefined, fields: Field[]) =>
  Object.fromEntries(fields.map((f) => [f.key, (row as Record<string, unknown> | null)?.[f.key] ?? (f.type === 'number' ? null : '')]));

// ============================================================================ Kundeliste

export function CustomersPage() {
  const { orgId } = useMe();
  const qc = useQueryClient();
  const nav = useNavigate();
  const customers = useCustomers();
  const [search, setSearch] = useState('');
  const [creating, setCreating] = useState(false);
  const [params, setParams] = useSearchParams();
  // «+ Ny → Ny kunde» fra toppmenyen
  useEffect(() => { if (params.get('ny') === '1') { setCreating(true); setParams({}, { replace: true }); } }, [params, setParams]);
  const list = useMemo(() => {
    const s = search.trim().toLowerCase();
    return (customers.data ?? []).filter((c) => !s || [c.name, c.contact_name, c.org_no].some((x) => x?.toLowerCase().includes(s)));
  }, [customers.data, search]);
  const { shown: visible, more } = useShowMore(list);

  return (
    <>
      <PageHeader title="Kunder" subtitle={`${customers.data?.length ?? 0} kunder`}
        actions={<Button leftSection={<IconPlus size={16} />} onClick={() => setCreating(true)}>Ny kunde</Button>} />
      <TextInput leftSection={<IconSearch size={16} />} placeholder="Søk kunde" value={search} onChange={(e) => setSearch(e.currentTarget.value)} mb="md" maw={360} />
      {customers.isLoading ? <Loading what="kunder" /> : (
        <Card withBorder p={0}>
          <CardTable minWidth={420}><Table highlightOnHover>
            <Table.Thead><Table.Tr><Table.Th>Navn</Table.Th><Table.Th>Org.nr</Table.Th><Table.Th>Kontakt</Table.Th><Table.Th>Telefon</Table.Th></Table.Tr></Table.Thead>
            <Table.Tbody>
              {visible.map((c) => (
                <Table.Tr key={c.id} style={{ cursor: 'pointer' }} onClick={() => nav(`/kunder/${c.id}`)}>
                  <Table.Td fw={500}>{c.name}</Table.Td><Table.Td>{c.org_no ?? '–'}</Table.Td>
                  <Table.Td>{c.contact_name ?? '–'}</Table.Td><Table.Td>{c.contact_phone ?? '–'}</Table.Td>
                </Table.Tr>
              ))}
              {list.length === 0 && <Table.Tr><Table.Td colSpan={4}><Text c="dimmed" ta="center" py="md">Ingen kunder</Text></Table.Td></Table.Tr>}
            </Table.Tbody>
          </Table></CardTable>
          {more}
        </Card>
      )}
      <FormModal opened={creating} onClose={() => setCreating(false)} title="Ny kunde" fields={customerFields} initial={pick(null, customerFields)}
        onSubmit={async (v) => {
          const c = await insertRow<Customer>('customers', orgId, blanksToNull(v));
          qc.invalidateQueries({ queryKey: ['customers'] });
          // Logo fra hjemmesiden (fra Brønnøysund) hentes i bakgrunnen; feiler stille
          if (c.website) void fetchLogo(c.id).then(() => qc.invalidateQueries({ queryKey: ['customer', c.id] })).catch(() => undefined);
          nav(`/kunder/${c.id}`);
        }} />
    </>
  );
}

// ============================================================================ Kunde

export function CustomerPage() {
  const { id = '' } = useParams();
  const { orgId, isAdmin } = useMe();
  const qc = useQueryClient();
  const nav = useNavigate();
  const customer = useQuery({ queryKey: ['customer', id], queryFn: () => q<Customer>(supabase.from('customers').select('*').eq('id', id).single()) });
  const buildings = useQuery({
    queryKey: ['buildings', id],
    queryFn: () => q<Building[]>(supabase.from('buildings').select('*').eq('customer_id', id).is('deleted_at', null).order('name')),
  });
  const [editing, setEditing] = useState(false);
  const [adding, setAdding] = useState(false);
  const points = useBuildingPoints(buildings.data);
  const profiles = useProfiles();
  const c = customer.data;
  if (customer.isLoading) return <Loading what="kunden" />;
  if (!c) return <Text c="red">Fant ikke kunden</Text>;

  return (
    <>
      <PageHeader title={c.name} crumbs={[{ label: 'Kunder', to: '/kunder' }]}
        actions={<>
          <Button variant="default" leftSection={<IconEdit size={16} />} onClick={() => setEditing(true)}>Rediger</Button>
          <MoreMenu items={[isAdmin && { label: 'Slett kunden', danger: true, onClick: () => confirmDelete('kunden', async () => { await softDelete('customers', id); qc.invalidateQueries({ queryKey: ['customers'] }); nav('/kunder'); }) }]} />
        </>} />
      <Grid gutter="xl">
        <Grid.Col span={{ base: 12, md: 4 }}>
          <Card withBorder>
            <Stack gap={8}>
              <MediaOrMap mediaLabel="Logo" points={points.data} w={280} h={160} media={<CustomerLogo customer={c} w={280} h={160} />} />
              <LogoActions customer={c} />
            </Stack>
            <Stack gap="sm" mt="md">
              {[['Org.nr', c.org_no], ['Kundeansvarlig', profileName(profiles.data, c.account_manager_id ?? null)], ['Hjemmeside', c.website], ['Kontakt', c.contact_name], ['Telefon', c.contact_phone], ['E-post', c.contact_email], ['Fakturaadresse', c.invoice_address], ['Tekst i e-post', c.mail_note], ['Notater', c.notes]]
                .filter(([k, v]) => v && v !== '–' || k === 'Org.nr' || k === 'Kontakt')
                .map(([k, v]) => (
                  <div key={k}>
                    <Text size="xs" c="dimmed" tt="uppercase" fw={600} style={{ letterSpacing: 0.4 }}>{k}</Text>
                    <Text size="sm" style={{ whiteSpace: 'pre-wrap' }}>{v || '–'}</Text>
                  </div>
                ))}
            </Stack>
          </Card>
        </Grid.Col>
        <Grid.Col span={{ base: 12, md: 8 }}>
          <Card withBorder>
            <Group justify="space-between" mb="xs">
              <Title order={4}>Bygg</Title>
              <Button size="xs" leftSection={<IconPlus size={14} />} onClick={() => setAdding(true)}>Nytt bygg</Button>
            </Group>
            <CardTable minWidth={420}><Table highlightOnHover>
              <Table.Tbody>
                {(buildings.data ?? []).map((b) => (
                  <Table.Tr key={b.id} style={{ cursor: 'pointer' }} onClick={() => nav(`/bygg/${b.id}`)}>
                    <Table.Td fw={500}>{b.name}</Table.Td>
                    <Table.Td>{[b.address, [b.postal_code, b.city].filter(Boolean).join(' ')].filter(Boolean).join(', ') || '–'}</Table.Td>
                  </Table.Tr>
                ))}
                {(buildings.data ?? []).length === 0 && <Table.Tr><Table.Td><Text c="dimmed" size="sm">Ingen bygg</Text></Table.Td></Table.Tr>}
              </Table.Tbody>
            </Table></CardTable>
          </Card>
        </Grid.Col>
      </Grid>
      <FormModal opened={editing} onClose={() => setEditing(false)} title="Rediger kunde" fields={customerFields} initial={pick(c, customerFields)}
        onSubmit={async (v) => { await updateRow('customers', id, blanksToNull(v)); qc.invalidateQueries({ queryKey: ['customer', id] }); qc.invalidateQueries({ queryKey: ['customers'] }); }} />
      <FormModal opened={adding} onClose={() => setAdding(false)} title="Nytt bygg" fields={buildingFields} initial={pick(null, buildingFields)}
        onSubmit={async (v) => { await insertRow('buildings', orgId, { ...blanksToNull(v), customer_id: id }); qc.invalidateQueries({ queryKey: ['buildings', id] }); }} />
    </>
  );
}

// ============================================================================ Bygg

export function BuildingPage() {
  const { id = '' } = useParams();
  const { orgId, isAdmin } = useMe();
  const qc = useQueryClient();
  const nav = useNavigate();
  const uploadCover = async (f: File | null) => {
    if (!f) return;
    try { await uploadPhoto(orgId, { table: 'buildings', id }, f, 'forside'); notifyOk('Forsidebildet er lastet opp'); qc.invalidateQueries({ queryKey: ['covers', id] }); }
    catch (e) { notifyError(e); }
  };
  const building = useQuery({
    queryKey: ['building', id],
    queryFn: () => q<Building & { customers: Customer }>(supabase.from('buildings').select('*, customers(*)').eq('id', id).single()),
  });
  const installations = useQuery({
    queryKey: ['installations', 'building', id],
    queryFn: () => q<InstallationWithPlace[]>(supabase.from('installations').select('*').eq('building_id', id).is('deleted_at', null).order('discipline')),
  });
  const covers = useQuery({
    queryKey: ['covers', id],
    queryFn: () => q<Attachment[]>(supabase.from('attachments').select('*').eq('building_id', id).eq('kind', 'forside').is('deleted_at', null).order('created_at', { ascending: false })),
  });
  const [editing, setEditing] = useState(false);
  const [adding, setAdding] = useState(false);
  const [cropping, setCropping] = useState(false);
  const [moving, setMoving] = useState(false);
  const profilesB = useProfiles();
  const b = building.data;
  if (building.isLoading) return <Loading what="bygget" />;
  if (!b) return <Text c="red">Fant ikke bygget</Text>;

  return (
    <>
      <PageHeader title={b.name} crumbs={[{ label: 'Kunder', to: '/kunder' }, { label: b.customers?.name ?? 'Kunde', to: `/kunder/${b.customer_id}` }]}
        subtitle={[b.address, [b.postal_code, b.city].filter(Boolean).join(' ')].filter(Boolean).join(', ')}
        actions={<>
          <Button variant="default" leftSection={<IconEdit size={16} />} onClick={() => setEditing(true)}>Rediger</Button>
          <MoreMenu items={[isAdmin && b.customer_history !== undefined && { label: 'Flytt til annen kunde', icon: <IconArrowsRightLeft size={16} />, onClick: () => setMoving(true) }, isAdmin && { label: 'Slett bygget', danger: true, onClick: () => confirmDelete('bygget', async () => { await softDelete('buildings', id); nav(`/kunder/${b.customer_id}`); }) }]} />
        </>} />
      <Grid gutter="xl">
        <Grid.Col span={{ base: 12, lg: 8 }}>
          <Stack gap="xl">
            <Card>
              <Group justify="space-between" mb="xs">
                <Title order={4}>Anlegg</Title>
                <Button size="xs" variant="default" leftSection={<IconPlus size={14} />} onClick={() => setAdding(true)}>Nytt anlegg</Button>
              </Group>
              <CardTable minWidth={420}><Table highlightOnHover>
                <Table.Thead><Table.Tr><Table.Th>Fag</Table.Th><Table.Th>Navn</Table.Th><Table.Th>Produsent/modell</Table.Th><Table.Th>Plassering</Table.Th></Table.Tr></Table.Thead>
                <Table.Tbody>
                  {(installations.data ?? []).map((i) => (
                    <Table.Tr key={i.id} style={{ cursor: 'pointer' }} onClick={() => nav(`/anlegg/${i.id}`)}>
                      <Table.Td><Badge variant="light">{disciplineLabel(i.discipline)}</Badge></Table.Td>
                      <Table.Td fw={500}>{i.name}</Table.Td>
                      <Table.Td>{[i.manufacturer, i.model].filter(Boolean).join(' ') || '–'}</Table.Td>
                      <Table.Td>{i.location ?? '–'}</Table.Td>
                    </Table.Tr>
                  ))}
                  {(installations.data ?? []).length === 0 && <Table.Tr><Table.Td colSpan={4}><Text c="dimmed" size="sm">Ingen anlegg</Text></Table.Td></Table.Tr>}
                </Table.Tbody>
              </Table></CardTable>
            </Card>
            <BuildingTenants buildingId={id} />
          </Stack>
        </Grid.Col>
        <Grid.Col span={{ base: 12, lg: 4 }}>
          <Stack gap="xl">
            <BuildingProject b={b} />
            <Card>
              <Title order={4} mb="sm">Kontakt</Title>
              <Stack gap={6}>
                <Text size="sm">{[b.address, [b.postal_code, b.city].filter(Boolean).join(' ')].filter(Boolean).join(', ') || '–'}</Text>
                {b.gnr_bnr && <Text size="sm" c="dimmed">Gnr/bnr {b.gnr_bnr}</Text>}
                {(b.contact_name || b.contact_phone || b.contact_email) && <Text size="sm">{[b.contact_name, b.contact_phone, b.contact_email].filter(Boolean).join(' · ')}</Text>}
                {b.account_manager_id && <Text size="sm" c="dimmed">Kundeansvarlig: {profileName(profilesB.data, b.account_manager_id)}</Text>}
                {[...(b.customer_history ?? [])].reverse().map((h, n) => <Text key={n} size="sm" c="dimmed">Tidligere kunde: {h.name} (til {fmtDate(h.to)})</Text>)}
              </Stack>
            </Card>
            <DropFiles accept="image/*" multiple={false} label="Slipp bildet her" onFiles={([f]) => void uploadCover(f)}>
            <Card>
              <Group justify="space-between" mb="sm">
                <Title order={4}>Forsidebilde</Title>
                <Group gap={6}>
                  {!!covers.data?.length && <ActionIcon variant="default" size="lg" aria-label="Juster utsnitt" onClick={() => setCropping(true)}><IconCrop size={16} /></ActionIcon>}
                  <FileButton accept="image/*" onChange={uploadCover}>
                    {(props) => <Button {...props} size="xs" variant="default" leftSection={<IconCamera size={14} />}>Last opp</Button>}
                  </FileButton>
                </Group>
              </Group>
              {cropping && coverOriginal(covers.data) && (
                <CoverEditor buildingId={id} original={coverOriginal(covers.data)!} onClose={() => setCropping(false)} onSaved={() => qc.invalidateQueries({ queryKey: ['covers', id] })} />
              )}
              <PhotoGrid single photos={covers.data?.slice(0, 1)} empty="Ingen forsidebilde. Ta et bilde av bygget i appen eller last opp her." />
              <Text size="xs" c="dimmed" mt="xs">Brukes på forsiden av rapportene.</Text>
            </Card>
            </DropFiles>
            <BuildingPlans buildingId={id} />
          </Stack>
        </Grid.Col>
      </Grid>
      {moving && <MoveBuildingDialog b={b} onClose={() => setMoving(false)} />}
      <FormModal opened={editing} onClose={() => setEditing(false)} title="Rediger bygg" fields={buildingFields} initial={pick(b, buildingFields)}
        onSubmit={async (v) => { await updateRow('buildings', id, blanksToNull(v)); qc.invalidateQueries({ queryKey: ['building', id] }); }} />
      <FormModal opened={adding} onClose={() => setAdding(false)} title="Nytt anlegg" fields={installationFields}
        initial={{ ...pick(null, installationFields), discipline: 'brannalarm' }}
        onSubmit={async (v) => {
          await insertRow('installations', orgId, { ...blanksToNull(v), building_id: id });
          qc.invalidateQueries({ queryKey: ['installations'] });
        }} />
    </>
  );
}

// ============================================================================ Anlegg

export function InstallationPage() {
  const { id = '' } = useParams();
  const { isAdmin } = useMe();
  const qc = useQueryClient();
  const nav = useNavigate();
  const profiles = useProfiles();
  const inst = useQuery({
    queryKey: ['installation', id],
    queryFn: () => q<InstallationWithPlace>(supabase.from('installations').select(PLACE_SELECT).eq('id', id).single()),
  });
  const hover = useDeviationHover();
  const deviations = useQuery({
    queryKey: ['deviations', 'installation', id],
    queryFn: () => q<Deviation[]>(supabase.from('deviations').select('*').eq('installation_id', id).is('deleted_at', null).order('created_at', { ascending: false })),
  });
  const inspections = useQuery({
    queryKey: ['inspections', id],
    queryFn: () => q<Inspection[]>(supabase.from('inspections').select('*').eq('installation_id', id).is('deleted_at', null).order('started_at', { ascending: false })),
  });
  const tasks = useQuery({
    queryKey: ['schedule', 'installation', id],
    queryFn: () => q<ScheduleTask[]>(supabase.from('schedule_tasks').select('*').eq('installation_id', id).is('deleted_at', null).order('next_due')),
  });
  const history = useInstallationHistory(id, deviations.data, inspections.data);
  const [editing, setEditing] = useState(false);
  const [task, setTask] = useState<ScheduleTask | 'new' | null>(null);
  const [planning, setPlanning] = useState(false);
  const [showClosed, setShowClosed] = useState(false);
  const i = inst.data;
  if (inst.isLoading) return <Loading what="anlegget" />;
  if (!i) return <Text c="red">Fant ikke anlegget</Text>;
  const devs = (deviations.data ?? []).filter((d) => showClosed || d.status === 'apen');

  return (
    <>
      <PageHeader title={i.name}
        crumbs={[
          { label: 'Kunder', to: '/kunder' },
          ...(i.buildings?.customers ? [{ label: i.buildings.customers.name, to: `/kunder/${i.buildings.customers.id}` }] : []),
          ...(i.buildings ? [{ label: i.buildings.name, to: `/bygg/${i.buildings.id}` }] : []),
        ]}
        subtitle={[disciplineLabel(i.discipline), [i.manufacturer, i.model].filter(Boolean).join(' '), i.serial_no && `S/N ${i.serial_no}`, i.location].filter(Boolean).join(' · ')}
        actions={<>
          <Button variant="default" leftSection={<IconEdit size={16} />} onClick={() => setEditing(true)}>Rediger</Button>
          <MoreMenu items={[isAdmin && { label: 'Slett anlegget', danger: true, onClick: () => confirmDelete('anlegget', async () => { await softDelete('installations', id); nav(i.buildings ? `/bygg/${i.buildings.id}` : '/kunder'); }) }]} />
        </>} />
      <Grid gutter="xl">
        <Grid.Col span={{ base: 12, lg: 7 }}>
          <Card withBorder>
            <Group justify="space-between" mb="xs">
              <Title order={4}>Avvik</Title>
              <Button size="xs" variant="subtle" onClick={() => setShowClosed((s) => !s)}>{showClosed ? 'Skjul lukkede' : 'Vis lukkede'}</Button>
            </Group>
            <Stack gap={4}>
              {hover.layer}
              {devs.map((d) => (
                <div key={d.id} {...hover.bind(d)}><ListRow onClick={() => nav(`/avvik/${d.id}`)}
                  left={<Text size="sm" c="dimmed" w={44}>{devNumber(d)}</Text>}
                  title={d.title}
                  sub={d.due_date ? `Frist ${fmtDate(d.due_date)}` : undefined}
                  right={<><SeverityBadge d={d} /><StatusBadge status={d.status} /></>} /></div>
              ))}
              {devs.length === 0 && <Text c="dimmed" size="sm">Ingen {showClosed ? '' : 'åpne '}avvik</Text>}
            </Stack>
          </Card>
          <Card withBorder mt="lg">
            <Group justify="space-between" mb="xs">
              <Title order={4}>Kontroller</Title>
              <Button size="xs" leftSection={<IconPlus size={14} />} onClick={() => setPlanning(true)}>Ny kontroll</Button>
            </Group>
            <Stack gap={4}>
              {(inspections.data ?? []).map((k) => (
                <ListRow key={k.id} onClick={() => nav(`/kontroller/${k.id}`)}
                  left={<Text size="sm" c="dimmed" w={44}>{controlNumber(k)}</Text>}
                  title={k.title ?? 'Kontroll'}
                  sub={`${k.status === 'planlagt' ? `Planlagt ${plannedLabel(k)}` : fmtDateTime(k.completed_at ?? k.started_at)} · ${profileName(profiles.data, k.performed_by)}`}
                  right={<InspectionStatusBadge status={k.status} />} />
              ))}
              {(inspections.data ?? []).length === 0 && <Text c="dimmed" size="sm">Ingen kontroller ennå.</Text>}
            </Stack>
          </Card>
        </Grid.Col>
        <Grid.Col span={{ base: 12, lg: 5 }}>
          {i.description && <Card withBorder mb="lg"><Title order={4} mb="xs">Beskrivelse</Title><Text size="sm" style={{ whiteSpace: 'pre-wrap' }}>{i.description}</Text></Card>}
          <Card withBorder>
            <Group justify="space-between" mb="xs">
              <Title order={4}>Årshjul</Title>
              <Button size="xs" variant="default" leftSection={<IconPlus size={14} />} onClick={() => setTask('new')}>Ny oppgave</Button>
            </Group>
            <Stack gap="xs">
              {(tasks.data ?? []).map((t) => {
                const st = dueState(t.next_due);
                return (
                  <Group key={t.id} justify="space-between" wrap="nowrap">
                    <div>
                      <Anchor size="sm" onClick={() => setTask(t)}>{t.title}</Anchor>
                      <Text size="xs" c="dimmed">Hver {t.interval_months}. mnd · {profileName(profiles.data, t.assigned_to)}{!t.active && ' · inaktiv'}</Text>
                    </div>
                    <Badge color={st === 'overdue' ? 'red' : st === 'soon' ? 'orange' : 'gray'} variant="light">{fmtDate(t.next_due)}</Badge>
                  </Group>
                );
              })}
              {(tasks.data ?? []).length === 0 && <Text c="dimmed" size="sm">Ingen oppgaver i årshjulet</Text>}
            </Stack>
          </Card>
          {history.trends.length > 0 && <Card withBorder mt="lg">
            <Title order={4} mb="xs">Måleverdier over tid</Title>
            <TrendList trends={history.trends} />
          </Card>}
          <Card withBorder mt="lg">
            <Title order={4} mb="sm">Historikk</Title>
            <HistoryTimeline initial={5} events={history.events}
              onOpen={(e) => nav(e.link.kind === 'inspection' ? `/kontroller/${e.link.id}` : e.link.kind === 'order' ? `/ordre/${e.link.id}` : `/avvik/${e.link.id}`)} />
          </Card>
        </Grid.Col>
      </Grid>
      <FormModal opened={editing} onClose={() => setEditing(false)} title="Rediger anlegg" fields={installationFields} initial={pick(i, installationFields)}
        onSubmit={async (v) => { await updateRow('installations', id, blanksToNull(v)); qc.invalidateQueries({ queryKey: ['installation', id] }); qc.invalidateQueries({ queryKey: ['installations'] }); }} />
      <ScheduleTaskModal task={task} fixedInstallation={i} onClose={() => setTask(null)} />
      <PlanInspectionModal opened={planning} onClose={() => setPlanning(false)} installation={i} />
    </>
  );
}

/** Plantegninger på bygget: brukes til å merke hvor avvik er (i appen). Bilder, med navn. */
function BuildingPlans({ buildingId }: { buildingId: string }) {
  const { orgId } = useMe();
  const qc = useQueryClient();
  const [name, setName] = useState('');
  const plans = useQuery({
    queryKey: ['plans', buildingId],
    queryFn: () => q<Attachment[]>(supabase.from('attachments').select('*').eq('building_id', buildingId).eq('kind', 'plantegning').is('deleted_at', null).order('caption')),
  });
  const urls = useSignedUrls(plans.data);
  // Ett bilde: navnet fra feltet (ellers filnavnet). Flere (dra og slipp): filnavnene.
  const uploadPlans = async (files: File[]) => {
    try {
      for (const f of files) await uploadPhoto(orgId, { table: 'buildings', id: buildingId }, f, 'plantegning',
        { caption: (files.length === 1 && name.trim()) || f.name.replace(/\.[^.]+$/, ''), maxSide: PLAN_MAX_SIDE });
      setName(''); notifyOk(files.length > 1 ? `${files.length} tegninger er lastet opp` : 'Tegningen er lastet opp'); qc.invalidateQueries({ queryKey: ['plans', buildingId] });
    } catch (e) { notifyError(e); }
  };
  return (
    <DropFiles accept="image/*" label="Slipp tegningene her" onFiles={(f) => void uploadPlans(f)}>
    <Card>
      <Group justify="space-between" mb="sm" align="center">
        <Title order={4}>Plantegninger</Title>
        <Group gap="xs" align="flex-end">
          <TextInput size="xs" placeholder="Navn, f.eks. 1. etg" value={name} onChange={(e) => setName(e.currentTarget.value)} w={130} aria-label="Navn på tegningen" />
          <FileButton accept="image/*" onChange={(f) => f && void uploadPlans([f])}>
            {(props) => <Button {...props} size="xs" variant="default" leftSection={<IconPlus size={14} />}>Last opp</Button>}
          </FileButton>
        </Group>
      </Group>
      {(plans.data ?? []).length === 0 ? <Text size="sm" c="dimmed">Ingen tegninger. Brukes til å merke hvor avvik er.</Text> : (
        <Group gap="md">
          {(plans.data ?? []).map((p) => (
            <Stack key={p.id} gap={4} w={160}>
              <Anchor href={urls.data?.[p.storage_path]} target="_blank">
                <Image src={urls.data?.[p.storage_path]} h={120} w={160} fit="contain" radius="sm" bg="gray.1" alt={p.caption ?? 'Plantegning'} />
              </Anchor>
              <Group gap={4} justify="space-between" wrap="nowrap">
                <Text size="xs" fw={600} truncate>{p.caption || 'Plantegning'}</Text>
                <ActionIcon size="sm" variant="subtle" color="red" aria-label="Slett tegningen"
                  onClick={() => confirmDelete(`tegningen «${p.caption ?? ''}»`, async () => { await softDelete('attachments', p.id); qc.invalidateQueries({ queryKey: ['plans', buildingId] }); })}>
                  <IconTrash size={14} />
                </ActionIcon>
              </Group>
            </Stack>
          ))}
        </Group>
      )}
    </Card>
    </DropFiles>
  );
}
