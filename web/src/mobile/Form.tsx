import { ActionIcon, Box, Button, Group, Modal, SegmentedControl, Stack, Text, TextInput } from '@mantine/core';
import { IconAlertCircle, IconArrowDown, IconArrowUp, IconBulb, IconCamera, IconCheck, IconCopy, IconPencil, IconPhoto, IconPlus, IconTrash, IconX } from '@tabler/icons-react';
import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { FieldInput } from '../components/Forms';
import { asDetectors, columnOrder, fieldsOf, formKindLabel, isRowFilled, isThermoTable, newRow, rowSummary, statusLabels } from '../lib/forms';
import { DetectorListEditor } from '../components/DetectorList';
import type { ChecklistAnswer, Deviation, FormData, FormField, FormKind, FormRow, Inspection, InspectionForm, InspectionResult, Luminaire, RowStatus } from '../lib/types';
import { columnSuggestions, copyRowValues, isLuminaireTable, recordUsage, valuesFromLuminaire } from '../lib/luminaires';
import { LuminairePicker } from '../components/LuminairePicker';
import { addPhoto, createDeviationFromRow, deleteForm, deletePhoto, type Local, saveFormData } from '../offline/repo';
import { usePhotos, useRow, useRows, useTable } from './data';
import { InspectionSwitch } from './Switcher';
import { C, DarkHeader, Empty, PhotoStrip, Screen, useFilePicker, useMarkNew } from './ui';
import { notifyError } from './util';

/** Utfylling av vedlegg (skjema, tabell, sjekkliste) – lagres lokalt mens man skriver. */
export function FormPage() {
  const { id = '' } = useParams();
  const nav = useNavigate();
  const form = useRow<Local<InspectionForm>>('inspection_forms', id);
  const inspection = useRow<Local<Inspection>>('inspections', form?.inspection_id);
  const rowDevs = useRows<Local<Deviation>>('deviations', 'form_id', id) ?? [];
  const results = (useRows<Local<InspectionResult>>('inspection_results', 'inspection_id', form?.inspection_id ?? '') ?? [])
    .filter((r) => !r.deleted_at).sort((a, b) => a.sort_order - b.sort_order);
  const [data, setData] = useState<FormData | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [offerRow, setOfferRow] = useState<string | null>(null);
  const [pickRow, setPickRow] = useState<string | null>(null);
  const [arrange, setArrange] = useState(false);
  const [editRow, setEditRow] = useState<string | null>(null);
  // Ny rad i fullskjerm: start øverst
  useEffect(() => { if (editRow) requestAnimationFrame(() => document.querySelector('.mantine-Modal-content')?.scrollTo(0, 0)); }, [editRow]);
  const luminaires = useTable<Luminaire>('luminaires') ?? [];
  const loaded = useRef<string | null>(null);
  useEffect(() => { if (form && loaded.current !== form.id) { loaded.current = form.id; setData(form.data); } }, [form]);
  // Lagre kort tid etter siste endring
  useEffect(() => {
    if (!data || !form || data === form.data) return;
    const t = setTimeout(() => saveFormData(id, data).catch(notifyError), 500);
    return () => clearTimeout(t);
  }, [data]); // eslint-disable-line react-hooks/exhaustive-deps
  // Lagre det siste når siden forlates (f.eks. ved bytte til den andre kontrollen)
  const latest = useRef<{ data: FormData | null; saved: FormData | null }>({ data: null, saved: null });
  latest.current = { data, saved: form?.data ?? null };
  useEffect(() => () => { const l = latest.current; if (l.data && l.data !== l.saved) void saveFormData(id, l.data).catch(notifyError); }, [id]);

  if (form === undefined || (form && !data)) return null;
  if (form === null || !data) return <Screen top={<DarkHeader title="Vedlegg" onBack={() => nav(-1)} />}><Empty>Fant ikke vedlegget</Empty></Screen>;
  const locked = inspection?.status === 'fullfort';
  const fields = fieldsOf(form.kind as FormKind, form.definition);
  const cols = columnOrder(form.definition, fields);
  const labels = statusLabels(form.definition);
  const hasPreset = !!form.definition.preset_keys?.length;
  const offered = (data.rows ?? []).find((r) => r.id === offerRow);
  // Nødlysliste: armaturregister (lokalt på telefonen), «+1 lik» og forslag fra listen
  const lumTable = form.kind === 'table' && isLuminaireTable(fields);
  // Én linje per rad: nødlyslister, og tabeller som har «compact_keys» i malen (f.eks. aspirasjonsdetektorer)
  const compactKeys = form.kind !== 'table' ? null
    : form.definition.compact_keys?.filter((k) => fields.some((f) => f.key === k))
      ?? (lumTable ? ['nr', 'etasje', 'etg', 'omrade', 'plassering', 'lystype'].filter((k) => fields.some((f) => f.key === k))
        .filter((k, _i, a) => !(k === 'omrade' && a.some((x) => x === 'etasje' || x === 'etg'))) : null);
  const compact = !!compactKeys?.length;
  const suggest: Record<string, string[]> = form.kind === 'table'
    ? Object.fromEntries(fields.filter((f) => f.type === 'text' && f.key !== 'nr').map((f) => [f.key, columnSuggestions(data.rows ?? [], f.key)]))
    : {};
  const addCopy = (r: FormRow) => {
    recordUsage(r.values.armatur_id);
    const rows = data.rows ?? [];
    const copy = { ...newRow(), values: copyRowValues(r, rows.map((x) => x.values.nr)) };
    // Kopien legges nederst, med første ledige nummer i serien
    setData((d) => ({ ...d!, rows: [...(d!.rows ?? []), copy] }));
    if (editRow) setEditRow(copy.id);
  };
  const rowBody = (r: FormRow) => (
        <Stack gap={6}>
          {cols.map((f) => (f === '__status'
            ? (
              <Box key="__status">
                {form.definition.status_label && <Text size="sm" fw={500} mb={2}>{form.definition.status_label}</Text>}
                <SegmentedControl size="xs" fullWidth disabled={locked} value={r.status ?? ''} onChange={(v) => {
                  const status = (v || null) as RowStatus;
                  setRow(r.id, { status });
                  if (status === 'avvik' && rowDevs.every((d) => d.form_row_id !== r.id)) setOfferRow(r.id);
                }}
                  data={[{ value: 'ok', label: labels.ok }, { value: 'avvik', label: labels.avvik }, { value: 'ia', label: labels.ia }, { value: '', label: '–' }]} />
              </Box>
            )
            : <Box key={f.key}><FieldInput field={f} value={r.values[f.key]} suggestions={locked ? undefined : suggest[f.key]}
                onChange={(v) => !locked && setRow(r.id, { values: { ...r.values, [f.key]: v } })} /></Box>))}
          {lumTable && !locked && (
            <Group gap={6} grow>
              <Button size="xs" variant="light" leftSection={<IconBulb size={14} />} onClick={() => setPickRow(r.id)}>Velg armatur</Button>
              <Button size="xs" variant="default" leftSection={<IconCopy size={14} />} onClick={() => addCopy(r)}>+1 lik</Button>
            </Group>
          )}
          <RowPhotos formId={id} rowId={r.id} locked={locked} ir={isThermoTable(fields)} />
          {rowDevs.filter((d) => d.form_row_id === r.id).map((d) => (
            <Button key={d.id} size="xs" variant="subtle" color="red" justify="flex-start" leftSection={<IconAlertCircle size={14} />} onClick={() => nav(`/m/avvik/${d.id}`)}>
              Avvik {d.number != null ? `#${d.number}` : '(ny)'}: {d.title}
            </Button>
          ))}
          {!locked && rowDevs.every((d) => d.form_row_id !== r.id) && (
            <Button size="xs" variant="light" color="red" leftSection={<IconAlertCircle size={14} />}
              onClick={() => setOfferRow(r.id)}>
              Opprett avvik fra raden
            </Button>
          )}
        </Stack>
  );
  const setRow = (rowId: string, patch: Partial<NonNullable<FormData['rows']>[number]>) =>
    setData((d) => ({ ...d!, rows: (d!.rows ?? []).map((r) => (r.id === rowId ? { ...r, ...patch } : r)) }));

  return (
    <Screen scrollKey={`vedlegg-${id}`} top={<><DarkHeader title={form.title} onBack={() => { if (data !== form.data) void saveFormData(id, data); nav(-1); }}
      right={!locked ? <ActionIcon variant="transparent" c="white" onClick={() => setConfirmDelete(true)} aria-label="Slett vedlegg"><IconTrash /></ActionIcon> : undefined} />
      <Box bg={C.header}><InspectionSwitch inspectionId={form.inspection_id} ready={form.id === id} /></Box></>}>
      <Stack p={12} gap="sm">
        <Text size="xs" c="dimmed">{formKindLabel(form.kind)}{locked ? ' · kontrollen er fullført' : ' · lagres automatisk'}</Text>

        {form.kind === 'fields' && fields.map((f) => (
          <Box key={f.key}>
            <FieldInput field={f} value={data.values?.[f.key]} onChange={(v) => !locked && setData((d) => ({ ...d!, values: { ...(d!.values ?? {}), [f.key]: v } }))} />
          </Box>
        ))}

        {form.kind === 'detectors' && (
          <DetectorListEditor title={form.title} columns={fields} data={asDetectors(data)} readOnly={locked}
            onChange={(d) => setData(d as unknown as FormData)} />
        )}
        {form.kind === 'table' && <>
          {hasPreset && <Text size="xs" c="dimmed">Rader som ikke fylles ut, regnes som ikke relevante og kommer ikke med i rapporten.</Text>}
          {compact && <CompactRows keys={compactKeys!} fields={fields} rows={data.rows ?? []} labels={labels} locked={locked} onOpen={setEditRow}
            devRows={new Set(rowDevs.map((d) => d.form_row_id).filter((x): x is string => !!x))}
            onStatus={(rowId, status) => { setRow(rowId, { status }); if (status === 'avvik' && rowDevs.every((d) => d.form_row_id !== rowId)) setOfferRow(rowId); }}
            onAllOk={() => setData((d) => ({ ...d!, rows: (d!.rows ?? []).map((r) => (r.status ? r : { ...r, status: 'ok' as RowStatus })) }))}
            arrange={arrange}
            onMove={(id, dir) => setData((d) => {
              const rows = [...(d!.rows ?? [])]; const i = rows.findIndex((x) => x.id === id); const j = i + dir;
              if (i < 0 || j < 0 || j >= rows.length) return d; [rows[i], rows[j]] = [rows[j], rows[i]]; return { ...d!, rows };
            })}
            onDelete={(id) => setData((d) => ({ ...d!, rows: (d!.rows ?? []).filter((x) => x.id !== id) }))} />}
          {!compact && (data.rows ?? []).map((r, idx) => (
            <Box key={r.id} p={12} bg="white" style={{ opacity: hasPreset && !isRowFilled(form.definition, r) ? 0.75 : 1, borderRadius: 12, borderLeft: `4px solid ${r.status === 'avvik' ? C.avvik : r.status === 'ok' ? C.ok : r.status === 'ia' ? C.ia : C.line}` }}>
              <Group justify="space-between" mb={4}>
                <Text fw={600} size="sm">{idx + 1}. {rowSummary(fields, r)}</Text>
                {!locked && <ActionIcon variant="subtle" color="red" onClick={() => setData((d) => ({ ...d!, rows: (d!.rows ?? []).filter((x) => x.id !== r.id) }))} aria-label="Slett rad"><IconTrash size={16} /></ActionIcon>}
              </Group>
              {rowBody(r)}
            </Box>
          ))}
          {!locked && !arrange && <Button variant="default" leftSection={<IconPlus size={16} />} onClick={() => {
            const nr = newRow(); setData((d) => ({ ...d!, rows: [...(d!.rows ?? []), nr] })); if (compact) setEditRow(nr.id);
          }}>{lumTable ? 'Ny armatur' : 'Ny rad'}</Button>}
          {!locked && compact && (data.rows ?? []).length > 0 && (
            <Button variant={arrange ? 'filled' : 'subtle'} leftSection={arrange ? <IconCheck size={16} /> : <IconPencil size={16} />}
              onClick={() => setArrange((a) => !a)}>{arrange ? 'Ferdig' : 'Rediger'}</Button>
          )}
        </>}

        {form.kind === 'checklist' && (form.definition.items ?? []).map((it) => {
          const a = data.answers?.[it.key];
          const setAnswer = (patch: Partial<ChecklistAnswer>) => setData((d) => ({ ...d!, answers: { ...(d!.answers ?? {}), [it.key]: { answer: a?.answer ?? null, comment: a?.comment ?? '', ...patch } } }));
          return (
            <Box key={it.key} p={12} bg="white" style={{ borderRadius: 12 }}>
              <Text size="sm" mb={6}>{it.text}</Text>
              {it.type !== 'text' && <SegmentedControl size="xs" disabled={locked} value={a?.answer ?? ''} onChange={(v) => setAnswer({ answer: (v || null) as ChecklistAnswer['answer'] })}
                data={[{ value: 'ja', label: 'Ja' }, { value: 'nei', label: 'Nei' }, { value: '', label: '–' }]} />}
              <TextInput mt={6} size="xs" placeholder={it.type === 'text' ? 'Skriv svar' : 'Kommentar'} aria-label={it.type === 'text' ? it.text : undefined} disabled={locked} value={a?.comment ?? ''} onChange={(e) => setAnswer({ comment: e.currentTarget.value })} />
            </Box>
          );
        })}
      </Stack>
      {(() => {
        const rows = data.rows ?? [];
        const i = rows.findIndex((x) => x.id === editRow);
        const r = rows[i];
        if (!r) return null;
        return (
          <Modal opened onClose={() => setEditRow(null)} fullScreen padding="md"
            title={<Text fw={600}>{i + 1} av {rows.length} · {Object.values(r.values).some((v) => v && String(v).trim()) ? rowSummary(fields, r) : lumTable ? 'Ny armatur' : 'Ny rad'}</Text>}>
            <Stack gap="sm" pb="md">
              {rowBody(r)}
              {!locked && <Button variant="subtle" color="red" leftSection={<IconTrash size={16} />}
                onClick={() => { setEditRow(rows[i + 1]?.id ?? rows[i - 1]?.id ?? null); setData((d) => ({ ...d!, rows: (d!.rows ?? []).filter((x) => x.id !== r.id) })); }}>{lumTable ? 'Slett armaturen' : 'Slett raden'}</Button>}
            </Stack>
            <Group grow gap="xs" p="sm" mx={-16} mb={-16} bg="white" style={{ position: 'sticky', bottom: 0, zIndex: 2, borderTop: `1px solid ${C.line}` }}>
              <Button variant="default" disabled={i === 0} onClick={() => setEditRow(rows[i - 1].id)}>Forrige</Button>
              <Button variant="default" onClick={() => setEditRow(null)}>Til listen</Button>
              <Button variant="default" disabled={i === rows.length - 1} onClick={() => setEditRow(rows[i + 1].id)}>Neste</Button>
            </Group>
          </Modal>
        );
      })()}
      <LuminairePicker fullScreen opened={!!pickRow} items={luminaires} onClose={() => setPickRow(null)} onPick={(l) => {
        recordUsage(l.id);
        const rowId = pickRow!;
        setData((d) => ({ ...d!, rows: (d!.rows ?? []).map((x) => (x.id === rowId ? { ...x, values: valuesFromLuminaire(l, fields, x.values) } : x)) }));
        setPickRow(null);
      }} />
      <CheckpointPicker opened={!!offered} rowText={offered && Object.values(offered.values).some((v) => v && String(v).trim()) ? rowSummary(fields, offered) : ''} results={results}
        onClose={() => setOfferRow(null)}
        onPick={async (resultId) => {
          const rowId = offerRow!; setOfferRow(null); setEditRow(null);
          try { await saveFormData(id, data); nav(`/m/avvik/${await createDeviationFromRow(id, rowId, resultId)}`); } catch (e) { notifyError(e); }
        }} />
      <Modal opened={confirmDelete} onClose={() => setConfirmDelete(false)} title="Slette vedlegget?" centered>
        <Group justify="flex-end"><Button variant="default" onClick={() => setConfirmDelete(false)}>Avbryt</Button>
          <Button color="red" onClick={() => deleteForm(form).then(() => nav(-1)).catch(notifyError)}>Slett</Button></Group>
      </Modal>
    </Screen>
  );
}

/** Avvik fra en rad: velg sjekkpunktet avviket gjelder. Punktets standardtekst blir første linje i avviket. */
function CheckpointPicker({ opened, rowText, results, onClose, onPick }: {
  opened: boolean; rowText: string; results: Local<InspectionResult>[]; onClose: () => void; onPick: (resultId: string | null) => void;
}) {
  const [q, setQ] = useState('');
  useEffect(() => { if (opened) setQ(''); }, [opened]);
  const s = q.trim().toLowerCase();
  const list = results.filter((r) => !s || `${r.section ?? ''} ${r.item_text}`.toLowerCase().includes(s));
  const sections = [...new Set(list.map((r) => r.section ?? ''))];
  return (
    <Modal opened={opened} onClose={onClose} fullScreen zIndex={400} padding="md" title={<Text fw={600}>Hvilket sjekkpunkt gjelder avviket?</Text>}>
      <Stack gap="sm" pb="md">
        {rowText && <Text size="sm" c="dimmed">{rowText}</Text>}
        <TextInput placeholder="Søk i sjekkpunktene" value={q} onChange={(e) => setQ(e.currentTarget.value)} />
        {sections.map((sec) => (
          <Stack key={sec} gap={6}>
            {sec && <Text size="xs" fw={700} c="dimmed" tt="uppercase">{sec}</Text>}
            {list.filter((r) => (r.section ?? '') === sec).map((r) => (
              <Button key={r.id} variant="default" justify="flex-start" h="auto" py={10} onClick={() => onPick(r.id)}
                styles={{ label: { whiteSpace: 'normal', textAlign: 'left', fontWeight: 400 } }}>
                {r.item_text}{r.result === 'avvik' ? '  ·  har avvik' : ''}
              </Button>
            ))}
          </Stack>
        ))}
        {list.length === 0 && <Text size="sm" c="dimmed">Ingen sjekkpunkter{s ? ' som passer søket' : ' på kontrollen'}.</Text>}
      </Stack>
      <Group grow gap="xs" p="sm" mx={-16} mb={-16} bg="white" style={{ position: 'sticky', bottom: 0, borderTop: `1px solid ${C.line}` }}>
        <Button variant="default" onClick={onClose}>Ikke nå</Button>
        <Button variant="light" color="red" onClick={() => onPick(null)}>Uten sjekkpunkt</Button>
      </Group>
    </Modal>
  );
}

/** Nødlysliste i appen: én linje per armatur. Trykk på linjen for å redigere alt. */
function CompactRows({ keys, fields, rows, labels, locked, devRows, onOpen, onAllOk, onStatus, arrange, onMove, onDelete }: {
  keys: string[]; fields: FormField[]; rows: FormRow[]; labels: Record<'ok' | 'avvik' | 'ia', string>; locked: boolean; devRows: Set<string>;
  onOpen: (id: string) => void; onAllOk: () => void; onStatus: (id: string, st: RowStatus) => void;
  arrange: boolean; onMove: (id: string, dir: -1 | 1) => void; onDelete: (id: string) => void;
}) {
  const label = (k: string) => fields.find((f) => f.key === k)?.label ?? k;
  const width: Record<string, number | string> = { nr: 44, etasje: 34, etg: 34, omrade: 60, plassering: '1fr', lystype: 78, adresse: 70, type: '1fr' };
  const grid = `${keys.map((k) => (typeof width[k] === 'number' ? `${width[k]}px` : width[k] ?? '1fr')).join(' ')} ${arrange ? 96 : 68}px`;
  const color = (st: RowStatus | null | undefined) => (st === 'ok' ? C.ok : st === 'avvik' ? C.avvik : st === 'ia' ? C.ia : C.line);
  const open = rows.filter((r) => !r.status).length;
  const noun = keys.includes('lystype') ? 'armaturer' : 'rader';
  return (
    <>
      <Group justify="space-between">
        <Text size="xs" c="dimmed">{rows.length} {noun}{open ? ` · ${open} ikke kontrollert` : ''}</Text>
        {!locked && !arrange && open > 0 && <Button size="compact-xs" variant="light" color="green" onClick={onAllOk}>Sett resten til {labels.ok}</Button>}
      </Group>
      <Box bg="white" style={{ borderRadius: 12, overflow: 'hidden' }}>
        <Box px={10} py={6} style={{ display: 'grid', gridTemplateColumns: grid, gap: 6, borderBottom: `1px solid ${C.line}` }}>
          {keys.map((k) => <Text key={k} size="xs" fw={600} c="dimmed" truncate>{label(k)}</Text>)}
          <Text size="xs" fw={600} c="dimmed" ta="center">{arrange ? 'Flytt / slett' : `${labels.ok}/${labels.avvik}`}</Text>
        </Box>
        {rows.map((r, idx) => (
          <Box key={r.id} role="button" tabIndex={0} onClick={() => { if (!arrange) onOpen(r.id); }} px={10} py={5}
            style={{ display: 'grid', gridTemplateColumns: grid, gap: 6, alignItems: 'center', borderBottom: `1px solid ${C.line}`, borderLeft: `4px solid ${color(r.status)}` }}>
            {keys.map((k) => <Text key={k} size="sm" truncate fw={k === 'nr' ? 600 : 400}>{r.values[k] || '–'}</Text>)}
            <Group gap={4} justify="flex-end" wrap="nowrap" onClick={(e) => e.stopPropagation()}>
              {arrange ? <>
                <ActionIcon size={28} variant="subtle" color="gray" disabled={idx === 0} aria-label="Flytt opp" onClick={() => onMove(r.id, -1)}><IconArrowUp size={18} /></ActionIcon>
                <ActionIcon size={28} variant="subtle" color="gray" disabled={idx === rows.length - 1} aria-label="Flytt ned" onClick={() => onMove(r.id, 1)}><IconArrowDown size={18} /></ActionIcon>
                <ActionIcon size={28} variant="subtle" color="red" aria-label="Slett rad" onClick={() => onDelete(r.id)}><IconTrash size={18} /></ActionIcon>
              </> : r.status === 'ia' ? <Text size="xs" fw={600} c="dimmed" w={60} ta="center" onClick={() => onOpen(r.id)}>{labels.ia}</Text> : <>
                <ActionIcon size={30} radius="xl" disabled={locked} aria-label={labels.ok}
                  variant={r.status === 'ok' ? 'filled' : 'outline'} color={r.status === 'ok' ? 'green' : 'gray'}
                  onClick={() => onStatus(r.id, r.status === 'ok' ? null : 'ok')}><IconCheck size={18} /></ActionIcon>
                <ActionIcon size={30} radius="xl" disabled={locked} aria-label={labels.avvik}
                  variant={r.status === 'avvik' ? 'filled' : 'outline'} color={r.status === 'avvik' ? 'red' : 'gray'}
                  onClick={() => onStatus(r.id, r.status === 'avvik' ? null : 'avvik')}>
                  {devRows.has(r.id) ? <IconAlertCircle size={18} /> : <IconX size={18} />}</ActionIcon>
              </>}
            </Group>
          </Box>
        ))}
        {rows.length === 0 && <Text size="sm" c="dimmed" ta="center" py="md">Ingen {noun} ennå</Text>}
      </Box>
    </>
  );
}

/** Foto og IR-bilde på en rad (termografi). */
function RowPhotos({ formId, rowId, locked, ir }: { formId: string; rowId: string; locked: boolean; ir: boolean }) {
  const all = usePhotos('inspection_form_id', formId) ?? [];
  const photos = all.filter((a) => a.form_row_id === rowId);
  const [openIr, irInput] = useFilePicker((f) => addPhoto({ table: 'inspection_forms', id: formId, rowId }, f, 'ir').catch(notifyError), false);
  const [markNew, markNode] = useMarkNew();
  const [openCam, camInput] = useFilePicker((f, n) => addPhoto({ table: 'inspection_forms', id: formId, rowId }, f, 'foto').then((pid) => (n === 1 ? markNew(pid) : undefined)).catch(notifyError));
  return (
    <>
      {irInput}{camInput}{markNode}
      {photos.length > 0 && <PhotoStrip photos={photos} onDelete={locked ? undefined : (a) => deletePhoto(a).catch(notifyError)} />}
      {!locked && (
        <Group gap={6}>
          <Button size="xs" variant="default" leftSection={<IconCamera size={14} />} onClick={openCam}>Foto</Button>
          {ir && <Button size="xs" variant="default" leftSection={<IconPhoto size={14} />} onClick={openIr}>IR-bilde fra galleri</Button>}
        </Group>
      )}
    </>
  );
}
