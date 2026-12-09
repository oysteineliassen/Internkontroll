import { withUnit } from '../lib/multiValue';
import { ActionIcon, Button, Card, Group, Table, Text, Title } from '@mantine/core';
import { IconPencil, IconPlus, IconTrash } from '@tabler/icons-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useMe } from '../lib/auth';
import { blanksToNull, insertRow, softDelete, updateRow } from '../lib/db';
import { q } from '../lib/queries';
import { supabase } from '../lib/supabase';
import type { InspectionMeasurement, InspectionResult } from '../lib/types';
import { FormModal, type Field } from './FormModal';
import { confirmDelete } from './Ui';
import { isOutside, measurementPlan, measurementPrefill } from '../lib/measurements';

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
  const fields: Field[] = [
    { key: 'inspection_result_id', label: 'Sjekkpunkt (valgfritt)', type: 'select', clearable: true, searchable: true, description: 'La stå tomt for en generell måling',
      options: results.map((r) => ({ value: r.id, label: r.item_text })) },
    { key: 'element', label: 'Element', type: 'text', placeholder: 'F.eks. Sentral, kurs 3' },
    { key: 'type', label: 'Type', type: 'text', placeholder: 'F.eks. Spenning' },
    { key: 'unit', label: 'Enhet', type: 'text', placeholder: 'F.eks. V' },
    { key: 'result', label: 'Resultat', type: 'text' },
    { key: 'min_result', label: 'Min resultat', type: 'text' },
    { key: 'max_result', label: 'Maks resultat', type: 'text' },
  ];
  const plan = measurementPlan(results, list);
  const refresh = () => qc.invalidateQueries({ queryKey: ['measurements', inspectionId] });

  return (
    <Card withBorder mb="md">
      <Group justify="space-between" mb="xs">
        <Title order={4}>Målinger ({list.length})</Title>
        <Button size="xs" variant="light" leftSection={<IconPlus size={14} />} onClick={() => setEditing({})}>Ny måling</Button>
      </Group>
      {plan.length === 0 ? <Text size="sm" c="dimmed">Ingen målinger registrert</Text> : (
        <Table.ScrollContainer minWidth={640}>
          <Table>
            <Table.Thead><Table.Tr><Table.Th>Sjekkpunkt</Table.Th><Table.Th>Element</Table.Th><Table.Th>Type</Table.Th><Table.Th>Resultat</Table.Th><Table.Th w={70} /></Table.Tr></Table.Thead>
            <Table.Tbody>
              {plan.map(({ result: r, measurement: m }) => (m ? (
                <Table.Tr key={m.id}>
                  <Table.Td><Text size="sm">{itemText(m.inspection_result_id)}</Text></Table.Td>
                  <Table.Td>{m.element ?? '–'}</Table.Td>
                  <Table.Td>{m.type ?? '–'}</Table.Td>
                  <Table.Td><Text size="sm" c={isOutside(m) ? 'red' : undefined}>{measurementText(m)}</Text></Table.Td>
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
                  <Table.Td colSpan={3}><Text size="sm" c="dimmed">Ikke målt</Text></Table.Td>
                  <Table.Td><ActionIcon variant="subtle" aria-label="Legg inn måling" onClick={() => setEditing({ inspection_result_id: r!.id, ...measurementPrefill(r!) })}><IconPlus size={16} /></ActionIcon></Table.Td>
                </Table.Tr>
              )))}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
      )}
      <FormModal opened={editing != null} onClose={() => setEditing(null)} title={editing?.id ? 'Endre måling' : 'Ny måling'}
        fields={fields} initial={editing ?? {}}
        onSubmit={async (raw) => {
          const v = blanksToNull(raw);
          const values = { inspection_result_id: v.inspection_result_id ?? null, element: v.element, type: v.type, unit: v.unit,
            result: v.result, min_result: v.min_result, max_result: v.max_result };
          if (editing?.id) await updateRow('inspection_measurements', editing.id, values);
          else await insertRow('inspection_measurements', orgId, { ...values, inspection_id: inspectionId, sort_order: (list.length + 1) * 10 });
          refresh();
        }} />
    </Card>
  );
}
