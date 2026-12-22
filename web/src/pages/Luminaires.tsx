import { CardTable } from '../components/CardTable';
import {
  ActionIcon, Alert, Badge, Button, Card, Code, Group, Modal, MultiSelect, NumberInput, Select, Stack, Switch, Table, TagsInput, Text, TextInput, Textarea, Tooltip,
} from '@mantine/core';
import { IconBulb, IconEdit, IconLink, IconPlus, IconSearch, IconTrash, IconX } from '@tabler/icons-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { PageHeader, confirmDelete, notifyError, notifyOk, Loading } from '../components/Ui';
import { useMe } from '../lib/auth';
import { insertRow, softDelete, updateRow } from '../lib/db';
import { batteryLabel, byLikeness, luminaireAliases, luminaireLabel, luminaireSuggestions, showArtnr, type LuminaireSuggestion } from '../lib/luminaires';
import { q } from '../lib/queries';
import { supabase } from '../lib/supabase';
import type { Luminaire, Organization } from '../lib/types';

export const useLuminaires = () =>
  useQuery({
    queryKey: ['luminaires'],
    queryFn: () => q<Luminaire[]>(supabase.from('luminaires').select('*').is('deleted_at', null).order('produsent').order('modell').order('variant')),
  });

const LYSTYPER = ['Ledelys', 'Markeringslys', 'Nødbelysning', 'Antipanikk'];
type Draft = Omit<Luminaire, 'org_id' | 'created_at' | 'updated_at' | 'client_updated_at' | 'updated_by' | 'deleted_at'> & { id: string };
const empty = (): Draft => ({ id: '', produsent: '', merke: null, modell: '', variant: null, artnr: null, beskrivelse: null, lystype: [], batteri: {}, data: {}, active: true });

/** Administrasjon → Armaturregister: firmaets armaturtyper for nødlyslisten. Hentes til appen ved synk. */
export function LuminairesPage() {
  const { orgId, isAdmin } = useMe();
  const qc = useQueryClient();
  const list = useLuminaires();
  const [search, setSearch] = useState('');
  const [edit, setEdit] = useState<Draft | null>(null);
  const s = search.trim().toLowerCase();
  const rows = useMemo(() => (list.data ?? []).filter((l) => !s
    || [l.produsent, l.merke, l.modell, l.variant, l.artnr, l.beskrivelse].join(' ').toLowerCase().includes(s)), [list.data, s]);
  const refresh = () => qc.invalidateQueries({ queryKey: ['luminaires'] });

  async function save(d: Draft) {
    if (!d.produsent.trim() || !d.modell.trim()) return notifyError('Produsent og modell må fylles ut');
    // Autronica-artikkelnummer lagres uten «116-»
    const artnr = (d.artnr ?? '').trim();
    const patch = {
      produsent: d.produsent.trim(), merke: d.merke?.trim() || null, modell: d.modell.trim(), variant: d.variant?.trim() || null,
      artnr: (/^autronica$/i.test(d.produsent.trim()) ? artnr.replace(/^116-/, '') : artnr) || null,
      beskrivelse: d.beskrivelse?.trim() || null, lystype: d.lystype, batteri: d.batteri, data: d.data, active: d.active,
    };
    try {
      if (d.id) await updateRow('luminaires', d.id, patch); else await insertRow('luminaires', orgId, patch);
      notifyOk('Armaturen er lagret');
      setEdit(null);
      refresh();
    } catch (e) { notifyError(e); }
  }

  return (
    <>
      <PageHeader title="Armaturregister" subtitle="Nødlysarmaturer som kan velges i nødlyslisten. Hentes til appen ved synk og virker uten nett."
        actions={isAdmin && <Button leftSection={<IconPlus size={16} />} onClick={() => setEdit(empty())}>Ny armatur</Button>} />
      {!isAdmin && <Alert color="gray" mb="md">Kun admin kan endre registeret.</Alert>}
      <TextInput mb="md" maw={420} leftSection={<IconSearch size={16} />} placeholder="Søk produsent, modell, artikkelnr …" value={search} onChange={(e) => setSearch(e.currentTarget.value)} />
      {isAdmin && list.data && <Suggestions registry={list.data} onAdd={(sg) => setEdit(fromSuggestion(sg))} />}
      {list.isLoading ? <Loading what="armaturregisteret" /> : list.isError ? (
        <Alert color="orange">Armaturregisteret finnes ikke i databasen ennå. Kjør migrasjon 32 (armaturregister) i Supabase.</Alert>
      ) : (
        <Card withBorder p={0}>
          <CardTable minWidth={760}>
            <Table highlightOnHover>
              <Table.Thead><Table.Tr>
                <Table.Th>Produsent</Table.Th><Table.Th>Modell</Table.Th><Table.Th>Art.nr</Table.Th><Table.Th>Lystype</Table.Th><Table.Th>Batteri</Table.Th><Table.Th w={80} />
              </Table.Tr></Table.Thead>
              <Table.Tbody>
                {rows.map((l) => (
                  <Table.Tr key={l.id} style={{ opacity: l.active ? 1 : 0.5, cursor: 'pointer' }} onClick={() => setEdit({ ...l })}>
                    <Table.Td><Text size="sm" fw={500}>{l.produsent}</Text>{l.merke && <Text size="xs" c="dimmed">{l.merke}</Text>}</Table.Td>
                    <Table.Td><Text size="sm">{l.modell}</Text>{l.variant && <Text size="xs" c="dimmed">{l.variant}</Text>}</Table.Td>
                    <Table.Td>{showArtnr(l)}</Table.Td>
                    <Table.Td><Group gap={4}>{l.lystype.map((t) => <Badge key={t} size="xs" variant="light">{t}</Badge>)}</Group></Table.Td>
                    <Table.Td><Text size="xs">{batteryLabel(l)}</Text></Table.Td>
                    <Table.Td onClick={(e) => e.stopPropagation()}>
                      <Group gap={2} justify="flex-end" wrap="nowrap">
                        <Tooltip label={isAdmin ? 'Rediger' : 'Vis'}><ActionIcon variant="subtle" onClick={() => setEdit({ ...l })}><IconEdit size={16} /></ActionIcon></Tooltip>
                        {isAdmin && <ActionIcon variant="subtle" color="red" aria-label="Slett"
                          onClick={() => confirmDelete(`armaturen «${l.produsent} ${l.modell}»`, async () => { await softDelete('luminaires', l.id); refresh(); })}><IconTrash size={16} /></ActionIcon>}
                      </Group>
                    </Table.Td>
                  </Table.Tr>
                ))}
                {rows.length === 0 && <Table.Tr><Table.Td colSpan={6}><Text c="dimmed" ta="center" py="md">Ingen armaturer</Text></Table.Td></Table.Tr>}
              </Table.Tbody>
            </Table>
          </CardTable>
        </Card>
      )}
      {edit && <EditModal draft={edit} readOnly={!isAdmin} onClose={() => setEdit(null)} onSave={save} />}
    </>
  );
}

/** Forslag fra kontrollene: fritekst-armatur → produsent = første ord, modell = resten. Admin retter før lagring. */
function fromSuggestion(sg: LuminaireSuggestion): Draft {
  const [produsent, ...rest] = sg.armatur.split(/\s+/);
  const lys = LYSTYPER.find((t) => t.toLowerCase() === sg.lystype.toLowerCase());
  return { ...empty(), produsent: produsent ?? '', modell: rest.join(' '), lystype: lys ? [lys] : [], batteri: sg.batteri ? { tekst: sg.batteri } : {},
    data: { merknad: `Foreslått fra ${sg.inspections} kontroller («${sg.armatur}»)${sg.batteri ? `. Batteri oppgitt: ${sg.batteri}` : ""}` } };
}

/** Armaturer teknikerne har skrevet inn for hånd på minst 3 kontroller siste 12 måneder. */
function Suggestions({ registry, onAdd }: { registry: Luminaire[]; onAdd: (s: LuminaireSuggestion) => void }) {
  const { orgId } = useMe();
  const qc = useQueryClient();
  const org = useQuery({ queryKey: ['organization'], queryFn: () => q<Organization>(supabase.from('organizations').select('*').eq('id', orgId).single()) });
  const since = new Date(Date.now() - 365 * 864e5).toISOString();
  const forms = useQuery({
    queryKey: ['luminaire-forms', since.slice(0, 10)],
    queryFn: () => q<{ inspection_id: string; definition: Record<string, never>; data: Record<string, never>; updated_at: string; deleted_at: string | null }[]>(
      supabase.from('inspection_forms').select('inspection_id, definition, data, updated_at, deleted_at').eq('kind', 'table').is('deleted_at', null).gte('updated_at', since)),
  });
  const dismissed = org.data?.luminaire_dismissed ?? [];
  const list = useMemo(() => luminaireSuggestions(forms.data ?? [], registry, dismissed), [forms.data, registry, dismissed]);
  const [link, setLink] = useState<{ sg: LuminaireSuggestion; to: string | null } | null>(null);
  const [busy, setBusy] = useState(false);
  if (!list.length) return null;
  /** Navnet lagres på armaturen, så samme skrivemåte ikke foreslås igjen. */
  async function connect() {
    const l = registry.find((x) => x.id === link?.to);
    if (!l || !link) return;
    setBusy(true);
    try {
      await updateRow('luminaires', l.id, { data: { ...l.data, aliaser: [...new Set([...luminaireAliases(l), link.sg.armatur])] } });
      notifyOk(`«${link.sg.armatur}» er koblet til ${luminaireLabel(l)}`);
      setLink(null);
      qc.invalidateQueries({ queryKey: ['luminaires'] });
      qc.invalidateQueries({ queryKey: ['luminaire-forms'] });
    } catch (e) { notifyError(e); } finally { setBusy(false); }
  }
  async function dismiss(sg: LuminaireSuggestion) {
    try { await updateRow('organizations', orgId, { luminaire_dismissed: [...dismissed, sg.armatur] }); qc.invalidateQueries({ queryKey: ['organization'] }); }
    catch (e) { notifyError(e); }
  }
  return (
    <Card withBorder mb="md" bg="var(--mantine-color-yellow-light)">
      <Group gap="xs" mb="xs"><IconBulb size={18} /><Text fw={600}>Forslag til nye armaturer</Text></Group>
      <Text size="sm" c="dimmed" mb="sm">Skrevet inn for hånd (ikke valgt fra registeret) på minst 3 kontroller siste 12 måneder.</Text>
      <Stack gap={6}>
        {list.map((sg) => (
          <Group key={sg.key} justify="space-between" wrap="nowrap">
            <div>
              <Text size="sm" fw={500}>{sg.armatur}</Text>
              <Text size="xs" c="dimmed">{[`${sg.inspections} kontroller`, sg.batteri && `Batteri: ${sg.batteri}`, sg.lystype].filter(Boolean).join(' · ')}</Text>
            </div>
            <Group gap="xs" wrap="nowrap">
              <Button size="xs" leftSection={<IconPlus size={14} />} onClick={() => onAdd(sg)}>Legg til</Button>
              <Button size="xs" variant="default" leftSection={<IconLink size={14} />} onClick={() => setLink({ sg, to: null })}>Koble til</Button>
              <Button size="xs" variant="default" leftSection={<IconX size={14} />} onClick={() => dismiss(sg)}>Avvis</Button>
            </Group>
          </Group>
        ))}
      </Stack>
      <Modal opened={link != null} onClose={() => setLink(null)} title="Koble til armatur i registeret" centered>
        <Stack gap="sm">
          <div>
            <Text size="sm">«{link?.sg.armatur}» er samme armatur som:</Text>
            {link?.sg.batteri && <Text size="xs" c="dimmed">Batteri i kontrollene: {link.sg.batteri}</Text>}
          </div>
          <Select aria-label="Armatur" placeholder="Velg armatur" searchable nothingFoundMessage="Ingen treff" value={link?.to ?? null}
            onChange={(to) => setLink((x) => (x ? { ...x, to } : x))}
            data={byLikeness(link?.sg.armatur ?? '', registry).map((l) => ({ value: l.id, label: luminaireLabel(l) }))}
            renderOption={({ option }) => {
              const l = registry.find((x) => x.id === option.value);
              return <div><Text size="sm">{option.label}</Text>{l && <Text size="xs" c="dimmed">{[batteryLabel(l), l.lystype.join(', ')].filter(Boolean).join(' · ')}</Text>}</div>;
            }} />
          <Text size="xs" c="dimmed">Navnet byttes til det i registeret i nødlyslister på kontroller som ikke er fullført. Batteriet beholdes. Fullførte kontroller endres ikke.</Text>
          <Group justify="flex-end">
            <Button variant="default" onClick={() => setLink(null)}>Avbryt</Button>
            <Button disabled={!link?.to} loading={busy} onClick={() => void connect()}>Koble til</Button>
          </Group>
        </Stack>
      </Modal>
    </Card>
  );
}

function EditModal({ draft, readOnly, onClose, onSave }: { draft: Draft; readOnly: boolean; onClose: () => void; onSave: (d: Draft) => Promise<void> }) {
  const [d, setD] = useState<Draft>(draft);
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((x) => ({ ...x, [k]: v }));
  const bat = (k: keyof Luminaire['batteri'], v: string | number | undefined) =>
    setD((x) => ({ ...x, batteri: { ...x.batteri, [k]: v === '' || v == null ? undefined : v } }));
  const merknad = typeof d.data.merknad === 'string' ? d.data.merknad : '';
  const extra = Object.fromEntries(Object.entries(d.data).filter(([k]) => k !== 'merknad' && k !== 'aliaser'));
  return (
    <Modal opened onClose={onClose} size="lg" title={d.id ? `${d.produsent} ${d.modell}` : 'Ny armatur'}>
      <Stack gap="sm">
        <Group grow>
          <TextInput label="Produsent" required disabled={readOnly} value={d.produsent} onChange={(e) => set('produsent', e.currentTarget.value)} />
          <TextInput label="Merke" description="Hvis annet enn produsent" disabled={readOnly} value={d.merke ?? ''} onChange={(e) => set('merke', e.currentTarget.value)} />
        </Group>
        <Group grow>
          <TextInput label="Modell" required disabled={readOnly} value={d.modell} onChange={(e) => set('modell', e.currentTarget.value)} />
          <TextInput label="Variant" disabled={readOnly} value={d.variant ?? ''} onChange={(e) => set('variant', e.currentTarget.value)} />
          <TextInput label="Artikkelnr" description="Autronica uten «116-»" disabled={readOnly} value={d.artnr ?? ''} onChange={(e) => set('artnr', e.currentTarget.value)} />
        </Group>
        <TextInput label="Beskrivelse" disabled={readOnly} value={d.beskrivelse ?? ''} onChange={(e) => set('beskrivelse', e.currentTarget.value)} />
        <MultiSelect label="Lystype" data={LYSTYPER} disabled={readOnly} value={d.lystype} onChange={(v) => set('lystype', v)} />
        <Text size="sm" fw={500}>Batteri</Text>
        <Group grow>
          <TextInput label="Type" placeholder="LiFePO4, NiMH …" disabled={readOnly} value={d.batteri.type ?? ''} onChange={(e) => bat('type', e.currentTarget.value)} />
          <NumberInput label="Spenning (V)" decimalSeparator="," disabled={readOnly} value={d.batteri.spenning_v ?? ''} onChange={(v) => bat('spenning_v', v === '' ? undefined : Number(v))} />
          <NumberInput label="Kapasitet (mAh)" disabled={readOnly} value={d.batteri.kapasitet_mah ?? ''} onChange={(v) => bat('kapasitet_mah', v === '' ? undefined : Number(v))} />
          <TextInput label="Art.nr batteri" disabled={readOnly} value={d.batteri.artnr ?? ''} onChange={(e) => bat('artnr', e.currentTarget.value)} />
        </Group>
        <TagsInput label="Skrives også som" description="Andre navn teknikerne bruker. Byttes til navnet i registeret i kontroller som ikke er fullført." disabled={readOnly} value={luminaireAliases(d)}
          onChange={(v) => setD((x) => ({ ...x, data: { ...x.data, aliaser: v.length ? v : undefined } }))} />
        <Textarea label="Merknad" autosize minRows={2} disabled={readOnly} value={merknad}
          onChange={(e) => { const v = e.currentTarget.value; setD((x) => ({ ...x, data: { ...x.data, merknad: v || undefined } })); }} />
        {Object.keys(extra).length > 0 && (
          <div>
            <Text size="sm" fw={500} mb={4}>Tekniske data fra datablad</Text>
            <Code block style={{ maxHeight: 220, overflow: 'auto', fontSize: 11 }}>{JSON.stringify(extra, null, 2)}</Code>
          </div>
        )}
        <Switch label="Aktiv (kan velges i nødlyslisten)" disabled={readOnly} checked={d.active} onChange={(e) => set('active', e.currentTarget.checked)} />
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>{readOnly ? 'Lukk' : 'Avbryt'}</Button>
          {!readOnly && <Button loading={busy} onClick={async () => { setBusy(true); try { await onSave(d); } finally { setBusy(false); } }}>Lagre</Button>}
        </Group>
      </Stack>
    </Modal>
  );
}
