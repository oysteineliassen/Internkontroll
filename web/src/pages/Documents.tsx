import { ActionIcon, Anchor, Badge, Button, Chip, FileButton, Group, Modal, Paper, Radio, Select, Stack, Table, Text, TextInput, Tooltip } from '@mantine/core';
import { CardTable } from '../components/CardTable';
import { useShowMore } from '../components/ShowMore';
import { IconDownload, IconFileText, IconTrash, IconUpload } from '@tabler/icons-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState } from 'react';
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
import { DOC_CATEGORIES, guessCategory } from '../lib/docCategory';

export { DOC_CATEGORIES } from '../lib/docCategory';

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
  const [dropped, setDropped] = useState<File[]>([]);
  const [dragging, setDragging] = useState(false);
  const dragDepth = useRef(0);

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

  const { shown: visible, more } = useShowMore(rows);

  const where = (a: Attachment) => {
    if (a.customer_id) return <Group gap={6} wrap="nowrap"><Text size="sm">{cName.get(a.customer_id) ?? 'Kunde'}</Text><Badge size="xs" variant="light">Alle bygg</Badge></Group>;
    const b = a.building_id ? bById.get(a.building_id) : undefined;
    return <Text size="sm">{b ? `${b.name}${scope.kind === 'all' && b.customer_id ? ` · ${cName.get(b.customer_id) ?? ''}` : ''}` : '–'}</Text>;
  };

  // Dra og slipp filer hvor som helst på siden → opplastingsvinduet med filene i listen
  const dropProps = {
    onDragEnter: (e: React.DragEvent) => { if (!e.dataTransfer.types.includes('Files')) return; dragDepth.current += 1; setDragging(true); },
    onDragLeave: () => { dragDepth.current = Math.max(0, dragDepth.current - 1); if (!dragDepth.current) setDragging(false); },
    onDragOver: (e: React.DragEvent) => { if (e.dataTransfer.types.includes('Files')) e.preventDefault(); },
    onDrop: (e: React.DragEvent) => {
      e.preventDefault(); dragDepth.current = 0; setDragging(false);
      const f = Array.from(e.dataTransfer.files);
      if (f.length && !upload) { setDropped(f); setUpload(true); }
    },
  };

  return (
    <div {...dropProps} style={{ position: 'relative', minHeight: '70vh' }}>
      {dragging && !upload && (
        <Paper withBorder p="xl" style={{ position: 'absolute', inset: 0, zIndex: 50, borderStyle: 'dashed', borderWidth: 2, borderColor: 'var(--mantine-color-blue-5)', background: 'rgba(231,245,255,0.85)', display: 'flex', alignItems: 'center', justifyContent: 'center', pointerEvents: 'none' }}>
          <Text fw={600} c="blue.8">Slipp filene for å laste dem opp</Text>
        </Paper>
      )}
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
          <CardTable minWidth={640}>
            <Table highlightOnHover striped>
              <Table.Thead><Table.Tr>
                <Table.Th>Dokument</Table.Th><Table.Th>Kategori</Table.Th><Table.Th>Gjelder</Table.Th><Table.Th>Lastet opp</Table.Th><Table.Th w={80} />
              </Table.Tr></Table.Thead>
              <Table.Tbody>
                {visible.map((a) => (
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
          </CardTable>
          {more}
        </Paper>
      )}
      <UploadModal opened={upload} onClose={() => { setUpload(false); setDropped([]); }} buildings={buildings.data ?? []} customers={customers.data ?? []}
        scopeBuilding={scopeBuilding} scopeCustomer={scopeCustomer} initialFiles={dropped} />
    </div>
  );
}

interface PendingFile { key: string; file: File; name: string; category: string | null }
const stem = (n: string) => n.replace(/\.[^.]+$/, '');
const fmtSize = (b: number) => (b >= 1048576 ? `${(b / 1048576).toFixed(1).replace('.', ',')} MB` : `${Math.max(1, Math.round(b / 1024))} kB`);
const MAX_BYTES = 50 * 1024 * 1024;

/** Opplasting: dra og slipp eller velg flere filer. Hver fil får eget navn og kategori (foreslått fra filnavnet). */
function UploadModal({ opened, onClose, buildings, customers, scopeBuilding, scopeCustomer, initialFiles }: {
  opened: boolean; onClose: () => void; buildings: Building[]; customers: { id: string; name: string }[];
  scopeBuilding: string | null; scopeCustomer: string | null; initialFiles: File[];
}) {
  const { orgId } = useMe();
  const qc = useQueryClient();
  const [items, setItems] = useState<PendingFile[]>([]);
  const [level, setLevel] = useState<'building' | 'customer'>('building');
  const [building, setBuilding] = useState<string | null>(null);
  const [customer, setCustomer] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const reset = () => { setItems([]); setLevel('building'); setBuilding(scopeBuilding); setCustomer(scopeCustomer); };

  const add = (files: File[]) => setItems((cur) => [
    ...cur,
    ...files.filter((f) => !cur.some((x) => x.file.name === f.name && x.file.size === f.size))
      .map((f) => ({ key: `${f.name}-${f.size}-${Math.random()}`, file: f, name: stem(f.name), category: guessCategory(f.name) })),
  ]);
  // Filer sluppet på siden før vinduet åpnet
  useEffect(() => { if (opened && initialFiles.length) add(initialFiles); }, [opened, initialFiles]); // eslint-disable-line react-hooks/exhaustive-deps

  const b = building ?? scopeBuilding;
  const c = customer ?? scopeCustomer ?? (b ? buildings.find((x) => x.id === b)?.customer_id ?? null : null);
  const target = level === 'customer' ? (c ? { table: 'customers' as const, id: c } : null) : (b ? { table: 'buildings' as const, id: b } : null);
  const buildingOptions = buildings.filter((x) => !scopeCustomer || x.customer_id === scopeCustomer)
    .map((x) => ({ value: x.id, label: `${x.name}${scopeCustomer ? '' : ` · ${customers.find((k) => k.id === x.customer_id)?.name ?? ''}`}` }));
  // Mens vinduet er åpent: filer sluppet hvor som helst (også utenfor slippfeltet) legges i listen
  useEffect(() => {
    if (!opened) return;
    const onDrop = (e: DragEvent) => {
      if (!e.dataTransfer?.files.length) return;
      e.preventDefault();
      add(Array.from(e.dataTransfer.files));
    };
    window.addEventListener('drop', onDrop);
    return () => window.removeEventListener('drop', onDrop);
  }, [opened]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (key: string, patch: Partial<PendingFile>) => setItems((cur) => cur.map((x) => (x.key === key ? { ...x, ...patch } : x)));
  const missingCat = items.filter((x) => !x.category).length;
  const tooBig = items.filter((x) => x.file.size > MAX_BYTES);

  async function save() {
    if (!items.length) return notifyError(new Error('Legg til minst én fil'));
    if (missingCat) return notifyError(new Error(`Velg kategori for ${missingCat === 1 ? 'filen som mangler' : `de ${missingCat} filene som mangler`}`));
    if (tooBig.length) return notifyError(new Error(`For stor fil (over 50 MB): ${tooBig.map((x) => x.file.name).join(', ')}`));
    if (!target) return notifyError(new Error(level === 'customer' ? 'Velg kunde' : 'Velg bygg'));
    let done = 0;
    try {
      for (const it of items) {
        setBusy(`${done + 1} av ${items.length}`);
        await uploadOwnedDocument(orgId, target, it.file, it.category!, it.name.trim() || stem(it.file.name), PLAN_MAX_SIDE);
        done += 1;
        setItems((cur) => cur.filter((x) => x.key !== it.key));
      }
      notifyOk(done === 1 ? 'Dokumentet er lastet opp' : `${done} dokumenter er lastet opp`);
      onClose(); reset();
    } catch (e) {
      notifyError(e);
      if (done) notifyOk(`${done} av ${done + items.length - done} ble lastet opp før feilen – resten står igjen i listen.`);
    } finally {
      setBusy(null);
      qc.invalidateQueries({ queryKey: ['documents'] });
      qc.invalidateQueries({ queryKey: ['plans'] });
    }
  }

  return (
    <Modal opened={opened} onClose={() => { if (!busy) { onClose(); reset(); } }} title="Last opp dokumenter" size="xl">
      <Stack>
        <FileButton multiple onChange={(f) => add(f)}>
          {(props) => (
            <Paper {...props} withBorder p="md"
              onDragOver={(e: React.DragEvent) => { e.preventDefault(); setOver(true); }}
              onDragLeave={() => setOver(false)}
              onDrop={(e: React.DragEvent) => { e.preventDefault(); e.stopPropagation(); setOver(false); add(Array.from(e.dataTransfer.files)); }}
              style={{ cursor: 'pointer', borderStyle: 'dashed', borderWidth: 2, borderColor: over ? 'var(--mantine-color-blue-5)' : undefined, background: over ? 'var(--mantine-color-blue-0)' : undefined }}>
              <Group gap="sm" wrap="nowrap">
                <IconUpload size={24} />
                <div>
                  <Text size="sm" fw={600}>Dra filene hit, eller klikk for å velge</Text>
                  <Text size="xs" c="dimmed">Flere filer om gangen. PDF, bilder, Office, tekst/logg, XML/JSON, ZIP og konfigurasjonsfiler – inntil 50 MB per fil</Text>
                </div>
              </Group>
            </Paper>
          )}
        </FileButton>

        {items.length > 0 && (
          <CardTable minWidth={620}>
            <Table verticalSpacing={4}>
              <Table.Thead>
                <Table.Tr><Table.Th>Fil</Table.Th><Table.Th>Navn</Table.Th><Table.Th w={190}>Kategori</Table.Th><Table.Th w={36} /></Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {items.map((it) => (
                  <Table.Tr key={it.key}>
                    <Table.Td maw={200}>
                      <Text size="xs" truncate title={it.file.name}>{it.file.name}</Text>
                      <Text size="xs" c={it.file.size > MAX_BYTES ? 'red' : 'dimmed'}>{fmtSize(it.file.size)}{it.file.size > MAX_BYTES ? ' – for stor' : ''}</Text>
                    </Table.Td>
                    <Table.Td><TextInput size="xs" value={it.name} onChange={(e) => set(it.key, { name: e.currentTarget.value })} aria-label={`Navn på ${it.file.name}`} /></Table.Td>
                    <Table.Td>
                      <Select size="xs" data={DOC_CATEGORIES} value={it.category} onChange={(v) => set(it.key, { category: v })} placeholder="Velg kategori"
                        error={!it.category} aria-label={`Kategori for ${it.file.name}`} />
                    </Table.Td>
                    <Table.Td>
                      <ActionIcon variant="subtle" color="gray" aria-label={`Fjern ${it.file.name}`} onClick={() => setItems((cur) => cur.filter((x) => x.key !== it.key))} disabled={!!busy}>
                        <IconTrash size={16} />
                      </ActionIcon>
                    </Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </CardTable>
        )}
        {items.length > 1 && (
          <Group gap="xs">
            <Text size="xs" c="dimmed">Sett samme kategori på alle:</Text>
            <Select size="xs" w={190} data={DOC_CATEGORIES} value={null} placeholder="Velg" onChange={(v) => v && setItems((cur) => cur.map((x) => ({ ...x, category: v })))} />
          </Group>
        )}

        <Radio.Group label="Gjelder" value={level} onChange={(v) => setLevel(v as 'building' | 'customer')}>
          <Group mt={4}>
            <Radio value="building" label="Ett bygg" />
            <Radio value="customer" label="Alle byggene til kunden" />
          </Group>
        </Radio.Group>
        {level === 'building'
          ? <Select label="Bygg" required searchable data={buildingOptions} value={b} onChange={setBuilding} />
          : <Select label="Kunde" required searchable data={customers.map((k) => ({ value: k.id, label: k.name }))} value={c} onChange={setCustomer} />}
        {items.some((x) => x.category === 'Plantegning') && level === 'building' && <Text size="xs" c="dimmed">Plantegninger som bilde kan brukes til å merke avvik i appen («Merk på tegning»).</Text>}
        <Group justify="space-between">
          <Text size="sm" c="dimmed">{items.length ? `${items.length} fil${items.length === 1 ? '' : 'er'}${missingCat ? ` · ${missingCat} mangler kategori` : ''}` : ''}</Text>
          <Group gap="xs">
            <Button variant="default" disabled={!!busy} onClick={() => { onClose(); reset(); }}>Avbryt</Button>
            <Button onClick={save} loading={!!busy} disabled={!items.length}>{busy ? `Laster opp ${busy}` : `Last opp${items.length > 1 ? ` (${items.length})` : ''}`}</Button>
          </Group>
        </Group>
      </Stack>
    </Modal>
  );
}
