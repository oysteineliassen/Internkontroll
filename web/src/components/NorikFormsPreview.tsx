import { Badge, Button, Checkbox, Group, ScrollArea, Stack, Table, Text } from '@mantine/core';
import { useState } from 'react';
import { displayValue, statusLabels } from '../lib/forms';
import { plannedSize, type PlannedForm } from '../lib/norikImport/forms';

/** Vedleggene som fylles ut fra en Norik-rapport: velg hvilke som skal med, og se innholdet før import. */
export function NorikFormsPreview({ forms, onChange }: { forms: PlannedForm[]; onChange: (f: PlannedForm[]) => void }) {
  const [open, setOpen] = useState<string | null>(null);
  if (!forms.length) return <Text size="xs" c="dimmed">Ingen vedlegg funnet i rapporten.</Text>;
  return (
    <Stack gap={4}>
      <Text size="sm" fw={600}>Vedlegg som fylles ut</Text>
      {forms.map((p) => {
        const added = p.mapping.filter((m) => m.added);
        const linked = p.mapping.filter((m) => !m.added && m.from !== m.to);
        return (
          <Stack key={p.key} gap={2} pl="xs" style={{ borderLeft: '2px solid var(--mantine-color-gray-3)' }}>
            <Group gap="xs" wrap="wrap">
              <Checkbox size="xs" checked={p.include} aria-label={`Ta med ${p.title}`}
                onChange={(e) => onChange(forms.map((x) => (x.key === p.key ? { ...x, include: e.currentTarget.checked } : x)))} />
              <Text size="sm" fw={500}>{p.title}</Text>
              <Badge size="xs" variant="light" color={p.templateId ? 'green' : 'gray'}>{p.templateId ? `Mal: ${p.templateName}` : 'Uten mal'}</Badge>
              <Text size="xs" c="dimmed">{plannedSize(p)} {p.kind === 'fields' ? 'felt' : p.kind === 'checklist' ? `av ${p.definition.items?.length ?? 0} spørsmål besvart` : 'rader'} · side {p.pages.join(', ')}</Text>
              <Button size="compact-xs" variant="subtle" onClick={() => setOpen(open === p.key ? null : p.key)}>{open === p.key ? 'Skjul' : 'Vis innhold'}</Button>
            </Group>
            {linked.length > 0 && <Text size="xs" c="dimmed">Koblet: {linked.map((m) => `${m.from} → ${m.to}`).join(', ')}</Text>}
            {added.length > 0 && <Text size="xs" c="orange">Finnes ikke i malen, legges til i vedlegget: {added.map((m) => m.from).join(', ')}</Text>}
            {p.notes.map((n) => <Text key={n} size="xs" c="orange">{n}</Text>)}
            {open === p.key && <FormPreview p={p} />}
          </Stack>
        );
      })}
    </Stack>
  );
}

function FormPreview({ p }: { p: PlannedForm }) {
  if (p.kind === 'fields') {
    const fields = p.definition.fields ?? [];
    return (
      <Table fz="xs" withRowBorders={false} verticalSpacing={2}>
        <Table.Tbody>
          {fields.filter((f) => f.type === 'heading' || p.data.values?.[f.key]).map((f) => f.type === 'heading'
            ? <Table.Tr key={f.key}><Table.Td colSpan={2} fw={600} pt={6}>{f.label}</Table.Td></Table.Tr>
            : <Table.Tr key={f.key}><Table.Td w={200} c="dimmed">{f.label}</Table.Td><Table.Td>{displayValue(f, p.data.values?.[f.key])}</Table.Td></Table.Tr>)}
        </Table.Tbody>
      </Table>
    );
  }
  if (p.kind === 'checklist') {
    return (
      <Table fz="xs" striped withTableBorder verticalSpacing={2}>
        <Table.Thead><Table.Tr><Table.Th>Spørsmål</Table.Th><Table.Th w={60}>Svar</Table.Th><Table.Th>Kommentar</Table.Th></Table.Tr></Table.Thead>
        <Table.Tbody>
          {(p.definition.items ?? []).map((it) => {
            const a = p.data.answers?.[it.key];
            return <Table.Tr key={it.key}><Table.Td>{it.text}</Table.Td><Table.Td>{a?.answer === 'ja' ? 'Ja' : a?.answer === 'nei' ? 'Nei' : it.type === 'text' ? '' : '–'}</Table.Td><Table.Td>{a?.comment}</Table.Td></Table.Tr>;
          })}
        </Table.Tbody>
      </Table>
    );
  }
  const cols = (p.definition.columns ?? []).filter((c) => (p.data.rows ?? []).some((r) => r.values[c.key]));
  const sl = statusLabels(p.definition);
  const rows = p.data.rows ?? [];
  return (
    <ScrollArea.Autosize mah={360} type="auto">
      <Table fz="xs" striped withTableBorder verticalSpacing={2} style={{ minWidth: 500 }}>
        <Table.Thead><Table.Tr>{cols.map((c) => <Table.Th key={c.key}>{c.label}</Table.Th>)}<Table.Th>Status</Table.Th></Table.Tr></Table.Thead>
        <Table.Tbody>
          {rows.slice(0, 200).map((r) => (
            <Table.Tr key={r.id}>
              {cols.map((c) => <Table.Td key={c.key}>{displayValue(c, r.values[c.key])}</Table.Td>)}
              <Table.Td c={r.status === 'avvik' ? 'red' : undefined}>{r.status ? sl[r.status] : '–'}</Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
      {rows.length > 200 && <Text size="xs" c="dimmed">… og {rows.length - 200} rader til</Text>}
    </ScrollArea.Autosize>
  );
}
