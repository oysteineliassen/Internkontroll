import {
  ActionIcon, Anchor, Autocomplete, Badge, Button, Card, Checkbox, FileButton, Grid, Group, Menu, Modal, NumberInput, Popover, ScrollArea, SegmentedControl,
  Select, Stack, Table, Text, TextInput, Textarea, Title, Tooltip,
} from '@mantine/core';
import { DatePicker } from '@mantine/dates';
import { modals } from '@mantine/modals';
import dayjs from 'dayjs';
import { IconCalendar, IconCopy, IconFile, IconPaperclip, IconPlus, IconTrash, IconUpload } from '@tabler/icons-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMe } from '../lib/auth';
import { insertRow, softDelete, updateRow } from '../lib/db';
import {
  addFormFromTemplate, asDetectors, columnOrder, copyPreviousForms, displayValue, fieldsOf, filledRows, formKindLabel, hasNewTicks, isFormEmpty, isRowFilled, newRow,
  normalizeFlexDate, rowSummary, statusLabels, templatesFor,
  isThermoTable, rowLocation, isAnswered } from '../lib/forms';
import { uploadDocument, uploadPhoto, useSignedUrls } from '../lib/photos';
import { q } from '../lib/queries';
import { supabase } from '../lib/supabase';
import type {
  Attachment, ChecklistAnswer, Deviation, FormData, FormField, FormRow, FormTemplate, Inspection, InspectionForm, Luminaire, RowStatus,
} from '../lib/types';
import { PhotoGrid, confirmDelete, notifyError, notifyOk } from './Ui';
import { DetectorListEditor, SHEET_ACCEPT } from './DetectorList';
import { accepts, DropFiles } from './DropFiles';
import { coverage } from '../lib/detectors';
import { PANEL_ACCEPT, PanelImportButton, panelImportTarget, type OtherForm } from './PanelImport';
import { applyImport as applyPanelImport } from '../lib/panelImport/apply';
import { columnSuggestions, copyRowValues, isLuminaireTable, recordUsage, valuesFromLuminaire } from '../lib/luminaires';
import { LuminairePicker } from './LuminairePicker';

// ============================================================================ felles

export const useFormTemplates = () =>
  useQuery({
    queryKey: ['form_templates'],
    queryFn: () => q<FormTemplate[]>(supabase.from('form_templates').select('*').is('deleted_at', null).order('sort_order').order('name')),
  });

export function FieldInput({ field, value, onChange, compact, suggestions }: {
  field: FormField; value: string | undefined; onChange: (v: string) => void; compact?: boolean;
  /** Forslag mens man skriver (f.eks. verdier som allerede står i listen) */
  suggestions?: string[];
}) {
  const label = compact ? undefined : field.label + (field.unit ? ` (${field.unit})` : '');
  const size = compact ? 'xs' : 'sm';
  switch (field.type) {
    case 'heading':
      return compact ? null : <Text fw={700} size="sm" mt={6} pb={2} style={{ borderBottom: '1px solid var(--mantine-color-default-border)' }}>{field.label}</Text>;
    case 'textarea':
      return compact
        ? <TextInput size={size} value={value ?? ''} onChange={(e) => onChange(e.currentTarget.value)} />
        : <Textarea label={label} autosize minRows={2} value={value ?? ''} onChange={(e) => onChange(e.currentTarget.value)} />;
    case 'number':
      return <NumberInput size={size} label={label} decimalSeparator="," hideControls value={value ?? ''} onChange={(v) => onChange(v === '' ? '' : String(v))} />;
    case 'date':
      return <FlexDateInput size={size} label={label} field={field} value={value} onChange={onChange} />;
    case 'select':
      return <Select size={size} label={label} data={field.options ?? []} value={value || null} clearable searchable
        onChange={(v) => onChange(v ?? '')} comboboxProps={{ withinPortal: true }} />;
    case 'yesno':
      return <Select size={size} label={label} data={[{ value: 'ja', label: 'Ja' }, { value: 'nei', label: 'Nei' }]} value={value || null} clearable
        onChange={(v) => onChange(v ?? '')} comboboxProps={{ withinPortal: true }} />;
    default:
      return suggestions?.length
        ? <Autocomplete size={size} label={label} value={value ?? ''} onChange={onChange} data={suggestions} comboboxProps={{ withinPortal: true }} />
        : <TextInput size={size} label={label} value={value ?? ''} onChange={(e) => onChange(e.currentTarget.value)} />;
  }
}

/** Dato som kan skrives fritt (år, måned og år, eller full dato) eller velges i kalender. */
function FlexDateInput({ size, label, field, value, onChange }: { size: 'xs' | 'sm'; label?: string; field: FormField; value: string | undefined; onChange: (v: string) => void }) {
  const shown = displayValue(field, value ?? '');
  const [text, setText] = useState(shown);
  const [open, setOpen] = useState(false);
  useEffect(() => { setText(shown); }, [shown]);
  const commit = (raw: string) => { const v = normalizeFlexDate(raw); setText(displayValue(field, v)); if (v !== (value ?? '')) onChange(v); };
  const iso = value && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null;
  // Kalenderen åpner på datoen, eller måneden/året som står i feltet
  const mm = value?.match(/^(\d{2})\.(\d{4})$/);
  const start = iso ? dayjs(iso).toDate() : mm ? new Date(Number(mm[2]), Number(mm[1]) - 1, 1) : value && /^\d{4}$/.test(value) ? new Date(Number(value), 0, 1) : undefined;
  return (
    <TextInput size={size} label={label} placeholder="åååå, mm.åååå eller dd.mm.åååå" value={text}
      onChange={(e) => setText(e.currentTarget.value)} onBlur={(e) => commit(e.currentTarget.value)}
      onKeyDown={(e) => { if (e.key === 'Enter') commit(e.currentTarget.value); }}
      rightSection={
        <Popover opened={open} onChange={setOpen} position="bottom-end" withinPortal shadow="md">
          <Popover.Target>
            <ActionIcon variant="subtle" color="gray" size="sm" aria-label="Velg dato i kalender" onClick={() => setOpen((o) => !o)}><IconCalendar size={16} /></ActionIcon>
          </Popover.Target>
          <Popover.Dropdown>
            <DatePicker locale="nb" defaultDate={start} value={iso ? dayjs(iso).toDate() : null}
              onChange={(d) => { if (d) { const v = dayjs(d).format('YYYY-MM-DD'); onChange(v); setText(displayValue(field, v)); } setOpen(false); }} />
            <Button size="compact-xs" variant="subtle" mt={4} onClick={() => { const v = dayjs().format('YYYY-MM-DD'); onChange(v); setText(displayValue(field, v)); setOpen(false); }}>I dag</Button>
          </Popover.Dropdown>
        </Popover>
      } />
  );
}


// ============================================================================ utfylling

/** Fyll ut et vedlegg (skjema, tabell eller sjekkliste). Lagres med «Lagre». */
export function FormEditor({ form, inspection, onClose }: { form: InspectionForm | null; inspection: Inspection; onClose: () => void }) {
  const { orgId } = useMe();
  const qc = useQueryClient();
  const nav = useNavigate();
  const [data, setData] = useState<FormData>({});
  const [busy, setBusy] = useState(false);
  // Filer dratt inn i vinduet: sentralfil til «Les inn fra sentralfil», regneark til detektorlisten
  const [panelFile, setPanelFile] = useState<File | null>(null);
  const [sheetFile, setSheetFile] = useState<File | null>(null);
  useEffect(() => { if (form) setData(structuredClone(form.data ?? {})); }, [form]);

  const rowPhotos = useQuery({
    queryKey: ['form_photos', form?.id],
    enabled: !!form && form.kind === 'table',
    queryFn: () => q<Attachment[]>(supabase.from('attachments').select('*').eq('inspection_form_id', form!.id).is('deleted_at', null).order('created_at')),
  });
  const [photoRow, setPhotoRow] = useState<FormRow | null>(null);
  const [pickRow, setPickRow] = useState<string | null>(null);
  const luminaires = useQuery({
    queryKey: ['luminaires'],
    enabled: !!form && form.kind === 'table' && isLuminaireTable(fieldsOf(form.kind, form.definition)),
    queryFn: () => q<Luminaire[]>(supabase.from('luminaires').select('*').is('deleted_at', null).order('produsent').order('modell')),
  });
  const siblings = useQuery({
    queryKey: ['inspection_forms', inspection.id],
    queryFn: () => q<InspectionForm[]>(supabase.from('inspection_forms').select('*').eq('inspection_id', inspection.id).is('deleted_at', null).order('sort_order').order('created_at')),
  });
  const linked = useQuery({
    queryKey: ['deviations', 'form', form?.id],
    enabled: !!form && form.kind === 'table',
    queryFn: () => q<Deviation[]>(supabase.from('deviations').select('*').eq('form_id', form!.id).is('deleted_at', null)),
  });
  if (!form) return null;
  const dirty = JSON.stringify(data) !== JSON.stringify(form.data ?? {});
  const fields = fieldsOf(form.kind, form.definition);
  const cols = columnOrder(form.definition, fields);
  const hasPreset = !!form.definition.preset_keys?.length;
  const labels = statusLabels(form.definition);
  const statusOptions = (['ok', 'avvik', 'ia'] as const).map((value) => ({ value, label: labels[value] }));
  // Nødlysliste: armaturregister, «+1 lik» og forslag fra listen
  const lumTable = form.kind === 'table' && isLuminaireTable(fields);
  const suggest: Record<string, string[]> = form.kind === 'table'
    ? Object.fromEntries(fields.filter((f) => f.type === 'text' && f.key !== 'nr').map((f) => [f.key, columnSuggestions(data.rows ?? [], f.key)]))
    : {};
  const addCopy = (r: FormRow) => {
    recordUsage(r.values.armatur_id);
    setData((d) => {
      const rows = d.rows ?? [];
      const at = rows.findIndex((x) => x.id === r.id);
      const copy: FormRow = { ...newRow(), values: copyRowValues(r) };
      return { ...d, rows: [...rows.slice(0, at + 1), copy, ...rows.slice(at + 1)] };
    });
  };

  async function save(next = data, close = true) {
    setBusy(true);
    try {
      await updateRow('inspection_forms', form!.id, { data: next });
      qc.invalidateQueries({ queryKey: ['inspection_forms', inspection.id] });
      // Planlagt kontroll starter når noe krysses av i vedlegget
      if (inspection.status === 'planlagt' && hasNewTicks(form!.data, next)) {
        await updateRow('inspections', inspection.id, { status: 'utkast', started_at: new Date().toISOString() });
        qc.invalidateQueries({ queryKey: ['inspection', inspection.id] }); qc.invalidateQueries({ queryKey: ['inspections'] });
        notifyOk('Kontrollen er startet');
      }
      if (close) { notifyOk('Vedlegget er lagret'); onClose(); }
    } catch (e) { notifyError(e); throw e; } finally { setBusy(false); }
  }

  /** Avvik fra en rad: lagre raden som «Avvik», opprett avviket og åpne det. */
  async function deviationFromRow(row: FormRow) {
    const rows = (data.rows ?? []).map((r) => (r.id === row.id ? { ...r, status: 'avvik' as RowStatus } : r));
    const next = { ...data, rows };
    try {
      await save(next, false);
      const desc = fields.map((f) => [f.label, displayValue(f, row.values[f.key])]).filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`).join('\n');
      const dev = await insertRow<Deviation>('deviations', orgId, {
        installation_id: inspection.installation_id, inspection_id: inspection.id, form_id: form!.id, form_row_id: row.id,
        title: `${form!.title}: ${rowSummary(fields, row)}`, description: desc || null, location: rowLocation(fields, row), kind: 'avvik', severity: null, status: 'apen',
      });
      qc.invalidateQueries({ queryKey: ['deviations'] });
      onClose();
      nav(`/avvik/${dev.id}`);
    } catch (e) { notifyError(e); }
  }

  function offerDeviation(row: FormRow) {
    modals.openConfirmModal({
      title: 'Opprette avvik?',
      children: <Text size="sm">Raden «{rowSummary(fields, row)}» er satt til «{labels.avvik}». Vil du opprette et avvik for den nå? Vedlegget lagres først.</Text>,
      labels: { confirm: 'Opprett avvik', cancel: 'Ikke nå' },
      confirmProps: { color: 'red' },
      onConfirm: () => { void deviationFromRow(row); },
    });
  }

  const setValue = (k: string, v: string) => setData((d) => ({ ...d, values: { ...(d.values ?? {}), [k]: v } }));
  // Innlesing fra sentralfil (Beta): fyller vedlegget, brukeren lagrer selv etterpå
  const importTarget = panelImportTarget(form.kind, fields);
  // Andre vedlegg på samme kontroll som samme sentralfil kan fylle (lagres med en gang)
  const otherForms: OtherForm[] = (siblings.data ?? []).filter((f) => f.id !== form.id).flatMap((f) => {
    const ff = fieldsOf(f.kind, f.definition);
    const t = panelImportTarget(f.kind, ff);
    return t ? [{ id: f.id, title: f.title, target: t, fields: ff, data: f.data ?? {} }] : [];
  });
  async function applyOthers(items: { id: string; data: FormData; count: number; title: string }[]) {
    for (const it of items) await updateRow('inspection_forms', it.id, { data: it.data });
    qc.invalidateQueries({ queryKey: ['inspection_forms', inspection.id] });
    notifyOk(`Lagret i ${items.map((i) => `«${i.title}» (${i.count})`).join(', ')}`);
  }
  function applyImport(rows: Record<string, string>[]) {
    if (!importTarget) return;
    setData((d) => applyPanelImport(importTarget, d, rows));
    notifyOk(`Fylt inn fra sentralfil (${rows.length}). Se over og trykk «Lagre».`);
  }
  const setRow = (id: string, patch: Partial<FormRow>) =>
    setData((d) => ({ ...d, rows: (d.rows ?? []).map((r) => (r.id === id ? { ...r, ...patch } : r)) }));
  const setAnswer = (k: string, patch: Partial<ChecklistAnswer>) =>
    setData((d) => ({ ...d, answers: { ...(d.answers ?? {}), [k]: { answer: null, comment: '', ...(d.answers?.[k] ?? {}), ...patch } } }));

  return (
    <Modal opened onClose={() => (dirty ? confirmLeave(onClose) : onClose())} size={form.kind === 'table' ? '100%' : 'xl'}
      styles={{ title: { flex: 1 } }}
      title={<Group gap="xs" wrap="nowrap"><Text fw={600}>{form.title}</Text><Badge variant="light">{formKindLabel(form.kind)}</Badge>
        {/* Lagre øverst også: toppen av vinduet står fast mens man blar i lange lister */}
        <Button size="xs" ml="auto" mr="sm" loading={busy} disabled={!dirty} onClick={() => save(data, false).then(() => notifyOk('Lagret')).catch(() => undefined)}>Lagre</Button></Group>}>
      <DropFiles disabled={!importTarget && form.kind !== 'detectors'} multiple={false}
        accept={[importTarget ? PANEL_ACCEPT : '', form.kind === 'detectors' ? SHEET_ACCEPT : ''].filter(Boolean).join(',')}
        label={form.kind === 'detectors' ? 'Slipp sentralfil eller regneark her' : 'Slipp sentralfilen her'}
        onRejected={(f) => notifyError(new Error(`Kan ikke lese «${f[0].name}» her`))}
        onFiles={([f]) => { if (form.kind === 'detectors' && accepts(f, SHEET_ACCEPT)) setSheetFile(f); else setPanelFile(f); }}>
      {importTarget && (
        <PanelImportButton target={importTarget} fields={fields} current={data.values} onApply={applyImport} others={otherForms} onApplyOthers={applyOthers} file={panelFile} />
      )}
      {form.kind === 'fields' && (
        <Grid>
          {fields.map((f) => (
            <Grid.Col key={f.key} span={{ base: 12, sm: f.type === 'textarea' || f.type === 'heading' ? 12 : 6 }}>
              <FieldInput field={f} value={data.values?.[f.key]} onChange={(v) => setValue(f.key, v)} />
            </Grid.Col>
          ))}
        </Grid>
      )}

      {form.kind === 'detectors' && (
        <DetectorListEditor title={form.title} columns={fields} data={asDetectors(data)} onChange={(d) => setData(d as unknown as FormData)} file={sheetFile} />
      )}

      {form.kind === 'table' && (
        <Stack gap="xs">
          <ScrollArea type="auto">
            <Table withTableBorder withColumnBorders style={{ minWidth: 160 + fields.length * 130 }}>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th w={36}>#</Table.Th>
                  {cols.map((f) => (f === '__status'
                    ? <Table.Th key="__status" w={130}>{form.definition.status_label ?? 'Status'}</Table.Th>
                    : <Table.Th key={f.key} style={{ minWidth: f.type === 'textarea' ? 200 : 120 }}>{f.label}{f.unit ? ` (${f.unit})` : ''}</Table.Th>))}
                  <Table.Th w={200} />
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {(data.rows ?? []).map((r, i) => {
                  const dev = linked.data?.find((x) => x.form_row_id === r.id);
                  return (
                    <Table.Tr key={r.id} style={hasPreset && !isRowFilled(form.definition, r) ? { background: 'var(--mantine-color-gray-0)' } : undefined}>
                      <Table.Td><Text size="xs" c="dimmed">{i + 1}</Text></Table.Td>
                      {cols.map((f) => (f === '__status'
                        ? (
                          <Table.Td key="__status" p={4}>
                            <Select size="xs" data={statusOptions} value={r.status} clearable placeholder="–" aria-label={form.definition.status_label ?? 'Status'}
                              onChange={(v) => {
                                const status = (v as RowStatus) ?? null;
                                setRow(r.id, { status });
                                // «Feil»/«Avvik» på en rad uten avvik: tilby å opprette avvik med en gang
                                if (status === 'avvik' && !dev) offerDeviation({ ...r, status });
                              }} comboboxProps={{ withinPortal: true }} />
                          </Table.Td>
                        )
                        : (
                          <Table.Td key={f.key} p={4}>
                            <FieldInput compact field={f} value={r.values[f.key]} suggestions={suggest[f.key]}
                              onChange={(v) => setRow(r.id, { values: { ...r.values, [f.key]: v } })} />
                          </Table.Td>
                        )))}
                      <Table.Td p={4}>
                        <Group gap={4} wrap="nowrap">
                          {lumTable && (
                            <>
                              <Tooltip label="Velg armatur fra registeret">
                                <Button size="compact-xs" variant="light" onClick={() => setPickRow(r.id)}>Armatur</Button>
                              </Tooltip>
                              <Tooltip label="Ny rad lik denne, med neste nummer">
                                <Button size="compact-xs" variant="subtle" onClick={() => addCopy(r)}>+1 lik</Button>
                              </Tooltip>
                            </>
                          )}
                          {dev
                            ? <Anchor size="xs" onClick={() => { onClose(); nav(`/avvik/${dev.id}`); }}>Avvik {dev.number ?? 'ny'}</Anchor>
                            : <Button size="compact-xs" variant="light" color="red" onClick={() => deviationFromRow(r)}>Avvik</Button>}
                          <Tooltip label="Bilder (foto/IR)">
                            <Button size="compact-xs" variant="subtle" onClick={() => setPhotoRow(r)}>
                              Bilder{(rowPhotos.data ?? []).filter((p) => p.form_row_id === r.id).length ? ` (${(rowPhotos.data ?? []).filter((p) => p.form_row_id === r.id).length})` : ''}
                            </Button>
                          </Tooltip>
                          <Tooltip label="Slett rad">
                            <ActionIcon size="sm" variant="subtle" color="red" disabled={!!dev}
                              onClick={() => setData((d) => ({ ...d, rows: (d.rows ?? []).filter((x) => x.id !== r.id) }))}><IconTrash size={14} /></ActionIcon>
                          </Tooltip>
                        </Group>
                      </Table.Td>
                    </Table.Tr>
                  );
                })}
              </Table.Tbody>
            </Table>
          </ScrollArea>
          <Group>
            <Button size="xs" variant="light" leftSection={<IconPlus size={14} />} onClick={() => setData((d) => ({ ...d, rows: [...(d.rows ?? []), newRow()] }))}>Ny rad</Button>
            <Button size="xs" variant="subtle" onClick={() => setData((d) => ({ ...d, rows: [...(d.rows ?? []), ...Array.from({ length: 10 }, newRow)] }))}>+10 rader</Button>
            <Text size="xs" c="dimmed">
              {hasPreset
                ? `${filledRows(form.definition, data.rows).length} av ${(data.rows ?? []).length} rader fylt ut · rader som ikke fylles ut, regnes som ikke relevante og kommer ikke med i rapporten`
                : `${(data.rows ?? []).length} rader · «Avvik» lagrer vedlegget og oppretter et avvik knyttet til raden`}
            </Text>
          </Group>
        </Stack>
      )}

      {form.kind === 'checklist' && (
        <Table.ScrollContainer minWidth={480}><Table>
          <Table.Thead><Table.Tr><Table.Th>Sjekkpunkt</Table.Th><Table.Th w={130}>Svar</Table.Th><Table.Th w={260}>Kommentar</Table.Th></Table.Tr></Table.Thead>
          <Table.Tbody>
            {(form.definition.items ?? []).map((it) => {
              const a = data.answers?.[it.key];
              return (
                <Table.Tr key={it.key}>
                  <Table.Td><Text size="sm">{it.text}</Text></Table.Td>
                  {it.type !== 'text' && <Table.Td>
                    <SegmentedControl size="xs" value={a?.answer ?? ''} onChange={(v) => setAnswer(it.key, { answer: (v || null) as ChecklistAnswer['answer'] })}
                      data={[{ value: 'ja', label: 'Ja' }, { value: 'nei', label: 'Nei' }, { value: '', label: '–' }]} />
                  </Table.Td>}
                  <Table.Td colSpan={it.type === 'text' ? 2 : 1}><TextInput size="xs" aria-label={it.type === 'text' ? it.text : `Kommentar til ${it.text}`} value={a?.comment ?? ''} onChange={(e) => setAnswer(it.key, { comment: e.currentTarget.value })} /></Table.Td>
                </Table.Tr>
              );
            })}
          </Table.Tbody>
        </Table></Table.ScrollContainer>
      )}

      <LuminairePicker opened={!!pickRow} items={luminaires.data ?? []} onClose={() => setPickRow(null)} onPick={(l) => {
        recordUsage(l.id);
        const id = pickRow!;
        setData((d) => ({ ...d, rows: (d.rows ?? []).map((x) => (x.id === id ? { ...x, values: valuesFromLuminaire(l, fields, x.values) } : x)) }));
        setPickRow(null);
      }} />
      {photoRow && (
        <Modal opened onClose={() => setPhotoRow(null)} title={`Bilder – ${rowSummary(fields, photoRow)}`} size="lg">
          <Stack>
            {(['ir', 'foto'] as const).map((kind) => {
              const list = (rowPhotos.data ?? []).filter((p) => p.form_row_id === photoRow.id && p.kind === kind);
              // IR-bilder bare i termografitabeller (eldre IR-bilder vises fortsatt)
              if (kind === 'ir' && !isThermoTable(fields) && !list.length) return null;
              return (
                <div key={kind}>
                  <Group justify="space-between" mb={4}>
                    <Text fw={600} size="sm">{kind === 'ir' ? 'IR-bilder' : 'Foto'}</Text>
                    <FileButton accept="image/*" multiple onChange={async (files) => {
                      try {
                        for (const file of files) await uploadPhoto(orgId, { table: 'inspection_forms', id: form.id, rowId: photoRow.id }, file, kind);
                        qc.invalidateQueries({ queryKey: ['form_photos', form.id] });
                      } catch (e) { notifyError(e); }
                    }}>
                      {(props) => <Button {...props} size="xs" variant="light" leftSection={<IconUpload size={14} />}>Last opp</Button>}
                    </FileButton>
                  </Group>
                  <PhotoGrid photos={list} empty={kind === 'ir' ? 'Ingen IR-bilder' : 'Ingen foto'} onMarked={() => qc.invalidateQueries({ queryKey: ['form_photos', form.id] })} />
                </div>
              );
            })}
          </Stack>
        </Modal>
      )}
      </DropFiles>
      <Group justify="flex-end" mt="md">
        <Button variant="default" onClick={() => (dirty ? confirmLeave(onClose) : onClose())}>Lukk</Button>
        <Button loading={busy} disabled={!dirty} onClick={() => save().catch(() => undefined)}>Lagre</Button>
      </Group>
    </Modal>
  );
}

function confirmLeave(onClose: () => void) {
  if (window.confirm('Du har endringer som ikke er lagret. Lukke uten å lagre?')) onClose();
}

// ============================================================================ seksjon på kontrollsiden

const summaryOf = (f: InspectionForm) => {
  if (isFormEmpty(f)) return 'Ikke utfylt';
  if (f.kind === 'fields') return `${Object.values(f.data.values ?? {}).filter((v) => v && String(v).trim()).length} av ${fieldsOf(f.kind, f.definition).length} felt utfylt`;
  if (f.kind === 'detectors') {
    const c = coverage(asDetectors(f.data));
    return `Manuelle ${c.manual.tested}/${c.manual.need} · detektorer ${c.detectors.tested}/${c.detectors.need} testet (av ${c.detectors.total})`;
  }
  if (f.kind === 'table') {
    const rows = filledRows(f.definition, f.data.rows);
    const av = rows.filter((r) => r.status === 'avvik').length;
    return `${rows.length} rader${av ? ` · ${av} med ${statusLabels(f.definition).avvik.toLowerCase()}` : ''}`;
  }
  const items = f.definition.items ?? [];
  return `${items.filter((it) => isAnswered(it, f.data)).length} av ${items.length} besvart`;
};

/** «Vedlegg» på kontrollsiden: utfylte skjemaer/lister + opplastede filer. */
export function InspectionForms({ inspection, discipline }: { inspection: Inspection; discipline: string }) {
  const { orgId } = useMe();
  const qc = useQueryClient();
  const templates = useFormTemplates();
  const [open, setOpen] = useState<InspectionForm | null>(null);
  const forms = useQuery({
    queryKey: ['inspection_forms', inspection.id],
    queryFn: () => q<InspectionForm[]>(supabase.from('inspection_forms').select('*').eq('inspection_id', inspection.id).is('deleted_at', null).order('sort_order').order('created_at')),
  });
  const docs = useQuery({
    queryKey: ['inspection_docs', inspection.id],
    queryFn: () => q<Attachment[]>(supabase.from('attachments').select('*').eq('inspection_id', inspection.id).eq('kind', 'dokument').is('deleted_at', null).order('created_at')),
  });
  const urls = useSignedUrls(docs.data);
  const refresh = () => { qc.invalidateQueries({ queryKey: ['inspection_forms', inspection.id] }); qc.invalidateQueries({ queryKey: ['inspection_docs', inspection.id] }); };
  const available = useMemo(() => templatesFor(templates.data ?? [], discipline), [templates.data, discipline]);
  const maxOrder = Math.max(0, ...(forms.data ?? []).map((f) => f.sort_order));
  const uploadDocs = async (files: File[]) => {
    try {
      for (const f of files) await uploadDocument(orgId, inspection.id, f);
      notifyOk(`${files.length} fil(er) lastet opp`);
      refresh();
    } catch (e) { notifyError(e); }
  };

  return (
    <DropFiles accept="application/pdf,image/*" label="Slipp PDF-er eller bilder her" onFiles={(f) => void uploadDocs(f)} disabled={!!open}
      onRejected={(f) => notifyError(new Error(`Bare PDF og bilder kan lastes opp (${f.map((x) => x.name).join(', ')})`))}>
    <Card withBorder mb="md">
      <Group justify="space-between" mb="xs">
        <div>
          <Title order={4}>Vedlegg</Title>
          <Text size="xs" c="dimmed">Skjemaer og lister som følger kontrollen. Utfylte vedlegg og opplastede PDF-er kommer med i rapporten.</Text>
        </div>
        <Group gap="xs">
          <Menu position="bottom-end" withinPortal>
            <Menu.Target><Button size="xs" leftSection={<IconPlus size={14} />}>Legg til vedlegg</Button></Menu.Target>
            <Menu.Dropdown mah={420} style={{ overflowY: 'auto' }}>
              <Menu.Item leftSection={<IconCopy size={14} />} onClick={async () => {
                try {
                  const n = await copyPreviousForms(orgId, inspection.id, inspection.installation_id);
                  notifyOk(n ? `${n} vedlegg kopiert fra forrige kontroll` : 'Fant ingen tidligere kontroll med vedlegg');
                  refresh();
                } catch (e) { notifyError(e); }
              }}>Kopier fra forrige kontroll</Menu.Item>
              <Menu.Divider />
              {available.map((t) => (
                <Menu.Item key={t.id} onClick={async () => {
                  try { const f = await addFormFromTemplate(orgId, inspection.id, t, maxOrder + 10); refresh(); setOpen(f); } catch (e) { notifyError(e); }
                }}>
                  {t.name} <Text span size="xs" c="dimmed">· {formKindLabel(t.kind)}</Text>
                </Menu.Item>
              ))}
              {available.length === 0 && <Menu.Item disabled>Ingen vedleggsmaler for faget</Menu.Item>}
            </Menu.Dropdown>
          </Menu>
          <FileButton accept="application/pdf,image/*" multiple onChange={uploadDocs}>
            {(props) => <Button {...props} size="xs" variant="light" leftSection={<IconUpload size={14} />}>Last opp fil</Button>}
          </FileButton>
        </Group>
      </Group>

      <Table.ScrollContainer minWidth={600}><Table highlightOnHover>
        <Table.Tbody>
          {(forms.data ?? []).map((f) => (
            <Table.Tr key={f.id}>
              <Table.Td><Anchor onClick={() => setOpen(f)} fw={500}>{f.title}</Anchor></Table.Td>
              <Table.Td w={110}><Badge variant="light" color="gray">{formKindLabel(f.kind)}</Badge></Table.Td>
              <Table.Td>
                <Text size="sm" c={isFormEmpty(f) ? 'dimmed' : undefined}>{summaryOf(f)}</Text>
                {/* Med i PDF-rapporten (detektorlisten er av som standard) – vises når kolonnen finnes (migrasjon 22) */}
                {f.include_in_report !== undefined && (
                  <Checkbox size="xs" mt={4} label="Med i rapporten" checked={f.include_in_report}
                    onChange={async (e) => { try { await updateRow('inspection_forms', f.id, { include_in_report: e.currentTarget.checked }); refresh(); } catch (err) { notifyError(err); } }} />
                )}
              </Table.Td>
              <Table.Td w={90}>
                <Group gap={4} justify="flex-end" wrap="nowrap">
                  <Button size="compact-xs" variant="subtle" onClick={() => setOpen(f)}>Åpne</Button>
                  <ActionIcon size="sm" variant="subtle" color="red" aria-label="Slett vedlegg"
                    onClick={() => confirmDelete(`vedlegget «${f.title}»`, async () => { await softDelete('inspection_forms', f.id); refresh(); })}><IconTrash size={14} /></ActionIcon>
                </Group>
              </Table.Td>
            </Table.Tr>
          ))}
          {(docs.data ?? []).map((d) => (
            <Table.Tr key={d.id}>
              <Table.Td>
                <Group gap={6} wrap="nowrap">
                  {d.mime_type === 'application/pdf' ? <IconFile size={16} /> : <IconPaperclip size={16} />}
                  <Anchor href={urls.data?.[d.storage_path]} target="_blank" rel="noreferrer">{d.caption ?? 'Fil'}</Anchor>
                </Group>
              </Table.Td>
              <Table.Td><Badge variant="light" color="gray">Fil</Badge></Table.Td>
              <Table.Td><Text size="sm" c="dimmed">{d.mime_type === 'application/pdf' ? 'PDF – legges bakerst i rapporten' : 'Bilde – vises i rapporten'}</Text></Table.Td>
              <Table.Td>
                <Group justify="flex-end">
                  <ActionIcon size="sm" variant="subtle" color="red" aria-label="Slett fil"
                    onClick={() => confirmDelete('filen', async () => { await softDelete('attachments', d.id); refresh(); })}><IconTrash size={14} /></ActionIcon>
                </Group>
              </Table.Td>
            </Table.Tr>
          ))}
          {(forms.data ?? []).length === 0 && (docs.data ?? []).length === 0 && (
            <Table.Tr><Table.Td colSpan={4}><Text c="dimmed" size="sm">Ingen vedlegg. Bruk «Legg til vedlegg» eller «Kopier fra forrige kontroll».</Text></Table.Td></Table.Tr>
          )}
        </Table.Tbody>
      </Table></Table.ScrollContainer>
      {open && <FormEditor form={open} inspection={inspection} onClose={() => setOpen(null)} />}
    </Card>
    </DropFiles>
  );
}
