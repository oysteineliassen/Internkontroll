import { ActionIcon, Anchor, Badge, Button, Chip, FileButton, Group, Modal, Paper, Radio, Select, Stack, Table, Text, TextInput, Tooltip } from '@mantine/core';
import { IconDownload, IconFileText, IconPlus, IconTrash, IconUpload } from '@tabler/icons-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { PageHeader, Loading, confirmDelete, notifyError, notifyOk } from '../components/Ui';
import { useAuth, useMe } from '../lib/auth';
import { softDelete } from '../lib/db';
import { fmtDate } from '../lib/labels';
import { uploadOwnedDocument, useSignedUrls } from '../lib/photos';
import { PLAN_MAX_SIDE } from '../lib/planMarker';
import { q, useCustomers, useInstallationsWithPlace } from '../lib/queries';
import { useScope } from '../lib/scope';
import { supabase } from '../lib/supabase';
import type { Attachment, Building } from '../lib/types';

export const DOC_CATEGORIES = ['Plantegning', 'Orienteringsplan', 'Brannkonsept', 'Styringsmatrise', 'Loggfil/konfig', 'FDV/datablad', 'Annet'];

const categoryOf = (a: Attachment) => (a.kind === 'plantegning' ? 'Plantegning' : a.category || 'Annet');
const fileSize = (n: number | null) => (n == null ? '' : n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} kB` : `${(n / 1024 / 1024).toFixed(1).replace('.', ',')} MB`);

function useDocuments() {
  return useQuery({
    queryKey: ['documents'],
    queryFn: () => q<Attachment[]>(supabase.from('attachments').select('*').in('kind', ['dokument', 'plantegning'])
      .or('building_id.not.is.null,customer_id.not.is.null').is('deleted_at', null).order('caption')),
  });
}

/** Dokumenter-fanen: dokumenter per bygg, og dokumenter som gjelder alle byggene til en kunde. */
export function DocumentsPage() {
  const { isAdmin } = useAuth();
  const { scope } = useScope();
  const docs = useDocuments();
  const customers = useCustomers();
  const buildings = useQuery({ queryKey: ['buildings', 'all'], queryFn: () => q<Building[]>(supabase.from('buildings').select('*').is('deleted_at', null).order('name')) });
  const installations = useInstallationsWithPlace();
  const urls = useSignedUrls(docs.data);
  const qc = useQueryClient();
  const [cat, setCat] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [upload, setUpload] = useState(false);

  const bById = useMemo(() => new Map((buildings.data ?? []).map((b) => [b.id, b])), [buildings.data]);
  const cName = useMemo(() => new Map((customers.data ?? []).map((c) => [c.id, c.name])), [customers.data]);
  // Valgt utvalg → bygg og kunde
  const scopeBuilding = scope.kind === 'building' ? scope.id
    : scope.kind === 'installation' ? (installations.data ?? []).find((i) => i.id === scope.id)?.buildings?.id ?? null : null;
  const scopeCustomer = scope.kind === 'customer' ? scope.id : scopeBuilding ? bById.get(scopeBuilding)?.customer_id ?? null : null;

  const inScope = (a: Attachment) => {
    if (scope.kind === 'all') return true;
    if (a.customer_id) return a.customer_id === scopeCustomer;
    const b = a.building_id ? bById.get(a.building_id) : undefined;
    if (!b) return false;
    return scopeBuilding ? b.id === scopeBuilding : b.customer_id === scopeCustomer;
  };
  const scoped = (docs.data ?? []).filter(inScope);
  const used = DOC_CATEGORIES.filter((c) => scoped.some((a) => categoryOf(a) === c));
  const s = search.trim().toLowerCase();
  const rows = scoped
    .filter((a) => (!cat || categoryOf(a) === cat) && (!s || [a.caption, a.file_name, categoryOf(a)].some((x) => x?.toLowerCase().includes(s))))
    // Dokumenter som gjelder hele kunden først
    .sort((a, b) => Number(!!b.customer_id) - Number(!!a.customer_id) || DOC_CATEGORIES.indexOf(categoryOf(a)) - DOC_CATEGORIES.indexOf(categoryOf(b))
      || (a.caption ?? '').localeCompare(b.caption ?? '', 'nb'));

  const where = (a: Attachment) => {
    if (a.customer_id) return <Group gap={6} wrap="nowrap"><Text size="sm">{cName.get(a.customer_id) ?? 'Kunde'}</Text><Badge size="xs" variant="light">Alle bygg</Badge></Group>;
    const b = a.building_id ? bById.get(a.building_id) : undefined;
    return <Text size="sm">{b ? `${b.name}${scope.kind === 'all' && b.customer_id ? ` · ${cName.get(b.customer_id) ?? ''}` : ''}` : '–'}</Text>;
  };

  return (
    <>
      <PageHeader title="Dokumenter" subtitle="Plantegninger, orienteringsplaner, brannkonsept, loggfiler og annet for byggene."
        actions={<Button leftSection={<IconUpload size={16} />} onClick={() => setUpload(true)}>Last opp</Button>} />
      <Paper withBorder p="sm" mb="md">
        <Group align="center" gap="sm">
          <TextInput placeholder="Søk i dokumenter" value={search} onChange={(e) => setSearch(e.currentTarget.value)} w={240} />
          {used.length > 0 && (
            <Chip.Group value={cat ?? ''} onChange={(v) => setCat((v as string) || null)}>
              <Group gap={6}>
                <Chip value="" size="sm">Alle</Chip>
                {used.map((c) => <Chip key={c} value={c} size="sm">{c} ({scoped.filter((a) => categoryOf(a) === c).length})</Chip>)}
              </Group>
            </Chip.Group>
          )}
        </Group>
      </Paper>
      {docs.isLoading ? <Loading what="dokumenter" /> : rows.length === 0 ? (
        <Paper withBorder p="xl"><Text c="dimmed" ta="center">Ingen dokumenter{scope.kind !== 'all' ? ` for ${scope.label}` : ''}. Last opp med knappen øverst.</Text></Paper>
      ) : (
        <Paper withBorder>
          <Table.ScrollContainer minWidth={640}>
            <Table highlightOnHover striped>
              <Table.Thead><Table.Tr>
                <Table.Th>Dokument</Table.Th><Table.Th>Kategori</Table.Th><Table.Th>Gjelder</Table.Th><Table.Th>Lastet opp</Table.Th><Table.Th w={80} />
              </Table.Tr></Table.Thead>
              <Table.Tbody>
                {rows.map((a) => (
                  <Table.Tr key={a.id} style={a.customer_id ? { background: 'var(--mantine-color-blue-0)' } : undefined}>
                    <Table.Td>
                      <Group gap={8} wrap="nowrap">
                        <IconFileText size={18} color="var(--mantine-color-gray-6)" />
                        <div>
                          <Anchor href={urls.data?.[a.storage_path]} target="_blank" size="sm" fw={600}>{a.caption || a.file_name || 'Dokument'}</Anchor>
                          {a.file_name && a.file_name !== a.caption && <Text size="xs" c="dimmed">{a.file_name}</Text>}
                        </div>
                      </Group>
                    </Table.Td>
                    <Table.Td><Badge variant="light" color="gray">{categoryOf(a)}</Badge></Table.Td>
                    <Table.Td>{where(a)}</Table.Td>
                    <Table.Td><Text size="sm">{fmtDate(a.created_at)}</Text><Text size="xs" c="dimmed">{fileSize(a.size_bytes)}</Text></Table.Td>
                    <Table.Td>
                      <Group gap={4} wrap="nowrap" justify="flex-end">
                        <Tooltip label="Last ned"><ActionIcon variant="subtle" component="a" href={urls.data?.[a.storage_path]} download={a.file_name ?? undefined} target="_blank" aria-label="Last ned"><IconDownload size={16} /></ActionIcon></Tooltip>
                        {isAdmin && <Tooltip label="Slett"><ActionIcon variant="subtle" color="red" aria-label="Slett dokumentet"
                          onClick={() => confirmDelete(`dokumentet «${a.caption ?? a.file_name ?? ''}»`, async () => { await softDelete('attachments', a.id); qc.invalidateQueries({ queryKey: ['documents'] }); qc.invalidateQueries({ queryKey: ['plans'] }); })}>
                          <IconTrash size={16} /></ActionIcon></Tooltip>}
                      </Group>
                    </Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
        </Paper>
      )}
      <UploadModal opened={upload} onClose={() => setUpload(false)} buildings={buildings.data ?? []} customers={customers.data ?? []}
        scopeBuilding={scopeBuilding} scopeCustomer={scopeCustomer} />
    </>
  );
}

function UploadModal({ opened, onClose, buildings, customers, scopeBuilding, scopeCustomer }: {
  opened: boolean; onClose: () => void; buildings: Building[]; customers: { id: string; name: string }[];
  scopeBuilding: string | null; scopeCustomer: string | null;
}) {
  const { orgId } = useMe();
  const qc = useQueryClient();
  const [files, setFiles] = useState<File[]>([]);
  const [category, setCategory] = useState<string | null>(null);
  const [level, setLevel] = useState<'building' | 'customer'>('building');
  const [building, setBuilding] = useState<string | null>(null);
  const [customer, setCustomer] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const reset = () => { setFiles([]); setCategory(null); setName(''); setLevel('building'); setBuilding(scopeBuilding); setCustomer(scopeCustomer); };

  const b = building ?? scopeBuilding;
  const c = customer ?? scopeCustomer ?? (b ? buildings.find((x) => x.id === b)?.customer_id ?? null : null);
  const target = level === 'customer' ? (c ? { table: 'customers' as const, id: c } : null) : (b ? { table: 'buildings' as const, id: b } : null);
  const buildingOptions = buildings.filter((x) => !scopeCustomer || x.customer_id === scopeCustomer)
    .map((x) => ({ value: x.id, label: `${x.name}${scopeCustomer ? '' : ` · ${customers.find((k) => k.id === x.customer_id)?.name ?? ''}`}` }));

  async function save() {
    if (!files.length) return notifyError(new Error('Velg minst én fil'));
    if (!category) return notifyError(new Error('Velg kategori'));
    if (!target) return notifyError(new Error(level === 'customer' ? 'Velg kunde' : 'Velg bygg'));
    setBusy(true);
    try {
      for (const f of files) {
        const caption = files.length === 1 && name.trim() ? name.trim() : f.name.replace(/\.[^.]+$/, '');
        await uploadOwnedDocument(orgId, target, f, category, caption, PLAN_MAX_SIDE);
      }
      notifyOk(files.length === 1 ? 'Dokumentet er lastet opp' : `${files.length} dokumenter er lastet opp`);
      qc.invalidateQueries({ queryKey: ['documents'] });
      qc.invalidateQueries({ queryKey: ['plans'] });
      onClose(); reset();
    } catch (e) { notifyError(e); } finally { setBusy(false); }
  }

  return (
    <Modal opened={opened} onClose={() => { onClose(); reset(); }} title="Last opp dokument" size="lg">
      <Stack>
        <FileButton multiple onChange={(f) => { setFiles(f); if (f.length === 1 && !name) setName(f[0].name.replace(/\.[^.]+$/, '')); }}>
          {(props) => (
            <Paper {...props} withBorder p="md" style={{ cursor: 'pointer', borderStyle: 'dashed' }}>
              <Group gap="sm" wrap="nowrap">
                <IconPlus size={24} />
                <div>
                  <Text size="sm" fw={600}>{files.length ? files.map((f) => f.name).join(', ') : 'Velg filer'}</Text>
                  <Text size="xs" c="dimmed">PDF, bilder, Office, tekst/logg, XML/JSON, ZIP og konfigurasjonsfiler – inntil 50 MB</Text>
                </div>
              </Group>
            </Paper>
          )}
        </FileButton>
        {files.length <= 1 && <TextInput label="Navn" value={name} onChange={(e) => setName(e.currentTarget.value)} placeholder="F.eks. Orienteringsplan 1. etg" />}
        <Select label="Kategori" required data={DOC_CATEGORIES} value={category} onChange={setCategory} />
        <Radio.Group label="Gjelder" value={level} onChange={(v) => setLevel(v as 'building' | 'customer')}>
          <Group mt={4}>
            <Radio value="building" label="Ett bygg" />
            <Radio value="customer" label="Alle byggene til kunden" />
          </Group>
        </Radio.Group>
        {level === 'building'
          ? <Select label="Bygg" required searchable data={buildingOptions} value={b} onChange={setBuilding} />
          : <Select label="Kunde" required searchable data={customers.map((k) => ({ value: k.id, label: k.name }))} value={c} onChange={setCustomer} />}
        {category === 'Plantegning' && level === 'building' && <Text size="xs" c="dimmed">Plantegninger som bilde kan brukes til å merke avvik i appen («Merk på tegning»).</Text>}
        <Group justify="flex-end">
          <Button variant="default" onClick={() => { onClose(); reset(); }}>Avbryt</Button>
          <Button onClick={save} loading={busy}>Last opp</Button>
        </Group>
      </Stack>
    </Modal>
  );
}
