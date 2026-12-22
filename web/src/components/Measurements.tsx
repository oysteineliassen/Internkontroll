import { defaultLines, lineKindFor, linesText, linesTitle, readMulti, withUnit, type MultiValue } from '../lib/multiValue';
import { MultiValueEditor } from './MultiValueEditor';
import { limitsText, ValueGrid } from './MeasurementView';
import { ActionIcon, Button, Card, Group, Modal, Select, Stack, Table, Text, TextInput, Title } from '@mantine/core';
import { IconPencil, IconPlus, IconTrash } from '@tabler/icons-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useMe } from '../lib/auth';
import { insertRow, softDelete, updateRow } from '../lib/db';
import { q } from '../lib/queries';
import { supabase } from '../lib/supabase';
import { boilerInfo, elementCount } from '../lib/elkjel';
import type { InspectionForm, InspectionMeasurement, InspectionResult } from '../lib/types';
import { confirmDelete, notifyError, notifyOk, okShown } from './Ui';
import { measurementPlan, measurementPrefill } from '../lib/measurements';

export const useMeasurements = (inspectionId: string) =>
  useQuery({
    queryKey: ['measurements', inspectionId],
    queryFn: () => q<InspectionMeasurement[]>(supabase.from('inspection_measurements').select('*')
      .eq('inspection_id', inspectionId).is('deleted_at', null).order('sort_order')),
  });

/** «230 V (min 207, maks 253)» */
export function measurementText(m: Pick<InspectionMeasurement, 'result' | 'unit' | 'min_result' | 'max_result'>) {
  const limits = [m.min_result && `min ${m.min_result}`, m.max_result && `maks ${m.max_result}`].filter(Boolean).join(', ');
  return [withUnit(m.result, m.unit) || '–', limits && `(${limits})`].filter(Boolean).join(' ');
}

/** Målinger på kontrollen (flere per sjekkpunkt), registreres i appen eller her. */
export function MeasurementsCard({ inspectionId, results }: { inspectionId: string; results: InspectionResult[] }) {
  const { orgId } = useMe();
  const qc = useQueryClient();
  const data = useMeasurements(inspectionId);
  const [editing, setEditing] = useState<Partial<InspectionMeasurement> | null>(null);
  const list = data.data ?? [];
  const itemText = (id: string | null) => results.find((r) => r.id === id)?.item_text ?? 'Generelt';
  const plan = measurementPlan(results, list);
  const refresh = () => qc.invalidateQueries({ queryKey: ['measurements', inspectionId] });

  return (
    <Card withBorder mb="md">
      <Group justify="space-between" mb="xs">
        <Title order={4}>Målinger ({list.length})</Title>
        <Button size="xs" variant="light" leftSection={<IconPlus size={14} />} onClick={() => setEditing({})}>Ny måling</Button>
      </Group>
      {plan.length === 0 ? <Text size="sm" c="dimmed">Ingen målinger registrert</Text> : (
        <Table.ScrollContainer minWidth={760}>
          <Table verticalSpacing={6} highlightOnHover>
            <Table.Thead><Table.Tr><Table.Th>Sjekkpunkt</Table.Th><Table.Th>Element</Table.Th><Table.Th>Type</Table.Th><Table.Th>Resultat</Table.Th><Table.Th>Enhet</Table.Th><Table.Th>Grense</Table.Th><Table.Th w={70} /></Table.Tr></Table.Thead>
            <Table.Tbody>
              {plan.map(({ result: r, measurement: m }) => (m ? (
                <Table.Tr key={m.id}>
                  <Table.Td><Text size="sm">{itemText(m.inspection_result_id)}</Text></Table.Td>
                  <Table.Td>{m.element ?? '–'}</Table.Td>
                  <Table.Td>{m.type ?? '–'}</Table.Td>
                  <Table.Td><ValueGrid m={m} withUnit={false} /></Table.Td>
                  <Table.Td><Text size="sm">{m.unit ?? '–'}</Text></Table.Td>
                  <Table.Td><Text size="sm" c="dimmed">{limitsText(m) || '–'}</Text></Table.Td>
                  <Table.Td>
                    <Group gap={4} wrap="nowrap">
                      <ActionIcon variant="subtle" onClick={() => setEditing(m)} aria-label="Endre"><IconPencil size={16} /></ActionIcon>
                      <ActionIcon variant="subtle" color="red" aria-label="Slett"
                        onClick={() => confirmDelete('målingen', async () => { await softDelete('inspection_measurements', m.id); refresh(); })}><IconTrash size={16} /></ActionIcon>
                    </Group>
                  </Table.Td>
                </Table.Tr>
              ) : (
                <Table.Tr key={`plan-${r!.id}`}>
                  <Table.Td><Text size="sm">{r!.item_text}</Text></Table.Td>
                  <Table.Td colSpan={5}><Text size="sm" c="dimmed">Ikke målt</Text></Table.Td>
                  <Table.Td><ActionIcon variant="subtle" aria-label="Legg inn måling" onClick={() => setEditing({ inspection_result_id: r!.id, ...measurementPrefill(r!) })}><IconPlus size={16} /></ActionIcon></Table.Td>
                </Table.Tr>
              )))}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
      )}
      {editing != null && (
        <MeasurementModal key={editing.id ?? 'ny'} inspectionId={inspectionId} initial={editing} results={results} onClose={() => setEditing(null)}
          onSubmit={async (values) => {
            if (editing.id) await updateRow('inspection_measurements', editing.id, values);
            else await insertRow('inspection_measurements', orgId, { ...values, inspection_id: inspectionId, sort_order: (list.length + 1) * 10 });
            refresh();
          }} />
      )}
    </Card>
  );
}

/**
 * Skjema for én måling. Batterispenning og strømtrekk får flere verdier (Batteri 1, 2 … / Hvile og Alarm
 * med batterikalkulator), som i appen.
 */
function MeasurementModal({ inspectionId, initial, results, onClose, onSubmit }: {
  inspectionId: string; initial: Partial<InspectionMeasurement>; results: InspectionResult[]; onClose: () => void;
  onSubmit: (values: Record<string, unknown>) => Promise<void>;
}) {
  const [m, setM] = useState<Partial<InspectionMeasurement>>(initial);
  const [mv, setMv] = useState<MultiValue | null>(readMulti(initial.result_values));
  const [busy, setBusy] = useState(false);
  const set = (k: keyof InspectionMeasurement) => (e: React.ChangeEvent<HTMLInputElement>) => setM({ ...m, [k]: e.currentTarget.value });
  const kind = lineKindFor(m.element, m.type);
  const multi = kind != null || mv != null;
  const forms = useQuery({
    queryKey: ['inspection_forms', inspectionId], enabled: kind === 'element',
    queryFn: () => q<InspectionForm[]>(supabase.from('inspection_forms').select('*').eq('inspection_id', inspectionId).is('deleted_at', null).order('sort_order').order('created_at')),
  });
  const elements = elementCount(forms.data ?? []);
  const clean = (v: string | null | undefined) => (v && v.trim() ? v.trim() : null);

  async function save() {
    setBusy(true);
    try {
      const lines = mv ?? (kind ? { lines: defaultLines(kind, elements) } : null);
      const before = okShown.n;
      await onSubmit({
        inspection_result_id: m.inspection_result_id ?? null, element: clean(m.element), type: clean(m.type), unit: clean(m.unit),
        min_result: clean(m.min_result), max_result: clean(m.max_result),
        ...(multi && lines
          ? { result: linesText(lines.lines, clean(m.unit)).slice(0, 200) || null, result_values: lines }
          : { result: clean(m.result), ...(initial.result_values ? { result_values: null } : {}) }),
      });
      onClose();
      if (okShown.n === before) notifyOk('Lagret');
    } catch (e) { notifyError(e); } finally { setBusy(false); }
  }

  return (
    <Modal opened onClose={onClose} title={initial.id ? 'Endre måling' : 'Ny måling'}>
      <Stack>
        <Select label="Sjekkpunkt (valgfritt)" description="La stå tomt for en generell måling" clearable searchable
          data={results.map((r) => ({ value: r.id, label: r.item_text }))} value={m.inspection_result_id ?? null}
          onChange={(v) => setM({ ...m, inspection_result_id: v })} />
        <TextInput label="Element" placeholder="F.eks. Sentral, kurs 3" value={m.element ?? ''} onChange={set('element')} />
        <TextInput label="Type" placeholder="F.eks. Spenning" value={m.type ?? ''} onChange={set('type')} />
        <TextInput label="Enhet" placeholder="F.eks. V" value={m.unit ?? ''} onChange={set('unit')} />
        {multi ? (
          <div>
            <Text size="sm" fw={500} mb={4}>{linesTitle(kind)}</Text>
            <MultiValueEditor value={mv} kind={kind} unit={m.unit} onChange={setMv} boiler={boilerInfo(forms.data ?? [])} elements={elements} />
          </div>
        ) : <TextInput label="Resultat" value={m.result ?? ''} onChange={set('result')} />}
        <Group grow>
          <TextInput label="Min resultat" value={m.min_result ?? ''} onChange={set('min_result')} />
          <TextInput label="Maks resultat" value={m.max_result ?? ''} onChange={set('max_result')} />
        </Group>
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose} disabled={busy}>Avbryt</Button>
          <Button onClick={save} loading={busy}>Lagre</Button>
        </Group>
      </Stack>
    </Modal>
  );
}
