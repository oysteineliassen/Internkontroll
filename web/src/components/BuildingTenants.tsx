import { ActionIcon, Badge, Button, Card, Group, Modal, Radio, Stack, Table, Text, TextInput, Title, Tooltip } from '@mantine/core';
import { IconEdit, IconPlus, IconHistory } from '@tabler/icons-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { modals } from '@mantine/modals';
import { useState } from 'react';
import { useMe } from '../lib/auth';
import { insertRow, updateRow } from '../lib/db';
import { fmtDate } from '../lib/labels';
import { profileName, q, useProfiles } from '../lib/queries';
import { supabase } from '../lib/supabase';
import { prevNames, renamePatch } from '../lib/tenants';
import type { Building, ProjectHistoryEntry, Tenant } from '../lib/types';
import { CardTable } from './CardTable';
import { notifyError, notifyOk } from './Ui';

export function useTenants(buildingId?: string | null) {
  return useQuery({
    queryKey: ['tenants', buildingId ?? 'alle'],
    queryFn: () => {
      let s = supabase.from('tenants').select('*').is('deleted_at', null);
      if (buildingId) s = s.eq('building_id', buildingId);
      return q<Tenant[]>(s.order('sort_order').order('name'));
    },
    // Før migrasjon 44 finnes ikke tabellen: vis tom liste i stedet for feil
    retry: false,
  });
}

// ============================================================================ Prosjektnummer

/** Prosjektnummer på bygget: rette nummeret, eller starte nytt prosjekt (gammelt nummer går til historikken). */
export function BuildingProject({ b }: { b: Building }) {
  const qc = useQueryClient();
  const { userId } = useMe();
  const [mode, setMode] = useState<'rett' | 'nytt' | null>(null);
  const [nr, setNr] = useState('');
  const [busy, setBusy] = useState(false);
  const history: ProjectHistoryEntry[] = Array.isArray(b.project_history) ? b.project_history : [];
  const cur = b.project_number?.trim() || null;

  async function save() {
    setBusy(true);
    try {
      const v = nr.trim() || null;
      const patch: Record<string, unknown> = { project_number: v };
      if (mode === 'nytt' && cur) {
        const from = history.length ? history[history.length - 1].to : null;
        patch.project_history = [...history, { number: cur, from, to: new Date().toISOString(), by: userId }];
      }
      await updateRow('buildings', b.id, patch);
      qc.invalidateQueries({ queryKey: ['building', b.id] });
      qc.invalidateQueries({ queryKey: ['buildings'] });
      notifyOk(mode === 'nytt' ? 'Nytt prosjekt er startet' : 'Prosjektnummeret er lagret');
      setMode(null);
      if (v) void offerOngoing(v, mode === 'rett' ? cur : null);
    } catch (e) { notifyError(e); } finally { setBusy(false); }
  }

  /**
   * Kontroller på bygget som ikke er fullført og mangler prosjektnummer (eller har det gamle nummeret når det rettes):
   * spør om de skal få det nye. Fullførte kontroller endres aldri.
   */
  async function offerOngoing(v: string, old: string | null) {
    try {
      const insts = await q<{ id: string }[]>(supabase.from('installations').select('id').eq('building_id', b.id).is('deleted_at', null));
      if (!insts.length) return;
      const ks = await q<{ id: string; status: string; project_number: string | null }[]>(supabase.from('inspections').select('project_number, status, id')
        .in('installation_id', insts.map((i) => i.id)).neq('status', 'fullfort').is('deleted_at', null));
      const hit = ks.filter((k) => k.status !== 'fullfort').filter((k) => !k.project_number?.trim() || (old && k.project_number.trim() === old && old !== v));
      if (!hit.length) return;
      const n = hit.length;
      const missing = hit.filter((k) => !k.project_number?.trim()).length;
      modals.openConfirmModal({
        title: 'Oppdatere kontrollene på bygget?',
        children: <Text size="sm">{n === 1 ? '1 kontroll' : `${n} kontroller`} på bygget er ikke fullført og {missing === n ? 'mangler' : 'har gammelt eller manglende'} prosjektnummer. Sette <b>{v}</b> på {n === 1 ? 'den' : 'dem'} også? Fullførte kontroller endres ikke.</Text>,
        labels: { confirm: `Sett ${v}`, cancel: 'Nei' },
        onConfirm: async () => {
          try {
            for (const k of hit) await updateRow('inspections', k.id, { project_number: v });
            qc.invalidateQueries({ queryKey: ['inspections'] });
            qc.invalidateQueries({ queryKey: ['inspection'] });
            notifyOk(`Prosjektnummeret er satt på ${n === 1 ? '1 kontroll' : `${n} kontroller`}`);
          } catch (e) { notifyError(e); }
        },
      });
    } catch (e) { notifyError(e); }
  }

  // Før migrasjon 44 finnes ikke kolonnene
  if (b.project_history === undefined) return null;
  return (
    <Card>
      <Title order={4}>Prosjektnummer</Title>
      <Text fz={26} fw={650} mt={6} c={cur ? undefined : 'dimmed'}>{cur ?? 'Ikke satt'}</Text>
      <Text size="xs" c="dimmed" mb="md">Nye kontroller får dette nummeret.</Text>
      <Group gap="xs">
        <Button size="xs" variant="default" leftSection={<IconEdit size={14} />} onClick={() => { setNr(cur ?? ''); setMode('rett'); }}>{cur ? 'Rett nummeret' : 'Sett nummer'}</Button>
        {cur && <Button size="xs" variant="default" leftSection={<IconPlus size={14} />} onClick={() => { setNr(''); setMode('nytt'); }}>Nytt prosjekt</Button>}
      </Group>
      {history.length > 0 && (
        <Stack gap={2} mt="sm">
          <Text size="xs" fw={600} c="dimmed"><IconHistory size={12} style={{ verticalAlign: -1 }} /> Tidligere prosjekter</Text>
          {[...history].reverse().map((h, i) => (
            <Text key={i} size="xs" c="dimmed">{h.number} ({h.from ? `${fmtDate(h.from)}–` : 'til '}{fmtDate(h.to)})</Text>
          ))}
        </Stack>
      )}
      <Modal opened={!!mode} onClose={() => setMode(null)} title={mode === 'nytt' ? 'Nytt prosjekt' : 'Prosjektnummer'}>
        <Stack gap="sm">
          {mode === 'nytt'
            ? <Text size="sm">Prosjekt {cur} avsluttes og legges i historikken. Kontroller som allerede er laget beholder {cur}.</Text>
            : <Text size="sm">Retter nummeret på bygget. Kontroller som allerede er laget endres ikke.</Text>}
          <TextInput label="Prosjektnummer" data-autofocus value={nr} onChange={(e) => setNr(e.currentTarget.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && (nr.trim() || mode === 'rett')) void save(); }} />
          <Group justify="flex-end">
            <Button variant="default" onClick={() => setMode(null)}>Avbryt</Button>
            <Button loading={busy} disabled={mode === 'nytt' && !nr.trim()} onClick={save}>{mode === 'nytt' ? 'Start nytt prosjekt' : 'Lagre'}</Button>
          </Group>
        </Stack>
      </Modal>
    </Card>
  );
}

// ============================================================================ Leietakere

type Draft = { name: string; area: string; contact_name: string; contact_email: string; contact_phone: string; kind: 'ny' | 'feil' };
const EMPTY: Draft = { name: '', area: '', contact_name: '', contact_email: '', contact_phone: '', kind: 'ny' };

export function BuildingTenants({ buildingId }: { buildingId: string }) {
  const tenants = useTenants(buildingId);
  const profiles = useProfiles();
  const [edit, setEdit] = useState<Tenant | 'ny' | null>(null);
  const [showInactive, setShowInactive] = useState(false);
  const [hist, setHist] = useState<Tenant | null>(null);
  if (tenants.isError) return null; // migrasjon 44 ikke kjørt
  const list = tenants.data ?? [];
  const inactive = list.filter((t) => !t.active).length;
  const shown = list.filter((t) => t.active || showInactive);

  return (
    <Card>
      <Group justify="space-between" mb="sm" align="center">
        <Title order={4}>Leietakere</Title>
        <Group gap="xs">
          {inactive > 0 && <Button size="xs" variant="subtle" color="gray" onClick={() => setShowInactive((x) => !x)}>{showInactive ? 'Skjul inaktive' : `Vis inaktive (${inactive})`}</Button>}
          <Button size="xs" variant="default" leftSection={<IconPlus size={14} />} onClick={() => setEdit('ny')}>Ny leietaker</Button>
        </Group>
      </Group>
      {shown.length === 0 ? <Text size="sm" c="dimmed">Ingen leietakere. Avvik kan knyttes til en leietaker, og hver leietaker kan få egen rapport.</Text> : (
        <CardTable minWidth={520}><Table highlightOnHover verticalSpacing="sm">
          <Table.Thead><Table.Tr><Table.Th>Leietaker</Table.Th><Table.Th>Område</Table.Th><Table.Th>Kontakt</Table.Th><Table.Th w={80} /></Table.Tr></Table.Thead>
          <Table.Tbody>
            {shown.map((t) => {
              const prev = prevNames(t);
              const last = prev[prev.length - 1];
              return (
                <Table.Tr key={t.id} style={{ opacity: t.active ? 1 : 0.55 }}>
                  <Table.Td>
                    <Group gap={6}><Text fw={500} size="sm">{t.name}</Text>{!t.active && <Badge size="xs" color="gray" variant="light">Inaktiv</Badge>}</Group>
                    {last && <Text size="xs" c="dimmed" style={{ cursor: 'pointer' }} onClick={() => setHist(t)}>Tidligere: {last.name} (til {fmtDate(last.until)}){prev.length > 1 ? ` og ${prev.length - 1} til` : ''}</Text>}
                  </Table.Td>
                  <Table.Td><Text size="sm">{t.area || '–'}</Text></Table.Td>
                  <Table.Td><Text size="sm">{[t.contact_name, t.contact_phone, t.contact_email].filter(Boolean).join(' · ') || '–'}</Text></Table.Td>
                  <Table.Td>
                    <Group gap={2} justify="flex-end" wrap="nowrap">
                      {prev.length > 0 && <Tooltip label="Navnehistorikk"><ActionIcon variant="subtle" color="gray" onClick={() => setHist(t)} aria-label="Navnehistorikk"><IconHistory size={16} /></ActionIcon></Tooltip>}
                      <Tooltip label="Rediger"><ActionIcon variant="subtle" onClick={() => setEdit(t)} aria-label={`Rediger ${t.name}`}><IconEdit size={16} /></ActionIcon></Tooltip>
                    </Group>
                  </Table.Td>
                </Table.Tr>
              );
            })}
          </Table.Tbody>
        </Table></CardTable>
      )}
      {edit && <TenantModal buildingId={buildingId} tenant={edit === 'ny' ? null : edit} onClose={() => setEdit(null)} count={list.length} />}
      <Modal opened={!!hist} onClose={() => setHist(null)} title={hist ? `Navnehistorikk – ${hist.name}` : ''}>
        {hist && (
          <Table verticalSpacing="xs">
            <Table.Thead><Table.Tr><Table.Th>Navn</Table.Th><Table.Th>Til</Table.Th><Table.Th>Endret av</Table.Th></Table.Tr></Table.Thead>
            <Table.Tbody>
              {prevNames(hist).map((p, i) => (
                <Table.Tr key={i}><Table.Td>{p.name}</Table.Td><Table.Td>{fmtDate(p.until)}</Table.Td><Table.Td>{p.by ? profileName(profiles.data, p.by) : '–'}</Table.Td></Table.Tr>
              ))}
              <Table.Tr><Table.Td fw={600}>{hist.name}</Table.Td><Table.Td>nå</Table.Td><Table.Td /></Table.Tr>
            </Table.Tbody>
          </Table>
        )}
      </Modal>
    </Card>
  );
}

function TenantModal({ buildingId, tenant, onClose, count }: { buildingId: string; tenant: Tenant | null; onClose: () => void; count: number }) {
  const { orgId, userId } = useMe();
  const qc = useQueryClient();
  const [v, setV] = useState<Draft>(tenant ? {
    name: tenant.name, area: tenant.area ?? '', contact_name: tenant.contact_name ?? '', contact_email: tenant.contact_email ?? '', contact_phone: tenant.contact_phone ?? '', kind: 'ny',
  } : EMPTY);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof Draft, x: string) => setV((o) => ({ ...o, [k]: x }));
  const renamed = !!tenant && v.name.trim() !== tenant.name && !!v.name.trim();
  const blank = (s: string) => s.trim() || null;

  async function save(patch?: Record<string, unknown>) {
    setBusy(true);
    try {
      if (patch && tenant) await updateRow('tenants', tenant.id, patch);
      else if (tenant) {
        await updateRow('tenants', tenant.id, {
          ...renamePatch(tenant, v.name, v.kind, userId),
          area: blank(v.area), contact_name: blank(v.contact_name), contact_email: blank(v.contact_email), contact_phone: blank(v.contact_phone),
        });
      } else {
        await insertRow('tenants', orgId, {
          building_id: buildingId, name: v.name.trim(), area: blank(v.area), contact_name: blank(v.contact_name),
          contact_email: blank(v.contact_email), contact_phone: blank(v.contact_phone), sort_order: count,
        });
      }
      qc.invalidateQueries({ queryKey: ['tenants'] });
      onClose();
    } catch (e) { notifyError(e); } finally { setBusy(false); }
  }

  return (
    <Modal opened onClose={onClose} title={tenant ? 'Rediger leietaker' : 'Ny leietaker'}>
      <Stack gap="sm">
        <TextInput label="Navn" required data-autofocus value={v.name} onChange={(e) => set('name', e.currentTarget.value)} />
        {renamed && (
          <Radio.Group label="Hva har skjedd?" value={v.kind} onChange={(x) => set('kind', x)}>
            <Stack gap={6} mt={4}>
              <Radio value="ny" label="Ny leietaker i samme lokale" description={`Gamle avvik følger med til ${v.name.trim()}. «${tenant!.name}» lagres i historikken.`} />
              <Radio value="feil" label="Feil i navnet" description="Retter bare skrivefeilen." />
            </Stack>
          </Radio.Group>
        )}
        <TextInput label="Område / etasje" placeholder="F.eks. 1. etg, lokale 104" value={v.area} onChange={(e) => set('area', e.currentTarget.value)} />
        <TextInput label="Kontaktperson" value={v.contact_name} onChange={(e) => set('contact_name', e.currentTarget.value)} />
        <Group grow>
          <TextInput label="Telefon" value={v.contact_phone} onChange={(e) => set('contact_phone', e.currentTarget.value)} />
          <TextInput label="E-post" description="Leietakerrapporten kan sendes hit" value={v.contact_email} onChange={(e) => set('contact_email', e.currentTarget.value)} />
        </Group>
        <Group justify="space-between" mt="xs">
          {tenant ? (
            <Button variant="subtle" color="gray" disabled={busy} onClick={() => save({ active: !tenant.active })}>
              {tenant.active ? 'Sett inaktiv (lokalet er tomt)' : 'Sett aktiv igjen'}
            </Button>
          ) : <span />}
          <Group gap="xs">
            <Button variant="default" onClick={onClose}>Avbryt</Button>
            <Button loading={busy} disabled={!v.name.trim()} onClick={() => save()}>Lagre</Button>
          </Group>
        </Group>
      </Stack>
    </Modal>
  );
}
