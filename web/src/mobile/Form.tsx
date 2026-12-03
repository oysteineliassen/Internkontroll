import { ActionIcon, Box, Button, Group, Modal, SegmentedControl, Stack, Text, TextInput } from '@mantine/core';
import { IconAlertCircle, IconCamera, IconPhoto, IconPlus, IconTrash } from '@tabler/icons-react';
import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { FieldInput } from '../components/Forms';
import { asDetectors, fieldsOf, formKindLabel, newRow, rowSummary } from '../lib/forms';
import { DetectorListEditor } from '../components/DetectorList';
import type { ChecklistAnswer, Deviation, FormData, FormKind, Inspection, InspectionForm, RowStatus } from '../lib/types';
import { addPhoto, createDeviationFromRow, deleteForm, deletePhoto, type Local, saveFormData } from '../offline/repo';
import { usePhotos, useRow, useRows } from './data';
import { C, DarkHeader, Empty, PhotoStrip, Screen, useFilePicker } from './ui';
import { notifyError } from './util';

/** Utfylling av vedlegg (skjema, tabell, sjekkliste) – lagres lokalt mens man skriver. */
export function FormPage() {
  const { id = '' } = useParams();
  const nav = useNavigate();
  const form = useRow<Local<InspectionForm>>('inspection_forms', id);
  const inspection = useRow<Local<Inspection>>('inspections', form?.inspection_id);
  const rowDevs = useRows<Local<Deviation>>('deviations', 'form_id', id) ?? [];
  const [data, setData] = useState<FormData | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const loaded = useRef<string | null>(null);
  useEffect(() => { if (form && loaded.current !== form.id) { loaded.current = form.id; setData(form.data); } }, [form]);
  // Lagre kort tid etter siste endring
  useEffect(() => {
    if (!data || !form || data === form.data) return;
    const t = setTimeout(() => saveFormData(id, data).catch(notifyError), 500);
    return () => clearTimeout(t);
  }, [data]); // eslint-disable-line react-hooks/exhaustive-deps

  if (form === undefined || (form && !data)) return null;
  if (form === null || !data) return <Screen top={<DarkHeader title="Vedlegg" onBack={() => nav(-1)} />}><Empty>Fant ikke vedlegget</Empty></Screen>;
  const locked = inspection?.status === 'fullfort';
  const fields = fieldsOf(form.kind as FormKind, form.definition);
  const setRow = (rowId: string, patch: Partial<NonNullable<FormData['rows']>[number]>) =>
    setData((d) => ({ ...d!, rows: (d!.rows ?? []).map((r) => (r.id === rowId ? { ...r, ...patch } : r)) }));

  return (
    <Screen top={<DarkHeader title={form.title} onBack={() => { if (data !== form.data) void saveFormData(id, data); nav(-1); }}
      right={!locked ? <ActionIcon variant="transparent" c="white" onClick={() => setConfirmDelete(true)} aria-label="Slett vedlegg"><IconTrash /></ActionIcon> : undefined} />}>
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
          {(data.rows ?? []).map((r, idx) => (
            <Box key={r.id} p={12} bg="white" style={{ borderRadius: 12, borderLeft: `4px solid ${r.status === 'avvik' ? C.avvik : r.status === 'ok' ? C.ok : r.status === 'ia' ? C.ia : C.line}` }}>
              <Group justify="space-between" mb={4}>
                <Text fw={600} size="sm">{idx + 1}. {rowSummary(fields, r)}</Text>
                {!locked && <ActionIcon variant="subtle" color="red" onClick={() => setData((d) => ({ ...d!, rows: (d!.rows ?? []).filter((x) => x.id !== r.id) }))} aria-label="Slett rad"><IconTrash size={16} /></ActionIcon>}
              </Group>
              <Stack gap={6}>
                {fields.map((f) => (
                  <Box key={f.key}><FieldInput field={f} value={r.values[f.key]} onChange={(v) => !locked && setRow(r.id, { values: { ...r.values, [f.key]: v } })} /></Box>
                ))}
                <SegmentedControl size="xs" disabled={locked} value={r.status ?? ''} onChange={(v) => setRow(r.id, { status: (v || null) as RowStatus })}
                  data={[{ value: 'ok', label: 'OK' }, { value: 'avvik', label: 'Avvik' }, { value: 'ia', label: 'IA' }, { value: '', label: '–' }]} />
                <RowPhotos formId={id} rowId={r.id} locked={locked} />
                {rowDevs.filter((d) => d.form_row_id === r.id).map((d) => (
                  <Button key={d.id} size="xs" variant="subtle" color="red" justify="flex-start" leftSection={<IconAlertCircle size={14} />} onClick={() => nav(`/m/avvik/${d.id}`)}>
                    Avvik {d.number != null ? `#${d.number}` : '(ny)'}: {d.title}
                  </Button>
                ))}
                {!locked && rowDevs.every((d) => d.form_row_id !== r.id) && (
                  <Button size="xs" variant="light" color="red" leftSection={<IconAlertCircle size={14} />}
                    onClick={async () => { try { await saveFormData(id, data); nav(`/m/avvik/${await createDeviationFromRow(id, r.id)}`); } catch (e) { notifyError(e); } }}>
                    Opprett avvik fra raden
                  </Button>
                )}
              </Stack>
            </Box>
          ))}
          {!locked && <Button variant="default" leftSection={<IconPlus size={16} />} onClick={() => setData((d) => ({ ...d!, rows: [...(d!.rows ?? []), newRow()] }))}>Ny rad</Button>}
        </>}

        {form.kind === 'checklist' && (form.definition.items ?? []).map((it) => {
          const a = data.answers?.[it.key];
          const setAnswer = (patch: Partial<ChecklistAnswer>) => setData((d) => ({ ...d!, answers: { ...(d!.answers ?? {}), [it.key]: { answer: a?.answer ?? null, comment: a?.comment ?? '', ...patch } } }));
          return (
            <Box key={it.key} p={12} bg="white" style={{ borderRadius: 12 }}>
              <Text size="sm" mb={6}>{it.text}</Text>
              <SegmentedControl size="xs" disabled={locked} value={a?.answer ?? ''} onChange={(v) => setAnswer({ answer: (v || null) as ChecklistAnswer['answer'] })}
                data={[{ value: 'ja', label: 'Ja' }, { value: 'nei', label: 'Nei' }, { value: '', label: '–' }]} />
              <TextInput mt={6} size="xs" placeholder="Kommentar" disabled={locked} value={a?.comment ?? ''} onChange={(e) => setAnswer({ comment: e.currentTarget.value })} />
            </Box>
          );
        })}
      </Stack>
      <Modal opened={confirmDelete} onClose={() => setConfirmDelete(false)} title="Slette vedlegget?" centered>
        <Group justify="flex-end"><Button variant="default" onClick={() => setConfirmDelete(false)}>Avbryt</Button>
          <Button color="red" onClick={() => deleteForm(form).then(() => nav(-1)).catch(notifyError)}>Slett</Button></Group>
      </Modal>
    </Screen>
  );
}

/** Foto og IR-bilde på en rad (termografi). */
function RowPhotos({ formId, rowId, locked }: { formId: string; rowId: string; locked: boolean }) {
  const all = usePhotos('inspection_form_id', formId) ?? [];
  const photos = all.filter((a) => a.form_row_id === rowId);
  const [openIr, irInput] = useFilePicker((f) => addPhoto({ table: 'inspection_forms', id: formId, rowId }, f, 'ir').catch(notifyError), false);
  const [openCam, camInput] = useFilePicker((f) => addPhoto({ table: 'inspection_forms', id: formId, rowId }, f, 'foto').catch(notifyError));
  return (
    <>
      {irInput}{camInput}
      {photos.length > 0 && <PhotoStrip photos={photos} onDelete={locked ? undefined : (a) => deletePhoto(a).catch(notifyError)} />}
      {!locked && (
        <Group gap={6}>
          <Button size="xs" variant="default" leftSection={<IconCamera size={14} />} onClick={openCam}>Foto</Button>
          <Button size="xs" variant="default" leftSection={<IconPhoto size={14} />} onClick={openIr}>IR-bilde fra galleri</Button>
        </Group>
      )}
    </>
  );
}
