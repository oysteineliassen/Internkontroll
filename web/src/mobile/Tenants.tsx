import { Badge, Box, Button, Group, Modal, Radio, Select, Stack, Text, TextInput } from '@mantine/core';
import { IconPlus } from '@tabler/icons-react';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { fmtDate } from '../lib/labels';
import { NEW_TENANT, prevNames, renamePatch, tenantOptions, tenantsFor } from '../lib/tenants';
import type { Tenant } from '../lib/types';
import { createTenant, currentUser, type Local, saveTenant } from '../offline/repo';
import { useRow, useRows } from './data';
import { useLiveQuery } from 'dexie-react-hooks';
import { localDb } from '../offline/localdb';
import { C, DarkHeader, Empty, Screen } from './ui';
import { notifyError, notifyOk } from './util';

export const useBuildingTenants = (buildingId: string | null | undefined) =>
  useRows<Local<Tenant>>('tenants', 'building_id', buildingId ?? '__ingen');
/** Leietakere finnes på serveren (migrasjon 44 er kjørt). Før det skjules valget, så synk ikke feiler. */
export const useTenantsEnabled = () => useLiveQuery(async () => (await localDb().getMeta<boolean>('has:tenants')) === true, []);

/** Leietakervalg på avvik: tomt = ikke angitt, Fellesareal, leietakerne på bygget, «+ Ny leietaker». */
export function TenantPicker({ buildingId, value, onChange, disabled }: {
  buildingId: string | null | undefined; value: string | null; onChange: (v: string | null) => void; disabled?: boolean;
}) {
  const all = useBuildingTenants(buildingId);
  const enabled = useTenantsEnabled();
  const [adding, setAdding] = useState(false);
  if (!buildingId || all === undefined || !enabled) return null;
  const list = tenantsFor(all, buildingId, value);
  return (
    <>
      <Select label="Leietaker" placeholder="Ikke angitt" clearable disabled={disabled} data={tenantOptions(list)} value={value}
        onChange={(v) => { if (v === NEW_TENANT) setAdding(true); else onChange(v); }} comboboxProps={{ withinPortal: true }} />
      {adding && <TenantEditModal buildingId={buildingId} onClose={() => setAdding(false)} onSaved={(id) => { setAdding(false); onChange(id); }} />}
    </>
  );
}

/** Leietakere på bygget (fra menyen på kontrollen): legg til, gi nytt navn, sett inaktiv. Virker uten nett. */
export function TenantsPage() {
  const { buildingId = '' } = useParams();
  const nav = useNavigate();
  const building = useRow<{ id: string; name: string }>('buildings', buildingId);
  const all = useBuildingTenants(buildingId) ?? [];
  const [edit, setEdit] = useState<Local<Tenant> | 'ny' | null>(null);
  const list = [...all].filter((t) => !t.deleted_at).sort((a, z) => Number(z.active !== false) - Number(a.active !== false) || a.name.localeCompare(z.name, 'nb'));
  return (
    <Screen top={<DarkHeader title="Leietakere" onBack={() => nav(-1)} />}>
      <Stack p={12} gap="sm">
        <Text size="sm" c="dimmed">{building?.name ?? ''}</Text>
        <Button color="dark" leftSection={<IconPlus size={16} />} onClick={() => setEdit('ny')}>Ny leietaker</Button>
        {list.length === 0 && <Empty>Ingen leietakere på bygget ennå</Empty>}
        {list.map((t) => {
          const prev = prevNames(t);
          const last = prev[prev.length - 1];
          return (
            <Box key={t.id} p={12} bg="white" style={{ borderRadius: 12, opacity: t.active === false ? 0.6 : 1 }} onClick={() => setEdit(t)}>
              <Group justify="space-between" wrap="nowrap">
                <Text fw={600}>{t.name}</Text>
                {t.active === false && <Badge color="gray" variant="light">Inaktiv</Badge>}
                {t._dirty ? <Badge color="orange" variant="light">Ikke sendt</Badge> : null}
              </Group>
              {t.area && <Text size="sm">{t.area}</Text>}
              {last && <Text size="xs" c="dimmed">Tidligere: {last.name} (til {fmtDate(last.until)})</Text>}
            </Box>
          );
        })}
      </Stack>
      {edit && <TenantEditModal buildingId={buildingId} tenant={edit === 'ny' ? undefined : edit} onClose={() => setEdit(null)} onSaved={() => setEdit(null)} />}
    </Screen>
  );
}

function TenantEditModal({ buildingId, tenant, onClose, onSaved }: { buildingId: string; tenant?: Local<Tenant>; onClose: () => void; onSaved: (id: string) => void }) {
  const [name, setName] = useState(tenant?.name ?? '');
  const [area, setArea] = useState(tenant?.area ?? '');
  const [kind, setKind] = useState<'ny' | 'feil'>('ny');
  const renamed = !!tenant && !!name.trim() && name.trim() !== tenant.name;
  async function save(patch?: Partial<Tenant>) {
    try {
      if (!tenant) { onSaved(await createTenant(buildingId, name, area || null)); notifyOk('Leietakeren er lagt til'); return; }
      await saveTenant({ ...tenant, ...(patch ?? { ...renamePatch(tenant, name, kind, currentUser()), area: area.trim() || null }) });
      onSaved(tenant.id);
    } catch (e) { notifyError(e); }
  }
  return (
    <Modal opened onClose={onClose} title={tenant ? 'Leietaker' : 'Ny leietaker'} centered>
      <Stack gap="sm">
        <TextInput label="Navn" value={name} onChange={(e) => setName(e.currentTarget.value)} data-autofocus />
        {renamed && (
          <Radio.Group label="Hva har skjedd?" value={kind} onChange={(v) => setKind(v as 'ny' | 'feil')}>
            <Stack gap={6} mt={4}>
              <Radio value="ny" label="Ny leietaker i samme lokale" description="Gamle avvik følger med. Det gamle navnet lagres i historikken." />
              <Radio value="feil" label="Feil i navnet" description="Retter bare skrivefeilen." />
            </Stack>
          </Radio.Group>
        )}
        <TextInput label="Område / etasje" value={area} onChange={(e) => setArea(e.currentTarget.value)} />
        <Button color="dark" disabled={!name.trim()} onClick={() => save()}>Lagre</Button>
        {tenant && <Button variant="subtle" color={C.header} onClick={() => save({ active: tenant.active === false })}>
          {tenant.active === false ? 'Sett aktiv igjen' : 'Sett inaktiv (lokalet er tomt)'}
        </Button>}
      </Stack>
    </Modal>
  );
}
