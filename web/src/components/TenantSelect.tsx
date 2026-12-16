import { Button, Group, Modal, Select, Stack, TextInput } from '@mantine/core';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useMe } from '../lib/auth';
import { insertRow } from '../lib/db';
import { NEW_TENANT, tenantOptions, tenantsFor } from '../lib/tenants';
import type { Tenant } from '../lib/types';
import { useTenants } from './BuildingTenants';
import { notifyError } from './Ui';

/** Leietakervalg for avvik: tomt (ikke angitt), Fellesareal, leietakerne på bygget eller «+ Ny leietaker». */
export function TenantSelect({ buildingId, value, onChange, label = 'Leietaker', size }: {
  buildingId: string | null | undefined; value: string | null; onChange: (v: string | null) => void; label?: string; size?: 'xs' | 'sm';
}) {
  const tenants = useTenants(buildingId ?? '__ingen');
  const [adding, setAdding] = useState(false);
  if (!buildingId || tenants.isError) return null;
  const list = tenantsFor(tenants.data, buildingId, value);
  return (
    <>
      <Select label={label} size={size} placeholder="Ikke angitt" clearable searchable data={tenantOptions(list)} value={value}
        onChange={(v) => { if (v === NEW_TENANT) setAdding(true); else onChange(v); }} />
      {adding && <NewTenantModal buildingId={buildingId} count={list.length} onClose={() => setAdding(false)} onCreated={(t) => { setAdding(false); onChange(t.id); }} />}
    </>
  );
}

export function NewTenantModal({ buildingId, count, onClose, onCreated }: { buildingId: string; count: number; onClose: () => void; onCreated: (t: Tenant) => void }) {
  const { orgId } = useMe();
  const qc = useQueryClient();
  const [name, setName] = useState('');
  const [area, setArea] = useState('');
  const [busy, setBusy] = useState(false);
  async function save() {
    setBusy(true);
    try {
      const t = await insertRow<Tenant>('tenants', orgId, { building_id: buildingId, name: name.trim(), area: area.trim() || null, sort_order: count });
      qc.invalidateQueries({ queryKey: ['tenants'] });
      onCreated(t);
    } catch (e) { notifyError(e); } finally { setBusy(false); }
  }
  return (
    <Modal opened onClose={onClose} title="Ny leietaker">
      <Stack gap="sm">
        <TextInput label="Navn" required data-autofocus value={name} onChange={(e) => setName(e.currentTarget.value)} />
        <TextInput label="Område / etasje" value={area} onChange={(e) => setArea(e.currentTarget.value)} />
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>Avbryt</Button>
          <Button loading={busy} disabled={!name.trim()} onClick={save}>Legg til</Button>
        </Group>
      </Stack>
    </Modal>
  );
}
