import { Alert, Button, Checkbox, Group, Modal, Select, Stack, Text } from '@mantine/core';
import { DateInput } from '@mantine/dates';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import dayjs from 'dayjs';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMe } from '../lib/auth';
import { blanksToNull, insertRow } from '../lib/db';
import { disciplineLabel, fmtDate } from '../lib/labels';
import { accessChange, sameBuilding } from '../lib/moveCustomer';
import { profileName, q, useCustomers, useProfiles } from '../lib/queries';
import { supabase } from '../lib/supabase';
import type { Building, Customer, Inspection, Installation, UserAccess } from '../lib/types';
import { customerFields } from '../pages/Customers';
import { FormModal } from './FormModal';
import { notifyError, notifyOk } from './Ui';

const NEW = 'ny';
const combo = { withinPortal: true, zIndex: 500 };

async function rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw new Error(error.code === 'PGRST202' ? 'Databasen mangler migrasjon 56. Kjør den i Supabase først.' : error.message);
  return data as T;
}

/** Velg kunde, eller opprett en ny. */
function CustomerSelect({ value, onChange, exclude }: { value: string | null; onChange: (id: string) => void; exclude?: string }) {
  const { orgId } = useMe();
  const qc = useQueryClient();
  const customers = useCustomers();
  const [creating, setCreating] = useState(false);
  return (
    <>
      <Select label="Ny kunde" placeholder="Velg kunde" searchable allowDeselect={false} value={value} comboboxProps={combo} nothingFoundMessage="Ingen treff" limit={100}
        data={[{ value: NEW, label: '+ Ny kunde' }, ...(customers.data ?? []).filter((c) => c.id !== exclude).map((c) => ({ value: c.id, label: c.name }))]}
        onChange={(v) => { if (v === NEW) setCreating(true); else if (v) onChange(v); }} />
      <FormModal opened={creating} onClose={() => setCreating(false)} title="Ny kunde" fields={customerFields} initial={Object.fromEntries(customerFields.map((f) => [f.key, null]))}
        onSubmit={async (v) => { const c = await insertRow<Customer>('customers', orgId, blanksToNull(v)); await qc.invalidateQueries({ queryKey: ['customers'] }); onChange(c.id); }} />
    </>
  );
}

/** «Flytt til annen kunde» på bygget: ny forvalter eller eier overtar bygget med alt som hører til. */
export function MoveBuildingDialog({ b, onClose }: { b: Building & { customers?: Customer | null }; onClose: () => void }) {
  const qc = useQueryClient();
  const profiles = useProfiles();
  const customers = useCustomers();
  const access = useQuery({ queryKey: ['user_access'], queryFn: () => q<UserAccess[]>(supabase.from('user_access').select('*')) });
  const [customerId, setCustomerId] = useState<string | null>(null);
  const [from, setFrom] = useState<Date | null>(dayjs().startOf('day').toDate());
  const contact = [b.contact_name, b.contact_phone, b.contact_email].filter(Boolean).join(' · ');
  const mail = [b.report_email, b.report_cc].filter(Boolean).join(', ');
  // Kontakt og e-post hører som regel til den gamle kunden
  const [keep, setKeep] = useState({ contact: false, mail: false, manager: true, project: true });
  const [busy, setBusy] = useState(false);
  const newName = customers.data?.find((c) => c.id === customerId)?.name;
  const change = customerId && access.data && profiles.data ? accessChange(b, customerId, access.data, profiles.data) : null;
  const row = (key: keyof typeof keep, label: string, value: string) => value && (
    <Checkbox key={key} checked={keep[key]} onChange={(e) => { const on = e.currentTarget.checked; setKeep((k) => ({ ...k, [key]: on })); }} label={label} description={value} />
  );
  const rows = [row('contact', 'Kontaktperson på bygget', contact), row('mail', 'E-post for rapporter', mail),
    row('manager', 'Kundeansvarlig hos oss', b.account_manager_id ? profileName(profiles.data, b.account_manager_id) : ''), row('project', 'Prosjektnummer', b.project_number?.trim() ?? '')].filter(Boolean);

  async function move() {
    setBusy(true);
    try {
      await rpc('ik_move_building', { p_building: b.id, p_customer: customerId, p_from: dayjs(from).format('YYYY-MM-DD'),
        p_keep_contact: keep.contact, p_keep_report_mail: keep.mail, p_keep_manager: keep.manager, p_keep_project: keep.project });
      await qc.invalidateQueries();
      notifyOk(`Bygget er flyttet til ${newName ?? 'ny kunde'}`);
      onClose();
    } catch (e) { notifyError(e); } finally { setBusy(false); }
  }
  return (
    <Modal opened onClose={busy ? () => undefined : onClose} title="Flytt til annen kunde" size="lg">
      <Stack gap="md">
        <Text size="sm" c="dimmed">{b.name} · i dag hos {b.customers?.name ?? 'ukjent kunde'}</Text>
        <CustomerSelect value={customerId} onChange={setCustomerId} exclude={b.customer_id} />
        <DateInput label="Gjelder fra" valueFormat="DD.MM.YYYY" value={from} onChange={setFrom} maxDate={new Date()} popoverProps={{ withinPortal: true, zIndex: 500 }}
          description="Rapporter fra kontroller fullført før datoen beholder den gamle kunden." />
        {rows.length > 0 && <Stack gap="xs"><Text size="sm" fw={600}>Behold på bygget</Text>{rows}</Stack>}
        <Alert color="blue" p="sm"><Stack gap={4}>
          <Text size="sm">Anlegg, kontroller, avvik, leietakere, ordrer, tegninger og dokumenter på bygget blir med. Dokumenter som gjelder alle byggene til kunden, blir igjen.</Text>
          {change && change.loses.length > 0 && <Text size="sm">Mister tilgang til bygget: {change.loses.join(', ')}</Text>}
          {change && <Text size="sm">{change.gains.length ? `Får tilgang, også til gamle kontroller og avvik: ${change.gains.join(', ')}` : 'Ingen forvalter får tilgang automatisk. Gi tilgang under Brukere om de skal logge inn.'}</Text>}
        </Stack></Alert>
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose} disabled={busy}>Avbryt</Button>
          <Button loading={busy} disabled={!customerId || !from} onClick={() => void move()}>Flytt bygget</Button>
        </Group>
      </Stack>
    </Modal>
  );
}

/** «Flytt kontrollen»: én kontroll til en annen kunde, et annet bygg eller et annet anlegg i samme fag. */
export function MoveInspectionDialog({ k, installation, onClose }: { k: Inspection; installation: Installation & { buildings: { id: string; customer_id: string } | null }; onClose: () => void }) {
  const qc = useQueryClient();
  const nav = useNavigate();
  const [customerId, setCustomerId] = useState<string | null>(null);
  const [bygg, setBygg] = useState<string | null>(null);
  const [anlegg, setAnlegg] = useState<string | null>(null);
  const [withNext, setWithNext] = useState(true);
  const [busy, setBusy] = useState(false);
  const oldCustomer = installation.buildings?.customer_id;
  const own = useQuery({ queryKey: ['building', installation.building_id, 'flytt'], queryFn: () => q<Building>(supabase.from('buildings').select('*').eq('id', installation.building_id).single()) });
  const buildings = useQuery({
    queryKey: ['buildings', customerId, 'flytt'], enabled: !!customerId,
    queryFn: () => q<Building[]>(supabase.from('buildings').select('*').eq('customer_id', customerId!).is('deleted_at', null).order('name')),
  });
  const next = useQuery({
    queryKey: ['inspections', 'neste', k.id],
    queryFn: async () => (await q<Inspection[]>(supabase.from('inspections').select('*').eq('previous_inspection_id', k.id).eq('status', 'planlagt').is('deleted_at', null)))
      .find((x) => x.previous_inspection_id === k.id && x.status === 'planlagt') ?? null,
  });
  const list = (buildings.data ?? []).filter((x) => x.customer_id === customerId);
  const canCopy = !!customerId && customerId !== oldCustomer;
  // Forvalg: samme bygg hos den nye kunden, ellers en kopi
  const guess = !buildings.data || !own.data || !customerId ? null : canCopy ? sameBuilding(own.data, list)?.id ?? NEW : null;
  const buildingId = bygg ?? guess;
  const insts = useQuery({
    queryKey: ['installations', 'building', buildingId, 'flytt'], enabled: !!buildingId && buildingId !== NEW,
    queryFn: () => q<Installation[]>(supabase.from('installations').select('*').eq('building_id', buildingId!).is('deleted_at', null).order('name')),
  });
  const same = (insts.data ?? []).filter((i) => i.building_id === buildingId && i.discipline === installation.discipline && i.id !== installation.id);
  const instId = buildingId === NEW ? NEW : anlegg ?? (insts.data ? same[0]?.id ?? NEW : null);

  async function move() {
    setBusy(true);
    try {
      await rpc('ik_move_inspection', {
        p_inspection: k.id, p_installation: instId === NEW ? null : instId, p_building: buildingId === NEW ? null : buildingId, p_customer: customerId, p_with_next: withNext });
      await qc.invalidateQueries();
      notifyOk('Kontrollen er flyttet');
      onClose();
      nav(`/kontroller/${k.id}`, { replace: true });
    } catch (e) { notifyError(e); } finally { setBusy(false); }
  }
  return (
    <Modal opened onClose={busy ? () => undefined : onClose} title="Flytt kontrollen" size="lg">
      <Stack gap="md">
        <Text size="sm" c="dimmed">{k.title ?? 'Kontroll'} · {disciplineLabel(installation.discipline)} · {own.data?.name}</Text>
        <CustomerSelect value={customerId} onChange={(v) => { setCustomerId(v); setBygg(null); setAnlegg(null); }} />
        {customerId && (
          <Select label="Bygg" placeholder={buildings.data ? 'Velg bygg' : 'Henter …'} searchable allowDeselect={false} value={buildingId} comboboxProps={combo} nothingFoundMessage="Ingen treff"
            data={[...(canCopy ? [{ value: NEW, label: `+ Nytt bygg: ${own.data?.name ?? ''} (kopi)` }] : []), ...list.map((x) => ({ value: x.id, label: [x.name, x.address].filter(Boolean).join(' · ') }))]}
            description={buildingId === NEW ? 'Navn, adresse og forsidebilde kopieres til den nye kunden. Det gamle bygget blir stående.' : undefined}
            onChange={(v) => { setBygg(v); setAnlegg(null); }} />
        )}
        {buildingId && buildingId !== NEW && (
          <Select label="Anlegg" allowDeselect={false} value={instId} placeholder="Henter …" comboboxProps={combo}
            data={[...same.map((i) => ({ value: i.id, label: i.name })), { value: NEW, label: `+ Nytt anlegg: ${installation.name} (kopi)` }]} onChange={setAnlegg} />
        )}
        {next.data && (
          <Checkbox checked={withNext} onChange={(e) => setWithNext(e.currentTarget.checked)} label="Ta med neste planlagte kontroll"
            description={next.data.planned_date ? fmtDate(next.data.planned_date) : [next.data.planned_month && String(next.data.planned_month).padStart(2, '0'), next.data.planned_year].filter(Boolean).join('.')} />
        )}
        <Alert color="blue" p="sm"><Stack gap={4}>
          <Text size="sm">Svar, målinger, vedlegg, bilder og avvik fra kontrollen blir med. Andre kontroller på anlegget blir igjen.</Text>
          {canCopy && <Text size="sm">Rapporten får den nye kunden neste gang den lastes ned. Den nye kunden får se kontrollen, og den gamle mister den.</Text>}
        </Stack></Alert>
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose} disabled={busy}>Avbryt</Button>
          <Button loading={busy} disabled={!customerId || !buildingId || !instId} onClick={() => void move()}>Flytt kontrollen</Button>
        </Group>
      </Stack>
    </Modal>
  );
}
