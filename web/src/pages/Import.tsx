import { Alert, Badge, Button, Card, Checkbox, FileButton, Group, Loader, Modal, Select, SimpleGrid, Stack, Table, Text, TextInput } from '@mantine/core';
import { DateInput } from '@mantine/dates';
import { IconFileImport, IconInfoCircle, IconTrash } from '@tabler/icons-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import dayjs from 'dayjs';
import { useMemo, useState } from 'react';
import { CardTable } from '../components/CardTable';
import { PageHeader, notifyError, notifyOk } from '../components/Ui';
import { DropFiles } from '../components/DropFiles';
import { NorikFormsPreview } from '../components/NorikFormsPreview';
import { useMe } from '../lib/auth';
import { insertRow, newId, nowIso } from '../lib/db';
import { DISCIPLINES, categoryInfo, disciplineLabel, statusLabel } from '../lib/labels';
import { deviationRow, gradeFields, inspectionTitle } from '../lib/norikImport/map';
import { looksLikeAddress, normName, suggestPlacement, type BuildingRef, type InstallationRef, type Placement } from '../lib/norikImport/match';
import type { NorikAttachment } from '../lib/norikImport/attachments';
import { planForms, type PlannedForm } from '../lib/norikImport/forms';
import type { ImageRef, NorikFinding, NorikReport } from '../lib/norikImport/parse';
import { uploadPhoto } from '../lib/photos';
import { q, useCustomers } from '../lib/queries';
import { BUCKET, supabase } from '../lib/supabase';
import type { FormTemplate, Inspection } from '../lib/types';

interface Item { key: string; file: File; rep: NorikReport | null; cover: ImageRef | null; atts: NorikAttachment[]; error: string | null; done: string | null; open: boolean;
  /** Kontrolldato satt for hånd når rapporten ikke har «Utført»-dato. */ date: string | null }

const TEMPLATE = { internkontroll: 'Internkontroll', servicerapport: 'Servicerapport', kontrollrapport: 'Kontrollrapport', ukjent: 'Ukjent mal' } as const;
const NEW = '__new';
const count = (r: NorikReport, k: string) => r.findings.filter((f) => f.kind === k).length;
const performedOf = (it: Item) => it.rep?.performed ?? it.date;
const dmy = (iso: string | null) => (iso ? iso.split('-').reverse().join('.') : 'ukjent dato');

/**
 * Import av eksisterende rapporter. Norik-PDF leses og tolkes lokalt i nettleseren (pdf.js) –
 * ingenting sendes ut før man har bekreftet plasseringen og trykker «Importer», og da bare til egen database.
 */
export function ImportPage() {
  const { orgId } = useMe();
  const qc = useQueryClient();
  const customers = useCustomers();
  const buildings = useQuery({ queryKey: ['buildings', 'import'], queryFn: () => q<BuildingRef[]>(supabase.from('buildings').select('id, name, customer_id, address').is('deleted_at', null)) });
  const installations = useQuery({ queryKey: ['installations', 'import'], queryFn: () => q<InstallationRef[]>(supabase.from('installations').select('id, name, building_id, discipline').is('deleted_at', null)) });
  const templates = useQuery({ queryKey: ['form_templates', 'import'], queryFn: () => q<FormTemplate[]>(supabase.from('form_templates').select('*').is('deleted_at', null).order('sort_order')) });
  const [items, setItems] = useState<Item[]>([]);
  const [forms, setForms] = useState<Record<string, PlannedForm[]>>({});
  const [reading, setReading] = useState(false);
  const [plan, setPlan] = useState<Record<string, Placement> | null>(null);
  const [busy, setBusy] = useState(false);
  const [withClosed, setWithClosed] = useState(true);
  const [attachPdf, setAttachPdf] = useState(true);
  const patch = (key: string, p: Partial<Item>) => setItems((xs) => xs.map((x) => (x.key === key ? { ...x, ...p } : x)));
  const importable = items.filter((x) => x.rep && !x.error && !x.done);

  async function addFiles(files: File[]) {
    const pdfs = files.filter((f) => /\.pdf$/i.test(f.name) || f.type === 'application/pdf');
    if (!pdfs.length) return;
    setReading(true);
    try {
      const [{ readPdf }, { parseNorik, assignImages, coverImage }, { extractAttachments }] = await Promise.all([import('../lib/norikImport/pdf'), import('../lib/norikImport/parse'), import('../lib/norikImport/attachments')]);
      for (const file of pdfs) {
        const key = `${file.name}-${file.size}-${file.lastModified}`;
        if (items.some((x) => x.key === key)) continue;
        let rep: NorikReport | null = null; let error: string | null = null; let atts: NorikAttachment[] = []; let cover: ImageRef | null = null;
        try {
          const { lines, layout, items: pageItems } = await readPdf(await file.arrayBuffer());
          rep = parseNorik(lines); assignImages(rep, layout); cover = coverImage(layout);
          atts = extractAttachments(rep.sections, pageItems);
        } catch (e) { error = e instanceof Error ? e.message : String(e); }
        if (rep && !rep.isNorik) error = 'Ikke en Norik-rapport (fant ikke Norik-bunntekst).';
        setItems((xs) => [...xs, { key, file, rep, cover, atts, error, done: null, open: false, date: null }]);
      }
    } finally { setReading(false); }
  }

  function openConfirm() {
    const cs = (customers.data ?? []).map((c) => ({ id: c.id, name: c.name }));
    const p: Record<string, Placement> = {};
    const f: Record<string, PlannedForm[]> = {};
    for (const it of importable) { p[it.key] = suggestPlacement(it.rep!, cs, buildings.data ?? [], installations.data ?? []); f[it.key] = planForms(it.atts, templates.data ?? []); }
    setPlan(p); setForms(f);
  }

  async function runImport() {
    if (!plan) return;
    setBusy(true);
    // Nye kunder/bygg/anlegg opprettes én gang selv om flere rapporter peker på dem
    const made = new Map<string, string>();
    async function ensure(key: string, create: () => Promise<string>) {
      if (!made.has(key)) made.set(key, await create());
      return made.get(key)!;
    }
    let ok = 0;
    for (const it of importable) {
      const pl = plan[it.key];
      try {
        const customerId = pl.customerId ?? await ensure('c:' + normName(pl.customerName), async () =>
          (await insertRow<{ id: string }>('customers', orgId, { name: pl.customerName.trim(), notes: 'Opprettet ved import av Norik-rapport' })).id);
        const buildingId = pl.buildingId ?? await ensure(`b:${customerId}:${normName(pl.buildingName)}`, async () =>
          (await insertRow<{ id: string }>('buildings', orgId, { customer_id: customerId, name: pl.buildingName.trim(), address: looksLikeAddress(pl.buildingName) ? pl.buildingName.trim() : null })).id);
        const installationId = pl.installationId ?? await ensure(`i:${buildingId}:${pl.discipline}:${normName(pl.installationName)}`, async () =>
          (await insertRow<{ id: string }>('installations', orgId, { building_id: buildingId, discipline: pl.discipline, name: pl.installationName.trim() || disciplineLabel(pl.discipline) })).id);
        let msg = await importOne(it, installationId);
        if (await addCover(it, buildingId)) msg += ', forsidebilde på bygget';
        patch(it.key, { done: msg });
        if (msg.startsWith('Importert')) ok++;
      } catch (e) { notifyError(e); patch(it.key, { error: e instanceof Error ? e.message : String(e) }); }
    }
    setBusy(false); setPlan(null);
    qc.invalidateQueries();
    if (ok) notifyOk(ok === 1 ? '1 rapport er importert' : `${ok} rapporter er importert`);
  }

  async function importOne(it: Item, installationId: string): Promise<string> {
    // Datoen kommer fra rapporten eller er satt av brukeren – aldri dagens dato uten at noen har valgt det
    const performed = performedOf(it);
    if (!performed) throw new Error('Rapporten mangler dato for når kontrollen ble utført');
    const rep = { ...it.rep!, performed };
    const title = inspectionTitle(rep);
    const dup = await supabase.from('inspections').select('id').eq('installation_id', installationId).eq('title', title).is('deleted_at', null).limit(1);
    if (dup.error) throw new Error(dup.error.message);
    if (dup.data?.length) {
      // Allerede importert (f.eks. før bildene kom med): legg til bilder på avvik som mangler bilde
      const devs = await q<{ id: string; description: string | null }[]>(supabase.from('deviations').select('id, description').eq('inspection_id', dup.data[0].id).is('deleted_at', null));
      const withPhoto = new Set((await q<{ deviation_id: string }[]>(supabase.from('attachments').select('deviation_id').in('deviation_id', devs.map((d) => d.id).length ? devs.map((d) => d.id) : ['00000000-0000-0000-0000-000000000000']).eq('kind', 'foto').is('deleted_at', null))).map((a) => a.deviation_id));
      const byId = new Map<string, string>();
      for (const d of devs) { const m = d.description?.match(/Importert fra Norik[^\n]*, Id (\d+)/); if (m && !withPhoto.has(d.id)) byId.set(m[1], d.id); }
      const added = await uploadImages(it, rep.findings.filter((f) => byId.has(f.id)).map((f) => ({ f, deviationId: byId.get(f.id)! })));
      const has = await q<{ id: string }[]>(supabase.from('inspection_forms').select('id').eq('inspection_id', dup.data[0].id).is('deleted_at', null).limit(1));
      const nForms = has.length ? 0 : await insertForms(it, dup.data[0].id);
      const what = [added && `${added} bilder`, nForms && `${nForms} vedlegg`].filter(Boolean).join(' og ');
      return what ? `Fantes fra før – ${what} lagt til` : 'Finnes fra før – hoppet over';
    }
    const when = `${performed}T12:00:00Z`;
    const insp = await insertRow<Inspection>('inspections', orgId, {
      installation_id: installationId, title, status: 'fullfort', started_at: when, completed_at: when,
      summary: `Importert fra Norik-rapport (${TEMPLATE[rep.template]}, ${rep.pages} sider).`,
    });
    const now = nowIso();
    const chosen = rep.findings.filter((f) => withClosed || f.status !== 'utbedret');
    const rows = chosen.map((f) => ({ id: newId(), org_id: orgId, created_at: now, client_updated_at: now, ...deviationRow(f, rep, installationId, insp.id) }));
    for (let i = 0; i < rows.length; i += 200) {
      const { error } = await supabase.from('deviations').insert(rows.slice(i, i + 200));
      if (error) throw new Error(error.message);
    }
    const photos = await uploadImages(it, chosen.map((f, i) => ({ f, deviationId: rows[i].id })));
    const nForms = await insertForms(it, insp.id);
    if (attachPdf) {
      const id = newId();
      const path = `${orgId}/inspections/${insp.id}/${id}.pdf`;
      const up = await supabase.storage.from(BUCKET).upload(path, it.file, { upsert: true, contentType: 'application/pdf' });
      if (up.error) throw new Error(`Opplasting av PDF feilet: ${up.error.message}`);
      await insertRow('attachments', orgId, { id, inspection_id: insp.id, kind: 'dokument', category: 'Rapport', file_name: it.file.name,
        storage_path: path, mime_type: 'application/pdf', size_bytes: it.file.size, caption: title, taken_at: now });
    }
    return `Importert: ${rows.length} punkter${photos ? `, ${photos} bilder` : ''}${nForms ? `, ${nForms} vedlegg` : ''}`;
  }

  /** Vedleggene (Brannalarmsentral, Nødlysliste, Målinger, Sjekkliste …) slik de ble godkjent i bekreftelsen. */
  async function insertForms(it: Item, inspectionId: string) {
    const list = (forms[it.key] ?? []).filter((f) => f.include);
    if (!list.length) return 0;
    const now = nowIso();
    const { error } = await supabase.from('inspection_forms').insert(list.map((f) => ({
      id: newId(), org_id: orgId, created_at: now, client_updated_at: now, inspection_id: inspectionId,
      template_id: f.templateId, title: f.title, kind: f.kind, definition: f.definition, data: f.data, sort_order: f.sortOrder, include_in_report: true,
    })));
    if (error) throw new Error(`Vedlegg: ${error.message}`);
    return list.length;
  }

  /** Forsidebildet fra rapporten (uten bølgen) blir forsidebilde på bygget – bare hvis bygget ikke har et fra før. */
  async function addCover(it: Item, buildingId: string): Promise<boolean> {
    if (!it.cover) return false;
    try {
      const has = await q<{ id: string }[]>(supabase.from('attachments').select('id').eq('building_id', buildingId).eq('kind', 'forside').is('deleted_at', null).limit(1));
      if (has.length) return false;
      const { cropImages } = await import('../lib/norikImport/pdf');
      const [blob] = await cropImages(await it.file.arrayBuffer(), [it.cover]);
      await uploadPhoto(orgId, { table: 'buildings', id: buildingId }, blob, 'forside', { caption: 'Fra Norik-rapport' });
      return true;
    } catch (e) { notifyError(e); return false; }
  }

  /** Bildene i avvikskortene klippes ut av PDF-en (lokalt) og lastes opp som foto på avviket. */
  async function uploadImages(it: Item, list: { f: NorikFinding; deviationId: string }[]) {
    const jobs = list.flatMap(({ f, deviationId }) => f.images.map((ref) => ({ ref, deviationId })));
    if (!jobs.length) return 0;
    const { cropImages } = await import('../lib/norikImport/pdf');
    const blobs = await cropImages(await it.file.arrayBuffer(), jobs.map((j) => j.ref));
    let n = 0;
    for (let k = 0; k < jobs.length; k++) {
      await uploadPhoto(orgId, { table: 'deviations', id: jobs[k].deviationId }, blobs[k], 'foto', { maxSide: 1600 });
      n++;
    }
    return n;
  }

  const loadingRefs = customers.isLoading || buildings.isLoading || installations.isLoading || templates.isLoading;

  return (
    <>
      <PageHeader title="Importer" subtitle="Hent inn tidligere kontroller og avvik fra andre systemer" />
      <DropFiles accept="application/pdf,.pdf" label="Slipp PDF-filene her" onFiles={(f) => void addFiles(f)}
        onRejected={(f) => notifyError(new Error(`Bare PDF-filer kan importeres (${f.map((x) => x.name).join(', ')})`))}>
      <Card withBorder>
        <Stack>
          <Group justify="space-between" wrap="wrap">
            <div>
              <Text fw={600}>Norik-rapporter (PDF)</Text>
              <Text size="sm" c="dimmed">Velg filene eller dra dem hit. Internkontroll, servicerapport og kontrollrapport. Avvik, anbefalinger og observasjoner blir avvik på anlegget, samlet i en fullført kontroll. Kunde og bygg som ikke finnes, kan opprettes.</Text>
            </div>
            <FileButton onChange={(f) => addFiles(f)} accept="application/pdf,.pdf" multiple>
              {(props) => <Button {...props} leftSection={<IconFileImport size={16} />} loading={reading}>Velg PDF-filer</Button>}
            </FileButton>
          </Group>
          <Alert color="blue" icon={<IconInfoCircle size={16} />} p="xs">
            Filene leses lokalt i nettleseren. Ingenting sendes noe sted før du har bekreftet plasseringen og trykket «Importer», og da bare til Internkontroll.
          </Alert>
          {items.length > 0 && (
            <CardTable primary="Fil">
              <Table verticalSpacing="xs">
                <Table.Thead><Table.Tr><Table.Th>Fil</Table.Th><Table.Th>Rapport</Table.Th><Table.Th>Kunde og bygg i rapporten</Table.Th><Table.Th>Innhold</Table.Th><Table.Th /></Table.Tr></Table.Thead>
                <Table.Tbody>
                  {items.map((it) => {
                    const r = it.rep;
                    return [
                      <Table.Tr key={it.key}>
                        <Table.Td style={{ wordBreak: 'break-word' }}>{it.file.name}</Table.Td>
                        <Table.Td>
                          {r ? <Stack gap={0}><Text size="sm">{TEMPLATE[r.template]}{r.controlNo ? ` ${r.controlNo}` : ''}</Text><Text size="xs" c="dimmed">{performedOf(it) ? `Utført ${dmy(performedOf(it))}` : <Text span inherit c="orange.8" fw={600}>Mangler dato</Text>} · {r.pages} sider{r.discipline ? ` · ${disciplineLabel(r.discipline)}` : ''}</Text></Stack> : '–'}
                        </Table.Td>
                        <Table.Td>{r?.customerName ? <Stack gap={0}><Text size="sm">{r.customerName}</Text><Text size="xs" c="dimmed">{r.buildingName}</Text></Stack> : '–'}</Table.Td>
                        <Table.Td>
                          {it.error ? <Text size="sm" c="red">{it.error}</Text> : it.done ? <Text size="sm" c={it.done.startsWith('Importert') ? 'green' : 'dimmed'}>{it.done}</Text> : r ? (
                            <Stack gap={4}>
                              <Group gap={4}>
                                <Badge variant="light" color="orange">{count(r, 'avvik')} avvik</Badge>
                                {count(r, 'anbefaling') > 0 && <Badge variant="light" color="teal">{count(r, 'anbefaling')} anbefalinger</Badge>}
                                {count(r, 'observasjon') > 0 && <Badge variant="light" color="blue">{count(r, 'observasjon')} observasjoner</Badge>}
                                <Badge variant="light" color="gray">{r.findings.filter((f) => f.status === 'utbedret').length} utbedret</Badge>
                                {it.atts.length > 0 && <Badge variant="light" color="indigo">{it.atts.length} vedlegg</Badge>}
                                {r.findings.some((f) => f.images.length) && <Badge variant="light" color="grape">{r.findings.reduce((s, f) => s + f.images.length, 0)} bilder</Badge>}
                              </Group>
                              {r.warnings.filter((w) => !w.startsWith('Side')).map((w) => <Text key={w} size="xs" c="orange">{w}</Text>)}
                              {r.findings.length > 0 && <Button size="compact-xs" variant="subtle" w="fit-content" onClick={() => patch(it.key, { open: !it.open })}>{it.open ? 'Skjul punktene' : 'Vis punktene'}</Button>}
                            </Stack>
                          ) : null}
                        </Table.Td>
                        <Table.Td>
                          {!it.done && <Button size="compact-sm" variant="subtle" color="gray" aria-label="Fjern" onClick={() => setItems((xs) => xs.filter((x) => x.key !== it.key))}><IconTrash size={16} /></Button>}
                        </Table.Td>
                      </Table.Tr>,
                      it.open && r ? (
                        <Table.Tr key={it.key + '-p'}>
                          <Table.Td colSpan={5}>
                            <Table fz="xs" withRowBorders={false}>
                              <Table.Tbody>
                                {r.findings.map((f) => (
                                  <Table.Tr key={f.kind + f.id}>
                                    <Table.Td w={50}>{f.id}</Table.Td>
                                    <Table.Td w={150}>{categoryInfo(gradeFields(f)).label}</Table.Td>
                                    <Table.Td>{f.description || '–'}{f.location ? <Text span c="dimmed" fz="xs"> · {f.location}</Text> : null}</Table.Td>
                                    <Table.Td w={90}>{statusLabel(f.status === 'utbedret' ? 'utbedret' : 'apen')}</Table.Td>
                                  </Table.Tr>
                                ))}
                              </Table.Tbody>
                            </Table>
                          </Table.Td>
                        </Table.Tr>
                      ) : null,
                    ];
                  })}
                </Table.Tbody>
              </Table>
            </CardTable>
          )}
          {reading && <Group gap="xs"><Loader size="xs" /><Text size="sm" c="dimmed">Leser PDF …</Text></Group>}
          {items.length > 0 && (
            <Group justify="space-between" wrap="wrap">
              <Group gap="lg">
                <Checkbox label="Ta med utbedrede avvik (som utbedret)" checked={withClosed} onChange={(e) => setWithClosed(e.currentTarget.checked)} />
                <Checkbox label="Legg ved PDF-en på kontrollen" checked={attachPdf} onChange={(e) => setAttachPdf(e.currentTarget.checked)} />
              </Group>
              <Button onClick={openConfirm} disabled={!importable.length || loadingRefs}>
                {importable.length ? `Gå videre med ${importable.length === 1 ? '1 rapport' : `${importable.length} rapporter`}` : 'Ingen rapporter å importere'}
              </Button>
            </Group>
          )}
        </Stack>
      </Card>
      </DropFiles>
      {plan && (
        <ConfirmModal items={importable} plan={plan} setPlan={setPlan} forms={forms} setForms={setForms} busy={busy} onDate={(key, date) => patch(key, { date })} onImport={runImport} onClose={() => !busy && setPlan(null)}
          customers={(customers.data ?? []).map((c) => ({ id: c.id, name: c.name }))} buildings={buildings.data ?? []} installations={installations.data ?? []} />
      )}
    </>
  );
}

/** Bekreft plassering per rapport, og hva som blir opprettet nytt. */
function ConfirmModal({ items, plan, setPlan, forms, setForms, busy, onDate, onImport, onClose, customers, buildings, installations }: {
  items: Item[]; plan: Record<string, Placement>; setPlan: (p: Record<string, Placement>) => void; busy: boolean;
  forms: Record<string, PlannedForm[]>; setForms: (f: Record<string, PlannedForm[]>) => void;
  onDate: (key: string, date: string | null) => void; onImport: () => void; onClose: () => void;
  customers: { id: string; name: string }[]; buildings: BuildingRef[]; installations: InstallationRef[];
}) {
  const set = (key: string, p: Partial<Placement>) => setPlan({ ...plan, [key]: { ...plan[key], ...p, confirmed: 'confirmed' in p ? !!p.confirmed : false } });
  const custOpts = useMemo(() => [{ value: NEW, label: '+ Ny kunde' }, ...customers.map((c) => ({ value: c.id, label: c.name })).sort((a, b) => a.label.localeCompare(b.label, 'nb'))], [customers]);
  const list = items.map((it) => ({ it, pl: plan[it.key] }));
  const uniq = (xs: string[]) => [...new Set(xs)];
  const newCustomers = uniq(list.filter((x) => !x.pl.customerId).map((x) => x.pl.customerName.trim()));
  const newBuildings = uniq(list.filter((x) => !x.pl.buildingId).map((x) => `${x.pl.customerName.trim()} › ${x.pl.buildingName.trim()}`));
  const newInst = uniq(list.filter((x) => !x.pl.installationId).map((x) => `${x.pl.buildingName.trim()} › ${x.pl.installationName.trim() || disciplineLabel(x.pl.discipline)}`));
  const noDate = list.filter((x) => !performedOf(x.it)).length;
  const allOk = noDate === 0 && list.every((x) => x.pl.confirmed && x.pl.customerName.trim() && x.pl.buildingName.trim());

  return (
    <Modal opened onClose={onClose} title="Bekreft import" size="xl">
      <Stack>
        {(newCustomers.length > 0 || newBuildings.length > 0 || newInst.length > 0) ? (
          <Alert color="orange" p="xs" title="Dette blir opprettet nytt">
            <Stack gap={2}>
              {newCustomers.length > 0 && <Text size="sm"><b>Kunder:</b> {newCustomers.join(', ')}</Text>}
              {newBuildings.length > 0 && <Text size="sm"><b>Bygg:</b> {newBuildings.join(', ')}</Text>}
              {newInst.length > 0 && <Text size="sm"><b>Anlegg:</b> {newInst.join(', ')}</Text>}
              <Text size="xs" c="dimmed">Sjekk at navnene står riktig. Du kan endre dem eller velge en eksisterende kunde/bygg i stedet.</Text>
            </Stack>
          </Alert>
        ) : <Text size="sm" c="dimmed">Alle rapportene passer til kunder, bygg og anlegg som finnes fra før.</Text>}
        {list.map(({ it, pl }) => {
          const r = it.rep!;
          const bOpts = [{ value: NEW, label: '+ Nytt bygg' }, ...(pl.customerId ? buildings.filter((b) => b.customer_id === pl.customerId).map((b) => ({ value: b.id, label: b.name + (b.address && b.address !== b.name ? ` (${b.address})` : '') })) : [])];
          const iOpts = [{ value: NEW, label: '+ Nytt anlegg' }, ...(pl.buildingId ? installations.filter((i) => i.building_id === pl.buildingId).map((i) => ({ value: i.id, label: `${i.name} (${disciplineLabel(i.discipline)})` })) : [])];
          return (
            <Card key={it.key} withBorder padding="sm" style={{ borderColor: pl.confirmed ? 'var(--mantine-color-green-5)' : undefined }}>
              <Stack gap="xs">
                <Group justify="space-between" wrap="wrap" gap="xs">
                  <Text fw={600} size="sm" style={{ wordBreak: 'break-word' }}>{it.file.name}</Text>
                  <Text size="xs" c="dimmed">{TEMPLATE[r.template]}{r.controlNo ? ` ${r.controlNo}` : ''} · {performedOf(it) ? `utført ${dmy(performedOf(it))}` : 'mangler dato'} · {r.findings.length} punkter · {r.findings.reduce((s, f) => s + f.images.length, 0)} bilder</Text>
                </Group>
                <Text size="xs" c="dimmed">I rapporten: {r.customerName ?? '–'} › {r.buildingName ?? '–'}</Text>
                {!r.performed && (
                  <Alert color="orange" p="xs" title="Fant ikke datoen kontrollen ble utført">
                    <DateInput label="Utført dato" required valueFormat="DD.MM.YYYY" placeholder="DD.MM.ÅÅÅÅ" maxDate={new Date()} maw={240} disabled={busy}
                      description="Se i PDF-en. Datoen brukes som kontrolldato." aria-label={`Utført dato for ${it.file.name}`}
                      value={it.date ? dayjs(it.date).toDate() : null} onChange={(d) => onDate(it.key, d ? dayjs(d).format('YYYY-MM-DD') : null)} />
                  </Alert>
                )}
                <SimpleGrid cols={{ base: 1, sm: 3 }} spacing="xs">
                  <Stack gap={4}>
                    <Select label="Kunde" data={custOpts} searchable value={pl.customerId ?? NEW} allowDeselect={false} aria-label={`Kunde for ${it.file.name}`}
                      onChange={(v) => {
                        const id = v === NEW ? null : v;
                        const s = suggestPlacement({ ...r, customerName: id ? customers.find((c) => c.id === id)!.name : r.customerName }, customers, buildings, installations, pl.discipline);
                        set(it.key, id ? { ...s, discipline: pl.discipline } : { customerId: null, customerName: r.customerName ?? '', buildingId: null, buildingName: r.buildingName ?? '', installationId: null, installationName: '' });
                      }} />
                    {!pl.customerId && <TextInput size="xs" label="Navn på ny kunde" value={pl.customerName} onChange={(e) => set(it.key, { customerName: e.currentTarget.value })} error={!pl.customerName.trim() ? 'Må fylles ut' : undefined} />}
                  </Stack>
                  <Stack gap={4}>
                    <Select label="Bygg" data={bOpts} searchable value={pl.buildingId ?? NEW} allowDeselect={false} aria-label={`Bygg for ${it.file.name}`}
                      onChange={(v) => {
                        const id = v === NEW ? null : v;
                        const inst = id ? installations.filter((i) => i.building_id === id && i.discipline === pl.discipline) : [];
                        set(it.key, { buildingId: id, buildingName: id ? buildings.find((b) => b.id === id)!.name : r.buildingName ?? '', installationId: inst[0]?.id ?? null, installationName: inst[0]?.name ?? '' });
                      }} />
                    {!pl.buildingId && <TextInput size="xs" label="Navn på nytt bygg" value={pl.buildingName} onChange={(e) => set(it.key, { buildingName: e.currentTarget.value })} error={!pl.buildingName.trim() ? 'Må fylles ut' : undefined} />}
                  </Stack>
                  <Stack gap={4}>
                    <Select label="Anlegg" data={iOpts} searchable value={pl.installationId ?? NEW} allowDeselect={false} aria-label={`Anlegg for ${it.file.name}`}
                      onChange={(v) => { const i = installations.find((x) => x.id === v); set(it.key, { installationId: i?.id ?? null, installationName: i?.name ?? '', discipline: i?.discipline ?? pl.discipline }); }} />
                    {!pl.installationId && (
                      <Group gap={4} grow>
                        <Select size="xs" label="Fag" data={DISCIPLINES.map((d) => ({ value: d.value, label: d.label }))} value={pl.discipline} allowDeselect={false} onChange={(v) => v && set(it.key, { discipline: v })} />
                        <TextInput size="xs" label="Navn" placeholder={disciplineLabel(pl.discipline)} value={pl.installationName} onChange={(e) => set(it.key, { installationName: e.currentTarget.value })} />
                      </Group>
                    )}
                  </Stack>
                </SimpleGrid>
                <NorikFormsPreview forms={forms[it.key] ?? []} onChange={(f) => setForms({ ...forms, [it.key]: f })} />
                <Checkbox label="Plasseringen er riktig" checked={pl.confirmed} onChange={(e) => set(it.key, { confirmed: e.currentTarget.checked })} />
              </Stack>
            </Card>
          );
        })}
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose} disabled={busy}>Avbryt</Button>
          <Button onClick={onImport} loading={busy} disabled={!allOk}>
            {allOk ? `Importer ${list.length === 1 ? '1 rapport' : `${list.length} rapporter`}` : noDate ? `Fyll inn dato på ${noDate === 1 ? '1 rapport' : `${noDate} rapporter`}` : 'Bekreft plasseringen for hver rapport'}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}
