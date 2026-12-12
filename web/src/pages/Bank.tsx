import { Badge, Button, Card, Checkbox, Group, Modal, ScrollArea, SegmentedControl, Select, Stack, Table, Text, TextInput } from '@mantine/core';
import { IconCheck, IconPlus, IconSearch } from '@tabler/icons-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { FormModal, type Field } from '../components/FormModal';
import { PageHeader, notifyError, notifyOk, Loading } from '../components/Ui';
import { useMe } from '../lib/auth';
import { byCode, searchBank } from '../lib/bank';
import { blanksToNull, insertRow, updateRow } from '../lib/db';
import { BANK_FAG, BANK_STATUS, MEASUREMENT_TYPES, SEVERITIES, bankFagLabel } from '../lib/labels';
import { profileName, q, useProfiles } from '../lib/queries';
import { supabase } from '../lib/supabase';
import type { ChecklistItem, CheckpointBankItem } from '../lib/types';

export const useBankItems = () =>
  useQuery({
    queryKey: ['checkpoint_bank'],
    queryFn: () => q<CheckpointBankItem[]>(supabase.from('checkpoint_bank').select('*').is('deleted_at', null).order('sort_order')).then((l) => [...l].sort(byCode)),
  });

/** Hvor ofte hvert bankpunkt er lagt til i kontroller (tips: ofte brukte tillegg bør inn i standardmalen). */
const useBankUsage = () =>
  useQuery({
    queryKey: ['checkpoint_bank_usage'],
    queryFn: async () => {
      const rows = await q<{ bank_item_id: string }[]>(supabase.from('inspection_results').select('bank_item_id').not('bank_item_id', 'is', null).is('deleted_at', null));
      const m: Record<string, number> = {};
      for (const r of rows) m[r.bank_item_id] = (m[r.bank_item_id] ?? 0) + 1;
      return m;
    },
  });

const STATUS_OPTIONS = Object.entries(BANK_STATUS).map(([value, s]) => ({ value, label: s.label }));
const bankFields: Field[] = [
  { key: 'code', label: 'ID', type: 'text', placeholder: 'F.eks. BS-16', description: 'Stabil ID. Ikke gjenbruk en gammel ID til et annet forhold.' },
  { key: 'fag', label: 'Fag', type: 'select', options: BANK_FAG, required: true },
  { key: 'area', label: 'Underområde', type: 'text', placeholder: 'F.eks. «Brannstyringer»' },
  { key: 'text', label: 'Kontrollpunkt', type: 'textarea', required: true, description: 'Én påstand som kan besvares OK / Avvik.' },
  { key: 'applies_when', label: 'Gjelder når', type: 'textarea' },
  { key: 'guidance', label: 'Metode / hva som skal registreres', type: 'textarea' },
  { key: 'criterion', label: 'Akseptkriterium / vurderes mot', type: 'textarea', description: 'Hvor verdien hentes (anleggets grunnlag, produsent …). Ikke finn på tallgrenser.' },
  { key: 'regulation_ref', label: 'Referanse', type: 'text' },
  { key: 'default_deviation_title', label: 'Avvikstekst (påstand)', type: 'text' },
  { key: 'default_deviation_action', label: 'Forslag til tiltak', type: 'textarea' },
  { key: 'default_severity', label: 'Forslag til grad', type: 'select', options: SEVERITIES, clearable: true },
  { key: 'measurement_type', label: 'Måling', type: 'select', options: MEASUREMENT_TYPES, required: true },
  { key: 'measurement_unit', label: 'Enhet', type: 'text' },
  { key: 'limit_min', label: 'Grenseverdi min', type: 'number', decimal: true },
  { key: 'limit_max', label: 'Grenseverdi maks', type: 'number', decimal: true },
  { key: 'keywords', label: 'Søkeord og synonymer', type: 'textarea', description: 'Ord kontrollørene bruker i felt, f.eks. «dørmagnet holdermagnet dørholder».' },
  { key: 'source', label: 'Kilde', type: 'text' },
  { key: 'status', label: 'Status', type: 'select', options: STATUS_OPTIONS, required: true },
];

/** Administrasjon → Sjekkpunktbank: søk, godkjenning og redigering (bare admin skriver). */
export function BankPage() {
  const { orgId, isAdmin } = useMe();
  const qc = useQueryClient();
  const bank = useBankItems();
  const usage = useBankUsage();
  const profiles = useProfiles();
  const [params] = useSearchParams();
  const [search, setSearch] = useState(params.get('q') ?? '');
  const [fag, setFag] = useState<string | null>(null);
  const [status, setStatus] = useState('alle');
  const [selected, setSelected] = useState<string[]>([]);
  const [editing, setEditing] = useState<CheckpointBankItem | 'new' | null>(null);

  const all = bank.data ?? [];
  const counts = useMemo(() => {
    const m: Record<string, number> = {};
    for (const b of all) m[b.status] = (m[b.status] ?? 0) + 1;
    return m;
  }, [all]);
  const rows = useMemo(() => {
    const byStatus = all.filter((b) => status === 'alle' ? b.status !== 'utgatt' : b.status === status);
    if (search.trim()) {
      const hits = searchBank(byStatus.map((b) => ({ ...b, status: b.status === 'utgatt' ? 'kandidat' : b.status })), search, fag, 500);
      return hits.map((h) => byStatus.find((b) => b.id === h.item.id)!);
    }
    return byStatus.filter((b) => !fag || b.fag === fag);
  }, [all, status, search, fag]);
  const refresh = () => { qc.invalidateQueries({ queryKey: ['checkpoint_bank'] }); setSelected([]); };
  const setStatusFor = async (ids: string[], s: string) => {
    try {
      for (const id of ids) {
        const b = all.find((x) => x.id === id)!;
        await updateRow('checkpoint_bank', id, { status: s, version: b.version + (s === 'godkjent' && b.status !== 'godkjent' ? 1 : 0) });
      }
      notifyOk(`${ids.length} punkt(er) oppdatert`);
      refresh();
    } catch (e) { notifyError(e); }
  };

  return (
    <>
      <PageHeader title="Sjekkpunktbank" subtitle={`${all.length} punkter · søkbare for kontrollørene i appen («Legg til sjekkpunkt»)`}
        actions={isAdmin && <Button leftSection={<IconPlus size={16} />} onClick={() => setEditing('new')}>Nytt punkt</Button>} />
      <Group gap="xs" mb="sm" wrap="wrap">
        <TextInput leftSection={<IconSearch size={16} />} placeholder="Søk tekst, ID eller søkeord …" value={search} onChange={(e) => setSearch(e.currentTarget.value)} w={280} aria-label="Søk" />
        <Select placeholder="Alle fag" data={BANK_FAG} value={fag} onChange={setFag} clearable w={220} aria-label="Fag" />
        <SegmentedControl value={status} onChange={setStatus} data={[
          { value: 'alle', label: 'Alle' },
          { value: 'forslag', label: `Forslag (${counts.forslag ?? 0})` },
          { value: 'kandidat', label: `Til godkjenning (${counts.kandidat ?? 0})` },
          { value: 'verifiseres', label: `Må verifiseres (${counts.verifiseres ?? 0})` },
          { value: 'godkjent', label: `Godkjent (${counts.godkjent ?? 0})` },
          { value: 'utgatt', label: 'Utgått' },
        ]} />
      </Group>
      {isAdmin && selected.length > 0 && (
        <Group mb="sm" gap="xs">
          <Text size="sm">{selected.length} valgt:</Text>
          <Button size="xs" color="green" leftSection={<IconCheck size={14} />} onClick={() => setStatusFor(selected, 'godkjent')}>Godkjenn</Button>
          <Button size="xs" variant="default" onClick={() => setStatusFor(selected, 'verifiseres')}>Må verifiseres</Button>
          <Button size="xs" variant="default" color="gray" onClick={() => setStatusFor(selected, 'utgatt')}>Merk som utgått</Button>
        </Group>
      )}
      {bank.isLoading ? <Loading what="sjekkpunkter" /> : (
        <Card withBorder p={0}>
          <Table.ScrollContainer minWidth={900}>
            <Table highlightOnHover verticalSpacing={6}>
              <Table.Thead><Table.Tr>
                {isAdmin && <Table.Th w={36}><Checkbox aria-label="Velg alle" checked={rows.length > 0 && rows.every((r) => selected.includes(r.id))}
                  onChange={(e) => setSelected(e.currentTarget.checked ? rows.map((r) => r.id) : [])} /></Table.Th>}
                <Table.Th w={70}>ID</Table.Th><Table.Th>Kontrollpunkt</Table.Th><Table.Th>Fag · underområde</Table.Th>
                <Table.Th>Status</Table.Th><Table.Th>Grad</Table.Th><Table.Th ta="right">Brukt</Table.Th>
              </Table.Tr></Table.Thead>
              <Table.Tbody>
                {rows.map((b) => (
                  <Table.Tr key={b.id} style={{ cursor: isAdmin ? 'pointer' : undefined }} onClick={() => isAdmin && setEditing(b)}>
                    {isAdmin && <Table.Td onClick={(e) => e.stopPropagation()}>
                      <Checkbox aria-label="Velg" checked={selected.includes(b.id)} onChange={(e) => { const on = e.currentTarget.checked; setSelected((s) => on ? [...s, b.id] : s.filter((x) => x !== b.id)); }} />
                    </Table.Td>}
                    <Table.Td><Text size="sm" fw={700} style={{ whiteSpace: 'nowrap' }}>{b.code ?? '–'}</Text></Table.Td>
                    <Table.Td style={{ maxWidth: 460 }}>
                      <Text size="sm">{b.text}</Text>
                      {b.status === 'forslag' && <Text size="xs" c="grape.7">Foreslått av {profileName(profiles.data, b.proposed_by)}{b.proposal_note ? `: «${b.proposal_note}»` : ''}</Text>}
                      {b.criterion && <Text size="xs" c="dimmed" lineClamp={1}>Vurderes mot: {b.criterion}</Text>}
                    </Table.Td>
                    <Table.Td><Text size="sm">{bankFagLabel(b.fag)}</Text><Text size="xs" c="dimmed">{b.area}</Text></Table.Td>
                    <Table.Td><Badge variant="light" color={BANK_STATUS[b.status]?.color}>{BANK_STATUS[b.status]?.label}</Badge></Table.Td>
                    <Table.Td>{b.default_severity ?? '–'}</Table.Td>
                    <Table.Td ta="right">{usage.data?.[b.id] ?? 0}</Table.Td>
                  </Table.Tr>
                ))}
                {rows.length === 0 && <Table.Tr><Table.Td colSpan={7}><Text c="dimmed" ta="center" py="md">Ingen punkter</Text></Table.Td></Table.Tr>}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
        </Card>
      )}
      <FormModal opened={editing != null} onClose={() => setEditing(null)} fields={bankFields}
        title={editing === 'new' ? 'Nytt punkt i banken' : `Rediger ${editing?.code ?? 'forslag'}`}
        initial={editing && editing !== 'new' ? { ...editing } : { measurement_type: 'none', status: 'kandidat', fag: 'felles' }}
        onSubmit={async (v) => {
          const vals = blanksToNull(v);
          const keep = Object.fromEntries(bankFields.map((f) => [f.key, vals[f.key] ?? null]));
          if (editing === 'new') await insertRow('checkpoint_bank', orgId, { ...keep, sort_order: 100000 + all.length, origin: 'N' });
          else if (editing) {
            const b = editing;
            // Ny versjon når teksten endres – kontroller som allerede har punktet, beholder sin kopi
            await updateRow('checkpoint_bank', b.id, { ...keep, version: b.version + (keep.text !== b.text ? 1 : 0) });
          }
          refresh();
        }} />
    </>
  );
}

/** «Legg til fra banken» i en sjekklistemal: velg punkter, de kopieres inn bakerst i malen. */
export function BankPickerModal({ opened, onClose, templateId, discipline, existing, onAdded }: {
  opened: boolean; onClose: () => void; templateId: string; discipline: string; existing: ChecklistItem[]; onAdded: () => void;
}) {
  const { orgId } = useMe();
  const bank = useBankItems();
  const [search, setSearch] = useState('');
  const [allFag, setAllFag] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const texts = new Set(existing.map((e) => e.text.trim().toLowerCase()));
  const hits = searchBank(bank.data ?? [], search, allFag ? null : discipline, 200).map((h) => h.item);
  const add = async () => {
    setBusy(true);
    try {
      let sort = existing.reduce((m, e) => Math.max(m, e.sort_order), 0);
      for (const b of (bank.data ?? []).filter((x) => picked.includes(x.id))) {
        sort += 10;
        await insertRow('checklist_items', orgId, {
          template_id: templateId, sort_order: sort, section: b.area, text: b.text, regulation_ref: b.regulation_ref,
          guidance: [b.applies_when && `Gjelder: ${b.applies_when}`, b.guidance, b.criterion && `Vurderes mot: ${b.criterion}`].filter(Boolean).join('\n') || null,
          default_deviation_title: b.default_deviation_title, default_deviation_action: b.default_deviation_action, default_severity: b.default_severity,
          measurement_type: b.measurement_type, measurement_unit: b.measurement_unit, limit_min: b.limit_min, limit_max: b.limit_max,
        });
      }
      notifyOk(`${picked.length} punkt(er) lagt til i malen`);
      setPicked([]);
      onAdded();
      onClose();
    } catch (e) { notifyError(e); } finally { setBusy(false); }
  };
  return (
    <Modal opened={opened} onClose={onClose} title="Legg til fra sjekkpunktbanken" size="xl">
      <Stack gap="sm">
        <Group gap="xs">
          <TextInput leftSection={<IconSearch size={16} />} placeholder="Søk …" value={search} onChange={(e) => setSearch(e.currentTarget.value)} style={{ flex: 1 }} data-autofocus />
          <Checkbox label="Alle fag" checked={allFag} onChange={(e) => setAllFag(e.currentTarget.checked)} />
        </Group>
        <ScrollArea h={420}>
          {hits.map((b) => {
            const done = texts.has(b.text.trim().toLowerCase());
            return (
              <Group key={b.id} gap="sm" wrap="nowrap" py={6} style={{ borderBottom: '1px solid var(--mantine-color-gray-2)' }}>
                <Checkbox disabled={done} checked={done || picked.includes(b.id)} aria-label="Velg"
                  onChange={(e) => { const on = e.currentTarget.checked; setPicked((s) => on ? [...s, b.id] : s.filter((x) => x !== b.id)); }} />
                <div style={{ minWidth: 0 }}>
                  <Text size="sm"><b>{b.code}</b> {b.text}</Text>
                  <Text size="xs" c="dimmed">{bankFagLabel(b.fag)}{b.area && b.area !== bankFagLabel(b.fag) ? ` · ${b.area}` : ''}{done ? ' · finnes allerede i malen' : ''}</Text>
                </div>
                {b.status !== 'godkjent' && <Badge size="xs" variant="light" color={BANK_STATUS[b.status]?.color} ml="auto">{BANK_STATUS[b.status]?.label}</Badge>}
              </Group>
            );
          })}
        </ScrollArea>
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>Avbryt</Button>
          <Button loading={busy} disabled={!picked.length} onClick={add}>Legg til {picked.length || ''}</Button>
        </Group>
      </Stack>
    </Modal>
  );
}
