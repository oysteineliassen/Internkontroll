import { Button, Card, Group, SegmentedControl, Select, Stack, Text, TextInput } from '@mantine/core';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useMe } from '../lib/auth';
import { insertRow } from '../lib/db';
import { DISCIPLINES } from '../lib/labels';
import { addressPatch, companyPatch } from '../lib/lookup';
import { q, useCustomers } from '../lib/queries';
import type { Scope } from '../lib/scope';
import { supabase } from '../lib/supabase';
import type { Building, Customer, Installation } from '../lib/types';
import { LookupInput } from './LookupInput';
import { notifyError, notifyOk } from './Ui';

/**
 * Opprett anlegg der man står («Ny kontroll»): kunde → bygg → anlegg i ett skjema.
 * Bygg valgt: bare anlegget. Kunde valgt: velg/opprett bygg. Alle kunder: velg/opprett kunde (Brønnøysund) og bygg (Kartverket).
 */
export function NewInstallationCard({ scope, intro, onCreated }: {
  scope: Scope; intro?: string; onCreated: (installationId: string, buildingId: string) => void;
}) {
  const { orgId } = useMe();
  const qc = useQueryClient();
  const customers = useCustomers();
  const fixedBuilding = scope.kind === 'building' ? scope.id : null;
  const fixedCustomer = scope.kind === 'customer' ? scope.id : null;
  const [custMode, setCustMode] = useState<'velg' | 'ny'>('velg');
  const [customerId, setCustomerId] = useState<string | null>(fixedCustomer);
  const [newCust, setNewCust] = useState<Record<string, unknown>>({ name: '' });
  const [bldMode, setBldMode] = useState<'velg' | 'ny'>('velg');
  const [buildingId, setBuildingId] = useState<string | null>(fixedBuilding);
  const [newBld, setNewBld] = useState<Record<string, unknown>>({ name: '', address: '' });
  const [inst, setInst] = useState({ discipline: 'brannalarm', name: '' });
  const [busy, setBusy] = useState(false);

  const custForBuildings = fixedCustomer ?? (custMode === 'velg' ? customerId : null);
  const buildings = useQuery({
    queryKey: ['buildings', 'customer', custForBuildings],
    enabled: !fixedBuilding && !!custForBuildings,
    queryFn: () => q<Building[]>(supabase.from('buildings').select('*').eq('customer_id', custForBuildings!).is('deleted_at', null).order('name')),
  });
  // Kunde uten bygg: gå rett til «nytt bygg»
  useEffect(() => { if (buildings.data && buildings.data.length === 0) setBldMode('ny'); }, [buildings.data]);
  useEffect(() => { if (custMode === 'ny') setBldMode('ny'); }, [custMode]);
  // Anleggets navn foreslås fra faget
  const label = DISCIPLINES.find((d) => d.value === inst.discipline)?.label ?? '';

  const needCustomer = !fixedBuilding && !fixedCustomer;
  const needBuilding = !fixedBuilding;
  const ready = (!needCustomer || (custMode === 'velg' ? !!customerId : String(newCust.name ?? '').trim() !== ''))
    && (!needBuilding || (bldMode === 'velg' ? !!buildingId : String(newBld.name ?? '').trim() !== '' || String(newBld.address ?? '').trim() !== ''));

  async function create() {
    setBusy(true);
    try {
      let cId = fixedCustomer ?? customerId;
      if (needCustomer && custMode === 'ny') {
        const c = await insertRow<Customer>('customers', orgId, { ...clean(newCust), name: String(newCust.name).trim() });
        cId = c.id;
      }
      let bId = fixedBuilding ?? buildingId;
      if (needBuilding && (bldMode === 'ny' || custMode === 'ny')) {
        const name = String(newBld.name ?? '').trim() || String(newBld.address ?? '').trim();
        const b = await insertRow<Building>('buildings', orgId, { ...clean(newBld), name, customer_id: cId });
        bId = b.id;
      }
      const created = await insertRow<Installation>('installations', orgId, {
        building_id: bId, discipline: inst.discipline, name: inst.name.trim() || label,
      });
      await Promise.all(['installations', 'buildings', 'customers'].map((k) => qc.invalidateQueries({ queryKey: [k] })));
      notifyOk('Anlegget er opprettet');
      onCreated(created.id, bId!);
    } catch (e) { notifyError(e); } finally { setBusy(false); }
  }

  return (
    <Card withBorder bg="var(--mantine-color-default-hover)">
      <Stack gap="sm">
        <Text size="sm">{intro ?? 'En kontroll gjelder et anlegg (f.eks. «Brannalarm, AutroSafe»). Opprett det her:'}</Text>
        {needCustomer && <>
          <Group gap="xs" justify="space-between">
            <Text size="sm" fw={600}>Kunde</Text>
            <SegmentedControl size="xs" value={custMode} onChange={(x) => setCustMode(x as 'velg' | 'ny')} data={[{ value: 'velg', label: 'Eksisterende' }, { value: 'ny', label: 'Ny kunde' }]} />
          </Group>
          {custMode === 'velg'
            ? <Select searchable placeholder="Velg kunde" data={(customers.data ?? []).map((c) => ({ value: c.id, label: c.name }))} value={customerId}
                onChange={(x) => { setCustomerId(x); setBuildingId(null); setBldMode('velg'); }} comboboxProps={{ withinPortal: true }} nothingFoundMessage="Ingen treff" />
            : <LookupInput kind="company" label="Navn" required value={String(newCust.name ?? '')} onChange={(x) => setNewCust((s) => ({ ...s, name: x }))}
                onPick={(c) => setNewCust((s) => ({ ...s, ...companyPatch(c) }))} />}
        </>}
        {needBuilding && <>
          <Group gap="xs" justify="space-between">
            <Text size="sm" fw={600}>Bygg</Text>
            {custMode === 'velg' && (buildings.data?.length ?? 0) > 0 && (
              <SegmentedControl size="xs" value={bldMode} onChange={(x) => setBldMode(x as 'velg' | 'ny')} data={[{ value: 'velg', label: 'Eksisterende' }, { value: 'ny', label: 'Nytt bygg' }]} />
            )}
          </Group>
          {bldMode === 'velg' && custMode === 'velg'
            ? <Select searchable placeholder={custForBuildings ? 'Velg bygg' : 'Velg kunde først'} disabled={!custForBuildings}
                data={(buildings.data ?? []).map((b) => ({ value: b.id, label: [b.name, b.address].filter(Boolean).join(' – ') }))} value={buildingId}
                onChange={setBuildingId} comboboxProps={{ withinPortal: true }} />
            : <Group grow align="flex-start">
                <LookupInput kind="address" label="Adresse" value={String(newBld.address ?? '')} onChange={(x) => setNewBld((s) => ({ ...s, address: x }))}
                  onPick={(a) => setNewBld((s) => ({ ...s, ...addressPatch(a, s) }))} />
                <TextInput label="Navn på bygg" placeholder="Adressen brukes hvis tomt" value={String(newBld.name ?? '')}
                  onChange={(e) => { const x = e.currentTarget.value; setNewBld((s) => ({ ...s, name: x })); }} />
              </Group>}
        </>}
        <Text size="sm" fw={600}>Anlegg</Text>
        <Group align="flex-end" grow>
          <Select label="Fag" data={DISCIPLINES} value={inst.discipline} allowDeselect={false}
            onChange={(x) => setInst((s) => ({ ...s, discipline: x ?? 'brannalarm' }))} comboboxProps={{ withinPortal: true }} />
          <TextInput label="Navn på anlegg" placeholder={label ? `F.eks. ${label}, fabrikat` : 'F.eks. Brannalarm, Autronica'} value={inst.name}
            onChange={(e) => { const x = e.currentTarget.value; setInst((s) => ({ ...s, name: x })); }} />
        </Group>
        <Group justify="flex-end">
          <Button onClick={create} loading={busy} disabled={!ready}>Opprett anlegg</Button>
        </Group>
      </Stack>
    </Card>
  );
}

const clean = (v: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(v).map(([k, x]) => [k, typeof x === 'string' && x.trim() === '' ? null : x]));
