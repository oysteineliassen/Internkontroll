import { ActionIcon, Box, Button, Group, Modal, NumberInput, Select, Stack, Text, Textarea, TextInput } from '@mantine/core';
import { IconAlertCircle, IconCamera, IconChevronRight, IconPencil, IconPlayerPlay, IconPlus, IconSearch } from '@tabler/icons-react';
import { useState } from 'react';
import { LookupInput } from '../components/LookupInput';
import { useAddPlan, usePlans } from './PlanPicker';
import { addressPatch, companyPatch } from '../lib/lookup';
import { useNavigate, useParams } from 'react-router-dom';
import { DISCIPLINES, disciplineLabel, controlNumber, INSPECTION_STATUS } from '../lib/labels';
import type { Building, ChecklistTemplate, Customer, Deviation, Inspection, Installation } from '../lib/types';
import { addPhoto, createStandaloneDeviation, saveBuilding, saveCustomer, saveInstallation, startInspection } from '../offline/repo';
import { useInstallationHistory, useRow, useRows, useTable } from './data';
import { HistoryTimeline, TrendList } from '../components/History';
import { BottomBar, DarkHeader, Empty, GroupHeader, Row, Screen, Thumb } from './ui';
import { notifyError } from './util';
import { localDb } from '../offline/localdb';
import { useLiveQuery } from 'dexie-react-hooks';

type FieldDef = { key: string; label: string; type?: 'text' | 'textarea' | 'number' | 'discipline' | 'company' | 'address'; required?: boolean };

/** Enkel redigering i modal (kunde, bygg, anlegg). */
function EditModal({ opened, title, fields, initial, onClose, onSave }: {
  opened: boolean; title: string; fields: FieldDef[]; initial: Record<string, unknown>; onClose: () => void; onSave: (v: Record<string, unknown>) => Promise<unknown>;
}) {
  const [v, setV] = useState<Record<string, unknown>>(initial);
  const [busy, setBusy] = useState(false);
  const key = JSON.stringify(initial);
  const [lastKey, setLastKey] = useState(key);
  if (opened && key !== lastKey) { setLastKey(key); setV(initial); }
  return (
    <Modal opened={opened} onClose={onClose} title={title} centered>
      <Stack gap="xs">
        {fields.map((f) => f.type === 'textarea'
          ? <Textarea key={f.key} label={f.label} autosize minRows={2} value={(v[f.key] as string) ?? ''} onChange={(e) => setV({ ...v, [f.key]: e.currentTarget.value })} />
          : f.type === 'number'
            ? <NumberInput key={f.key} label={f.label} hideControls value={(v[f.key] as number) ?? ''} onChange={(x) => setV({ ...v, [f.key]: x === '' ? null : Number(x) })} />
            : f.type === 'company' || f.type === 'address'
              ? (f.type === 'company'
                ? <LookupInput key={f.key} kind="company" label={f.label} required={f.required} value={(v[f.key] as string) ?? ''}
                    onChange={(x) => setV((s) => ({ ...s, [f.key]: x }))} onPick={(c) => setV((s) => ({ ...s, ...companyPatch(c) }))} />
                : <LookupInput key={f.key} kind="address" label={f.label} required={f.required} value={(v[f.key] as string) ?? ''}
                    onChange={(x) => setV((s) => ({ ...s, [f.key]: x }))} onPick={(a) => setV((s) => ({ ...s, ...addressPatch(a, s) }))} />)
            : f.type === 'discipline'
              ? <Select key={f.key} label={f.label} allowDeselect={false} data={DISCIPLINES} value={(v[f.key] as string) ?? null} onChange={(x) => setV({ ...v, [f.key]: x })} comboboxProps={{ withinPortal: true }} />
              : <TextInput key={f.key} label={f.label} required={f.required} value={(v[f.key] as string) ?? ''} onChange={(e) => setV({ ...v, [f.key]: e.currentTarget.value })} />)}
        <Group justify="flex-end" mt="xs">
          <Button variant="default" onClick={onClose}>Avbryt</Button>
          <Button color="dark" loading={busy} onClick={async () => {
            const missing = fields.find((f) => f.required && !String(v[f.key] ?? '').trim());
            if (missing) return notifyError(new Error(`${missing.label} må fylles ut`));
            setBusy(true);
            try {
              const clean: Record<string, unknown> = {};
              for (const [k, x] of Object.entries(v)) clean[k] = typeof x === 'string' && x.trim() === '' ? null : x;
              await onSave(clean); onClose();
            } catch (e) { notifyError(e); } finally { setBusy(false); }
          }}>Lagre</Button>
        </Group>
      </Stack>
    </Modal>
  );
}

const CUSTOMER_FIELDS: FieldDef[] = [
  { key: 'name', label: 'Navn', required: true, type: 'company' }, { key: 'org_no', label: 'Org.nr' }, { key: 'contact_name', label: 'Kontaktperson' },
  { key: 'contact_phone', label: 'Telefon' }, { key: 'contact_email', label: 'E-post' }, { key: 'notes', label: 'Notater', type: 'textarea' },
];
const BUILDING_FIELDS: FieldDef[] = [
  { key: 'name', label: 'Navn', required: true }, { key: 'address', label: 'Adresse', type: 'address' }, { key: 'postal_code', label: 'Postnr' },
  { key: 'city', label: 'Sted' }, { key: 'gnr_bnr', label: 'Gnr/bnr' },
  { key: 'contact_name', label: 'Kontaktperson for bygget' }, { key: 'contact_phone', label: 'Telefon' }, { key: 'contact_email', label: 'E-post' },
  { key: 'notes', label: 'Notater', type: 'textarea' },
];
const INSTALLATION_FIELDS: FieldDef[] = [
  { key: 'discipline', label: 'Fag', type: 'discipline' }, { key: 'name', label: 'Navn', required: true }, { key: 'manufacturer', label: 'Fabrikat' },
  { key: 'model', label: 'Modell' }, { key: 'serial_no', label: 'Serienr' }, { key: 'location', label: 'Plassering' },
  { key: 'installed_year', label: 'Installert år', type: 'number' }, { key: 'description', label: 'Beskrivelse', type: 'textarea' },
];

export function CustomersPage() {
  const nav = useNavigate();
  const customers = useTable<Customer>('customers') ?? [];
  const [q, setQ] = useState('');
  const [creating, setCreating] = useState(false);
  const list = customers.filter((c) => !q.trim() || [c.name, c.contact_name].some((x) => x?.toLowerCase().includes(q.trim().toLowerCase())))
    .sort((a, b) => a.name.localeCompare(b.name, 'nb'));
  return (
    <Screen top={<>
      <DarkHeader title="Kunder og anlegg" onBack={() => nav('/m')} right={<ActionIcon variant="transparent" c="white" onClick={() => setCreating(true)} aria-label="Ny kunde"><IconPlus /></ActionIcon>} />
      <Box bg="white" p={8}><TextInput placeholder="Søk kunde" leftSection={<IconSearch size={16} />} value={q} onChange={(e) => setQ(e.currentTarget.value)} /></Box>
    </>}>
      {list.map((c) => (
        <Row key={c.id} onClick={() => nav(`/m/kunde/${c.id}`)}>
          <Box style={{ flex: 1 }}><Text fw={500}>{c.name}</Text><Text size="xs" c="dimmed">{[c.contact_name, c.contact_phone].filter(Boolean).join(' · ')}</Text></Box>
          <IconChevronRight size={18} color="#868E96" />
        </Row>
      ))}
      {list.length === 0 && <Empty>{q ? 'Ingen treff' : 'Ingen kunder. Synkroniser for å hente data.'}</Empty>}
      <EditModal opened={creating} title="Ny kunde" fields={CUSTOMER_FIELDS} initial={{}} onClose={() => setCreating(false)}
        onSave={async (v) => nav(`/m/kunde/${(await saveCustomer(v as Partial<Customer>)).id}`)} />
    </Screen>
  );
}

export function CustomerPage() {
  const { id = '' } = useParams();
  const nav = useNavigate();
  const c = useRow<Customer>('customers', id);
  const buildings = useRows<Building>('buildings', 'customer_id', id, (a, b) => a.name.localeCompare(b.name, 'nb')) ?? [];
  const [editing, setEditing] = useState(false);
  const [creating, setCreating] = useState(false);
  if (!c) return null;
  return (
    <Screen top={<DarkHeader title={c.name} onBack={() => nav(-1)} right={<ActionIcon variant="transparent" c="white" onClick={() => setEditing(true)} aria-label="Endre"><IconPencil /></ActionIcon>} />}>
      <Box p={12}><Text size="sm" c="dimmed">{[c.contact_name, c.contact_phone, c.contact_email].filter(Boolean).join(' · ') || 'Ingen kontaktinfo'}</Text></Box>
      <GroupHeader title="Bygg" count={buildings.length} collapsed={false} onToggle={() => {}} right={<Button size="compact-xs" variant="subtle" onClick={(e) => { e.stopPropagation(); setCreating(true); }}>Nytt</Button>} />
      {buildings.map((b) => (
        <Row key={b.id} onClick={() => nav(`/m/bygg/${b.id}`)}>
          <Box style={{ flex: 1 }}><Text fw={500}>{b.name}</Text><Text size="xs" c="dimmed">{[b.address, b.city].filter(Boolean).join(', ')}</Text></Box>
          <IconChevronRight size={18} color="#868E96" />
        </Row>
      ))}
      {buildings.length === 0 && <Empty>Ingen bygg</Empty>}
      <EditModal opened={editing} title="Endre kunde" fields={CUSTOMER_FIELDS} initial={c as unknown as Record<string, unknown>} onClose={() => setEditing(false)}
        onSave={(v) => saveCustomer({ ...c, ...v })} />
      <EditModal opened={creating} title="Nytt bygg" fields={BUILDING_FIELDS} initial={{}} onClose={() => setCreating(false)}
        onSave={async (v) => nav(`/m/bygg/${(await saveBuilding({ ...(v as Partial<Building>), customer_id: id })).id}`)} />
    </Screen>
  );
}

export function BuildingPage() {
  const { id = '' } = useParams();
  const nav = useNavigate();
  const b = useRow<Building>('buildings', id);
  const installations = useRows<Installation>('installations', 'building_id', id, (x, y) => x.name.localeCompare(y.name, 'nb')) ?? [];
  const cover = useLiveQuery(async () => {
    const l = (await localDb().t('attachments').where('building_id').equals(id).toArray())
      .filter((a) => a.kind === 'forside' && a.deleted_at == null && a._file !== 'REMOTE_ONLY')
      .sort((x, y) => String(y.created_at ?? '').localeCompare(String(x.created_at ?? '')));
    return l[0]?.id ?? null;
  }, [id]);
  const [editing, setEditing] = useState(false);
  const [creating, setCreating] = useState(false);
  const [camRef] = useState(() => ({ input: null as HTMLInputElement | null }));
  if (!b) return null;
  return (
    <Screen top={<DarkHeader title={b.name} onBack={() => nav(-1)} right={<ActionIcon variant="transparent" c="white" onClick={() => setEditing(true)} aria-label="Endre"><IconPencil /></ActionIcon>} />}>
      <input ref={(el) => { camRef.input = el; }} type="file" accept="image/*" capture="environment" style={{ display: 'none' }}
        onChange={(e) => { const f = e.currentTarget.files?.[0]; e.currentTarget.value = ''; if (f) addPhoto({ table: 'buildings', id }, f, 'forside').catch(notifyError); }} />
      <Group p={12} wrap="nowrap">
        <Thumb attachmentId={cover} size={80} />
        <Box style={{ flex: 1 }}>
          <Text size="sm">{[b.address, [b.postal_code, b.city].filter(Boolean).join(' ')].filter(Boolean).join(', ') || 'Ingen adresse'}</Text>
          <Button mt={6} size="xs" variant="default" leftSection={<IconCamera size={14} />} onClick={() => camRef.input?.click()}>Forsidebilde</Button>
        </Box>
      </Group>
      <BuildingPlansMobile buildingId={id} />
      <GroupHeader title="Anlegg" count={installations.length} collapsed={false} onToggle={() => {}} right={<Button size="compact-xs" variant="subtle" onClick={(e) => { e.stopPropagation(); setCreating(true); }}>Nytt</Button>} />
      {installations.map((i) => (
        <Row key={i.id} onClick={() => nav(`/m/anlegg/${i.id}`)}>
          <Box style={{ flex: 1 }}><Text fw={500}>{i.name}</Text><Text size="xs" c="dimmed">{disciplineLabel(i.discipline)}</Text></Box>
          <IconChevronRight size={18} color="#868E96" />
        </Row>
      ))}
      {installations.length === 0 && <Empty>Ingen anlegg</Empty>}
      <EditModal opened={editing} title="Endre bygg" fields={BUILDING_FIELDS} initial={b as unknown as Record<string, unknown>} onClose={() => setEditing(false)}
        onSave={(v) => saveBuilding({ ...b, ...v })} />
      <EditModal opened={creating} title="Nytt anlegg" fields={INSTALLATION_FIELDS} initial={{ discipline: 'brannalarm' }} onClose={() => setCreating(false)}
        onSave={async (v) => nav(`/m/anlegg/${(await saveInstallation({ ...(v as Partial<Installation>), building_id: id })).id}`)} />
    </Screen>
  );
}

export function InstallationPage() {
  const { id = '' } = useParams();
  const nav = useNavigate();
  const inst = useRow<Installation>('installations', id);
  const inspections = useRows<Inspection>('inspections', 'installation_id', id, (a, b) => String(b.started_at ?? b.created_at ?? '').localeCompare(String(a.started_at ?? a.created_at ?? ''))) ?? [];
  const deviations = (useRows<Deviation>('deviations', 'installation_id', id) ?? []).filter((d) => d.status !== 'lukket');
  const allTemplates = (useTable<ChecklistTemplate>('checklist_templates') ?? []).filter((t) => t.is_active);
  const templates = allTemplates.filter((t) => t.discipline === inst?.discipline);
  const otherTemplates = allTemplates.filter((t) => t.discipline !== inst?.discipline)
    .sort((a, b) => disciplineLabel(a.discipline).localeCompare(disciplineLabel(b.discipline), 'nb') || a.name.localeCompare(b.name, 'nb'));
  const [showOther, setShowOther] = useState(false);
  const [starting, setStarting] = useState(false);
  const [editing, setEditing] = useState(false);
  const history = useInstallationHistory(id);
  if (!inst) return null;
  return (
    <Screen top={<DarkHeader title={inst.name} onBack={() => nav(-1)} right={<ActionIcon variant="transparent" c="white" onClick={() => setEditing(true)} aria-label="Endre"><IconPencil /></ActionIcon>} />}
      bottom={<BottomBar onMenu={() => setStarting(true)} center={<IconPlayerPlay />} />}>
      <Box p={12}>
        <Text size="sm">{disciplineLabel(inst.discipline)}{inst.manufacturer ? ` · ${inst.manufacturer}` : ''}{inst.model ? ` ${inst.model}` : ''}</Text>
        {inst.location && <Text size="xs" c="dimmed">Plassering: {inst.location}</Text>}
        <Group mt="sm">
          <Button color="dark" leftSection={<IconPlayerPlay size={16} />} onClick={() => setStarting(true)}>Start kontroll</Button>
          <Button variant="default" leftSection={<IconAlertCircle size={16} />} onClick={() => createStandaloneDeviation(id, null).then((d) => nav(`/m/avvik/${d}`)).catch(notifyError)}>Nytt avvik</Button>
        </Group>
      </Box>
      <GroupHeader title="Kontroller" count={inspections.length} collapsed={false} onToggle={() => {}} />
      {inspections.map((k) => (
        <Row key={k.id} onClick={() => nav(`/m/kontroll/${k.id}`)}>
          <Box style={{ flex: 1 }}><Text fw={500}>{controlNumber(k)} {k.title}</Text><Text size="xs" c="dimmed">{INSPECTION_STATUS[k.status]?.label}</Text></Box>
          <IconChevronRight size={18} color="#868E96" />
        </Row>
      ))}
      {inspections.length === 0 && <Empty>Ingen kontroller</Empty>}
      <GroupHeader title="Åpne avvik" count={deviations.length} collapsed={false} onToggle={() => {}} />
      {deviations.map((d) => (
        <Row key={d.id} onClick={() => nav(`/m/avvik/${d.id}`)}><Text style={{ flex: 1 }}>{d.number != null ? `#${d.number} ` : ''}{d.title}</Text></Row>
      ))}
      {deviations.length === 0 && <Empty>Ingen åpne avvik</Empty>}
      <GroupHeader title="Måleverdier over tid" count={history?.trends.size ?? 0} collapsed={false} onToggle={() => {}} />
      <Box bg="white" p={12}><TrendList trends={[...(history?.trends.values() ?? [])]} /></Box>
      <GroupHeader title="Historikk" count={history?.events.length ?? 0} collapsed={false} onToggle={() => {}} />
      <Box bg="white" p={12}>
        <HistoryTimeline events={history?.events ?? []} initial={8}
          onOpen={(e) => nav(e.link.kind === 'inspection' ? `/m/kontroll/${e.link.id}` : e.link.kind === 'order' ? `/m/ordre/${e.link.id}` : `/m/avvik/${e.link.id}`)} />
      </Box>
      <Modal opened={starting} onClose={() => setStarting(false)} title="Start kontroll – velg mal" centered>
        <Stack gap={4}>
          {templates.map((t) => (
            <Button key={t.id} variant="subtle" justify="flex-start" onClick={() => { setStarting(false); startInspection(id, t.id).then((k) => nav(`/m/kontroll/${k}`)).catch(notifyError); }}>
              {t.name}
            </Button>
          ))}
          {templates.length === 0 && <Text size="sm">Ingen aktive maler for {disciplineLabel(inst.discipline)}.</Text>}
          {otherTemplates.length > 0 && (showOther ? <>
            <Text size="xs" fw={700} c="dimmed" mt="sm" tt="uppercase">Andre maler</Text>
            {otherTemplates.map((t) => (
              <Button key={t.id} variant="subtle" color="gray" justify="flex-start" onClick={() => { setStarting(false); startInspection(id, t.id).then((k) => nav(`/m/kontroll/${k}`)).catch(notifyError); }}>
                {t.name} ({disciplineLabel(t.discipline)})
              </Button>
            ))}
          </> : <Button variant="default" mt="sm" onClick={() => setShowOther(true)}>Vis alle maler ({otherTemplates.length})</Button>)}
        </Stack>
      </Modal>
      <EditModal opened={editing} title="Endre anlegg" fields={INSTALLATION_FIELDS} initial={inst as unknown as Record<string, unknown>} onClose={() => setEditing(false)}
        onSave={(v) => saveInstallation({ ...inst, ...v })} />
    </Screen>
  );
}

/** Plantegninger på bygget (ta bilde av o-plan eller velg fra galleri). */
function BuildingPlansMobile({ buildingId }: { buildingId: string }) {
  const plans = usePlans(buildingId);
  const [add, addNode] = useAddPlan(buildingId);
  return (
    <>
      {addNode}
      <GroupHeader title="Plantegninger" count={plans.length} collapsed={false} onToggle={() => {}}
        right={<Button size="compact-xs" variant="subtle" onClick={(e) => { e.stopPropagation(); add(); }}>Ny</Button>} />
      {plans.length === 0 && <Box px={16} pb={8}><Text size="sm" c="dimmed">Ingen tegninger. Ta bilde av orienteringsplanen, eller velg fra galleriet.</Text></Box>}
      {plans.length > 0 && (
        <Group gap={8} px={12} pb={8} wrap="nowrap" style={{ overflowX: 'auto' }}>
          {plans.map((p) => (
            <Box key={p.id} w={96}>
              <Thumb attachmentId={p._file === 'REMOTE_ONLY' ? null : p.id} size={96} />
              <Text size="xs" truncate mt={2}>{String(p.caption ?? '') || 'Plantegning'}</Text>
            </Box>
          ))}
        </Group>
      )}
    </>
  );
}
