import {
  Avatar, Button, Group, Kbd, Menu, Modal, SegmentedControl, Select, Stack, Text, TextInput, UnstyledButton,
} from '@mantine/core';
import { Spotlight, spotlight, type SpotlightActionGroupData } from '@mantine/spotlight';
import {
  IconAlertTriangle, IconBuilding, IconBuildingFactory2, IconClipboardCheck, IconLogout, IconPlus, IconSearch, IconUser,
} from '@tabler/icons-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth, useMe } from '../lib/auth';
import { insertRow } from '../lib/db';
import { CATEGORIES, categoryPatch, controlNumber, devNumber, disciplineLabel, type CategoryValue } from '../lib/labels';
import { placeLabel, q, useCustomers, useInstallationsWithPlace } from '../lib/queries';
import { useScope } from '../lib/scope';
import { supabase } from '../lib/supabase';
import { useUi } from '../lib/theme';
import type { Building, Deviation } from '../lib/types';
import { useDeviations } from '../pages/Deviations';
import { PlanInspectionModal, useInspections } from '../pages/Inspections';
import { notifyError } from './Ui';

/** Hurtigsøk (Ctrl+K): kunder, bygg, anlegg, avvik og kontroller. */
export function QuickSearch() {
  const nav = useNavigate();
  const customers = useCustomers();
  const buildings = useQuery({ queryKey: ['buildings', 'all'], queryFn: () => q<Building[]>(supabase.from('buildings').select('*').is('deleted_at', null).order('name')) });
  const installations = useInstallationsWithPlace();
  const deviations = useDeviations();
  const inspections = useInspections();

  const actions: SpotlightActionGroupData[] = useMemo(() => [
    { group: 'Kunder', actions: (customers.data ?? []).map((c) => ({ id: `c-${c.id}`, label: c.name, description: [c.org_no, c.contact_name].filter(Boolean).join(' · '), onClick: () => nav(`/kunder/${c.id}`), leftSection: <IconBuildingFactory2 size={18} /> })) },
    { group: 'Bygg', actions: (buildings.data ?? []).map((b) => ({ id: `b-${b.id}`, label: b.name, description: [b.address, b.city].filter(Boolean).join(', '), onClick: () => nav(`/bygg/${b.id}`), leftSection: <IconBuilding size={18} /> })) },
    { group: 'Anlegg', actions: (installations.data ?? []).map((i) => ({ id: `i-${i.id}`, label: i.name, description: `${disciplineLabel(i.discipline)} · ${placeLabel(i)}`, onClick: () => nav(`/anlegg/${i.id}`), leftSection: <IconBuilding size={18} /> })) },
    { group: 'Avvik', actions: (deviations.data ?? []).map((d) => ({ id: `d-${d.id}`, label: `${devNumber(d)} ${d.title}`, description: placeLabel(d.installations), onClick: () => nav(`/avvik/${d.id}`), leftSection: <IconAlertTriangle size={18} /> })) },
    { group: 'Kontroller', actions: (inspections.data ?? []).map((k) => ({ id: `k-${k.id}`, label: `${controlNumber(k)} ${k.title ?? 'Kontroll'}`, description: `Id ${k.number ?? 'ny'} · ${placeLabel(k.installations)}`, onClick: () => nav(`/kontroller/${k.id}`), leftSection: <IconClipboardCheck size={18} /> })) },
  ], [customers.data, buildings.data, installations.data, deviations.data, inspections.data, nav]);

  return (
    <Spotlight actions={actions} limit={30} shortcut={['mod + K', '/']} highlightQuery scrollable maxHeight={480}
      nothingFound="Ingen treff" searchProps={{ leftSection: <IconSearch size={18} />, placeholder: 'Søk etter kunde, bygg, anlegg, avvik eller kontroll …' }} />
  );
}

export function SearchButton({ dark }: { dark: boolean }) {
  return (
    <UnstyledButton onClick={() => spotlight.open()} px="sm" py={6} visibleFrom="sm"
      style={{ borderRadius: 8, border: `1px solid ${dark ? 'rgba(255,255,255,.2)' : 'var(--mantine-color-default-border)'}`, color: dark ? 'rgba(255,255,255,.85)' : 'var(--mantine-color-dimmed)', minWidth: 170 }}>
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
  return (
    <>
      <Menu position="bottom-end" withinPortal>
        <Menu.Target><Button leftSection={<IconPlus size={16} />}>Ny</Button></Menu.Target>
        <Menu.Dropdown>
          <Menu.Item leftSection={<IconClipboardCheck size={16} />} onClick={() => setPlan(true)}>Ny kontroll</Menu.Item>
          <Menu.Item leftSection={<IconAlertTriangle size={16} />} onClick={() => setDev(true)}>Nytt avvik</Menu.Item>
          <Menu.Item leftSection={<IconBuildingFactory2 size={16} />} onClick={() => nav('/kunder?ny=1')}>Ny kunde</Menu.Item>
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
  const [cat, setCat] = useState<CategoryValue>('annet');
  const [busy, setBusy] = useState(false);
  const options = (installations.data ?? []).map((i) => ({ value: i.id, label: `${placeLabel(i)} (${disciplineLabel(i.discipline)})` }))
    .sort((a, b) => a.label.localeCompare(b.label, 'nb'));
  return (
    <Modal opened={opened} onClose={onClose} title="Nytt avvik">
      <Stack>
        <Select label="Anlegg" required searchable data={options} value={inst} onChange={setInst} nothingFoundMessage="Ingen anlegg" />
        <TextInput label="Tittel" required value={title} onChange={(e) => setTitle(e.currentTarget.value)} />
        <Select label="Kategori" data={CATEGORIES.map((c) => ({ value: c.value, label: c.label }))} value={cat} allowDeselect={false}
          onChange={(v) => setCat((v ?? 'annet') as CategoryValue)} />
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>Avbryt</Button>
          <Button loading={busy} disabled={!inst || !title.trim()} onClick={async () => {
            setBusy(true);
            try {
              const d = await insertRow<Deviation>('deviations', orgId, { installation_id: inst, title: title.trim(), status: 'apen', ...categoryPatch(cat) });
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
export function UserMenu({ dark }: { dark: boolean }) {
  const { profile } = useAuth();
  const { style, setStyle } = useUi();
  const name = profile?.full_name || profile?.email || '';
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((x) => x[0]?.toUpperCase()).join('');
  return (
    <Menu position="bottom-end" width={260} withinPortal closeOnItemClick={false}>
      <Menu.Target>
        <UnstyledButton aria-label="Brukermeny">
          <Group gap={8} wrap="nowrap">
            <Avatar radius="xl" size={30} color={dark ? 'gray' : 'brand'} variant={dark ? 'white' : 'light'}>{initials || <IconUser size={16} />}</Avatar>
            <Text size="sm" c={dark ? 'white' : undefined} visibleFrom="md" fw={500}>{name.split(' ')[0]}</Text>
          </Group>
        </UnstyledButton>
      </Menu.Target>
      <Menu.Dropdown>
        <Menu.Label>{name} · {profile?.role}</Menu.Label>
        <Menu.Divider />
        <Menu.Label>Utseende</Menu.Label>
        <div style={{ padding: '0 8px 8px' }}>
          <SegmentedControl fullWidth size="xs" value={style} onChange={(v) => setStyle(v as 'luftig' | 'kompakt')}
            data={[{ value: 'kompakt', label: 'Kompakt' }, { value: 'luftig', label: 'Luftig' }]} />
        </div>
        <Menu.Divider />
        <Menu.Item leftSection={<IconLogout size={16} />} onClick={() => supabase.auth.signOut()} closeMenuOnClick>Logg ut</Menu.Item>
      </Menu.Dropdown>
    </Menu>
  );
}
