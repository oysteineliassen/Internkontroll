import {
  ActionIcon, Avatar, Box, Button, Group, Kbd, Menu, Modal, Select, Stack, Text, TextInput, UnstyledButton,
} from '@mantine/core';
import { Spotlight, spotlight, type SpotlightActionGroupData } from '@mantine/spotlight';
import {
  IconAlertTriangle, IconBuilding, IconBuildingFactory2, IconClipboardCheck, IconDatabase, IconTool, IconLogout, IconPlus, IconSearch, IconUser, IconDeviceMobile, IconReportAnalytics, IconCertificate } from '@tabler/icons-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth, useMe } from '../lib/auth';
import { insertRow } from '../lib/db';
import { bankFagLabel, choiceGroups, choicePatch, controlNumber, devNumber, disciplineLabel, orderNumber, type GradeChoice } from '../lib/labels';
import { placeLabel, profileName, q, useCustomers, useInstallationsWithPlace, useProfiles } from '../lib/queries';
import { useScope } from '../lib/scope';
import { supabase } from '../lib/supabase';
import type { Building, Deviation } from '../lib/types';
import { useDeviations } from '../pages/Deviations';
import { PlanInspectionModal, useInspections } from '../pages/Inspections';
import { useOrders } from '../pages/Orders';
import { useBankItems } from '../pages/Bank';
import { notifyError } from './Ui';

/** Hurtigsøk (Ctrl+K): kunder, bygg, anlegg, avvik og kontroller. */
export function QuickSearch() {
  const nav = useNavigate();
  const customers = useCustomers();
  const buildings = useQuery({ queryKey: ['buildings', 'all'], queryFn: () => q<Building[]>(supabase.from('buildings').select('*').is('deleted_at', null).order('name')) });
  const installations = useInstallationsWithPlace();
  const deviations = useDeviations();
  const inspections = useInspections();
  const orders = useOrders();
  const bank = useBankItems();
  const profiles = useProfiles();

  const actions: SpotlightActionGroupData[] = useMemo(() => {
    // Prosjektnummer (eldre: saksnr.) → kontrollene med nummeret og avvikene fra dem
    const pnr = (k: { project_number?: string | null; case_number?: string | null }) => (k.project_number ?? k.case_number ?? '').trim();
    const caseOf = new Map((inspections.data ?? []).filter((k) => pnr(k)).map((k) => [k.id, pnr(k)]));
    const cases = new Map<string, { k: number; d: number }>();
    for (const c of caseOf.values()) cases.set(c, { k: (cases.get(c)?.k ?? 0) + 1, d: 0 });
    for (const d of deviations.data ?? []) { const c = d.inspection_id && caseOf.get(d.inspection_id); if (c) cases.get(c)!.d++; }
    const caseTxt = (id: string | null | undefined) => (id && caseOf.get(id) ? `Prosjektnr. ${caseOf.get(id)}` : '');
    return [
    { group: 'Prosjektnummer', actions: [...cases.entries()].map(([c, n]) => ({ id: `sak-${c}`, label: `Prosjektnr. ${c}`, description: `${n.k} ${n.k === 1 ? 'kontroll' : 'kontroller'} · ${n.d} avvik – vis avvikene`, onClick: () => nav(`/avvik?saksnr=${encodeURIComponent(c)}`), leftSection: <IconClipboardCheck size={18} /> })) },
    { group: 'Kunder', actions: (customers.data ?? []).map((c) => ({ id: `c-${c.id}`, label: c.name, description: [c.org_no, c.contact_name].filter(Boolean).join(' · '), onClick: () => nav(`/kunder/${c.id}`), leftSection: <IconBuildingFactory2 size={18} /> })) },
    { group: 'Bygg', actions: (buildings.data ?? []).map((b) => ({ id: `b-${b.id}`, label: b.name, description: [[b.address, b.city].filter(Boolean).join(', '), b.project_number && `Prosjektnr. ${b.project_number}`].filter(Boolean).join(' · '), onClick: () => nav(`/bygg/${b.id}`), leftSection: <IconBuilding size={18} /> })) },
    { group: 'Anlegg', actions: (installations.data ?? []).map((i) => ({ id: `i-${i.id}`, label: i.name, description: [disciplineLabel(i.discipline), placeLabel(i), i.serial_no && `Serienr. ${i.serial_no}`, [i.manufacturer, i.model].filter(Boolean).join(' ')].filter(Boolean).join(' · '), onClick: () => nav(`/anlegg/${i.id}`), leftSection: <IconBuilding size={18} /> })) },
    { group: 'Avvik', actions: (deviations.data ?? []).map((d) => ({ id: `d-${d.id}`, label: `${devNumber(d)} ${d.title}`, description: [placeLabel(d.installations), caseTxt(d.inspection_id)].filter(Boolean).join(' · '), onClick: () => nav(`/avvik/${d.id}`), leftSection: <IconAlertTriangle size={18} /> })) },
    { group: 'Kontroller', actions: (inspections.data ?? []).map((k) => ({ id: `k-${k.id}`, label: `${controlNumber(k)} ${k.title ?? 'Kontroll'}`, description: [`Id ${k.number ?? 'ny'}`, placeLabel(k.installations), caseTxt(k.id)].filter(Boolean).join(' · '), onClick: () => nav(`/kontroller/${k.id}`), leftSection: <IconClipboardCheck size={18} /> })) },
    { group: 'Ordre', actions: (orders.data ?? []).map((o) => ({ id: `o-${o.id}`, label: `${orderNumber(o)} ${o.title}`, description: [o.status !== 'apen' ? 'Lukket' : 'Åpen', profileName(profiles.data, o.assignee_id)].filter(Boolean).join(' · '), onClick: () => nav(`/ordre/${o.id}`), leftSection: <IconTool size={18} /> })) },
    { group: 'Sjekkpunktbank', actions: (bank.data ?? []).filter((b) => b.status !== 'utgatt').map((b) => ({ id: `s-${b.id}`, label: `${b.code ?? 'Forslag'} ${b.text}`, description: [bankFagLabel(b.fag), b.area, b.keywords].filter(Boolean).join(' · '), onClick: () => nav(`/bank?q=${encodeURIComponent(b.code ?? b.text)}`), leftSection: <IconDatabase size={18} /> })) },
  ];
  }, [customers.data, buildings.data, installations.data, deviations.data, inspections.data, orders.data, bank.data, profiles.data, nav]);

  return (
    <Spotlight actions={actions} limit={30} shortcut={['mod + K', '/']} highlightQuery scrollable maxHeight={480}
      nothingFound="Ingen treff" searchProps={{ leftSection: <IconSearch size={18} />, placeholder: 'Søk: kunde, adresse, anlegg, serienr., avvik, kontroll, saksnr., ordre, sjekkpunkt …' }} />
  );
}

export function SearchButton() {
  return (
    <UnstyledButton onClick={() => spotlight.open()} px="sm" py={6} visibleFrom="sm"
      style={{ borderRadius: 8, border: '1px solid rgba(255,255,255,.2)', color: 'rgba(255,255,255,.85)', minWidth: 170 }}>
      <Group gap={8} wrap="nowrap" justify="space-between">
        <Group gap={6} wrap="nowrap"><IconSearch size={16} /><Text size="sm" c="inherit">Søk …</Text></Group>
        <Kbd size="xs">Ctrl K</Kbd>
      </Group>
    </UnstyledButton>
  );
}

/** «+ Ny»: kontroll, avvik eller kunde. */
export function NewMenu() {
  const nav = useNavigate();
  const [plan, setPlan] = useState(false);
  const [dev, setDev] = useState(false);
  const { profile } = useAuth();
  const forvalter = profile?.role === 'forvalter';
  return (
    <>
      <Menu position="bottom-end" withinPortal>
        <Menu.Target>
          <Box>
            <Button color="white" c="#2B2D42" leftSection={<IconPlus size={16} />} visibleFrom="sm">Ny</Button>
            <ActionIcon color="white" c="#2B2D42" variant="filled" size="lg" hiddenFrom="sm" aria-label="Ny"><IconPlus size={18} /></ActionIcon>
          </Box>
        </Menu.Target>
        <Menu.Dropdown>
          {!forvalter && <Menu.Item leftSection={<IconClipboardCheck size={16} />} onClick={() => setPlan(true)}>Ny kontroll</Menu.Item>}
          {!forvalter && <Menu.Item leftSection={<IconAlertTriangle size={16} />} onClick={() => setDev(true)}>Nytt avvik</Menu.Item>}
          {!forvalter && <Menu.Item leftSection={<IconBuildingFactory2 size={16} />} onClick={() => nav('/kunder?ny=1')}>Ny kunde</Menu.Item>}
          {forvalter && <Menu.Item disabled>Forvalter kan lage ordre fra Avvik-fanen</Menu.Item>}
        </Menu.Dropdown>
      </Menu>
      <PlanInspectionModal opened={plan} onClose={() => setPlan(false)} />
      <NewDeviationModal opened={dev} onClose={() => setDev(false)} />
    </>
  );
}

/** Frittstående avvik på et anlegg (uten kontroll). */
function NewDeviationModal({ opened, onClose }: { opened: boolean; onClose: () => void }) {
  const { orgId } = useMe();
  const { scope } = useScope();
  const nav = useNavigate();
  const qc = useQueryClient();
  const installations = useInstallationsWithPlace();
  const [inst, setInst] = useState<string | null>(scope.kind === 'installation' ? scope.id : null);
  const [title, setTitle] = useState('');
  const [cat, setCat] = useState<GradeChoice>('annet');
  const [busy, setBusy] = useState(false);
  const options = (installations.data ?? []).map((i) => ({ value: i.id, label: `${placeLabel(i)} (${disciplineLabel(i.discipline)})` }))
    .sort((a, b) => a.label.localeCompare(b.label, 'nb'));
  return (
    <Modal opened={opened} onClose={onClose} title="Nytt avvik">
      <Stack>
        <Select label="Anlegg" required searchable data={options} value={inst} onChange={setInst} nothingFoundMessage="Ingen anlegg" />
        <TextInput label="Tittel" required value={title} onChange={(e) => setTitle(e.currentTarget.value)} />
        <Select label="Kategori" data={choiceGroups(installations.data?.find((i) => i.id === inst)?.discipline)} value={cat} allowDeselect={false} searchable
          onChange={(v) => setCat((v ?? 'annet') as GradeChoice)} />
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>Avbryt</Button>
          <Button loading={busy} disabled={!inst || !title.trim()} onClick={async () => {
            setBusy(true);
            try {
              const d = await insertRow<Deviation>('deviations', orgId, { installation_id: inst, title: title.trim(), status: 'apen', ...choicePatch(cat) });
              qc.invalidateQueries({ queryKey: ['deviations'] });
              onClose();
              setTitle('');
              nav(`/avvik/${d.id}`);
            } catch (e) { notifyError(e); } finally { setBusy(false); }
          }}>Opprett</Button>
        </Group>
      </Stack>
    </Modal>
  );
}

/** Brukermeny: navn, rolle, utseende og logg ut. */
export function UserMenu() {
  const nav = useNavigate();
  const { profile } = useAuth();
  const name = profile?.full_name || profile?.email || '';
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((x) => x[0]?.toUpperCase()).join('');
  return (
    <Menu position="bottom-end" width={260} withinPortal closeOnItemClick={false}>
      <Menu.Target>
        <UnstyledButton aria-label="Brukermeny">
          <Group gap={8} wrap="nowrap">
            <Avatar radius="xl" size={30} color="gray" variant="white">{initials || <IconUser size={16} />}</Avatar>
            <Text size="sm" c="white" visibleFrom="md" fw={500}>{name.split(' ')[0]}</Text>
          </Group>
        </UnstyledButton>
      </Menu.Target>
      <Menu.Dropdown>
        <Menu.Label>{name} · {profile?.role}</Menu.Label>
        <Menu.Divider />
        {profile?.role !== 'forvalter' && <Menu.Item leftSection={<IconCertificate size={16} />} closeMenuOnClick onClick={() => nav('/sertifikater')}>{profile?.role === 'admin' ? 'Sertifikater' : 'Mine sertifikater'}</Menu.Item>}
        {profile?.role !== 'forvalter' && <Menu.Item leftSection={<IconReportAnalytics size={16} />} closeMenuOnClick onClick={() => nav('/arsrapport')}>{profile?.role === 'admin' ? 'Årsrapport' : 'Min årsrapport'}</Menu.Item>}
        <Menu.Item leftSection={<IconDeviceMobile size={16} />} onClick={() => { window.location.hash = '#/m'; }}>Mobilappen (virker uten nett)</Menu.Item>
        <Menu.Item leftSection={<IconLogout size={16} />} onClick={() => supabase.auth.signOut({ scope: 'local' })} closeMenuOnClick>Logg ut</Menu.Item>
      </Menu.Dropdown>
    </Menu>
  );
}
