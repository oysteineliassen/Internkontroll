import { DETECTOR_COLUMNS } from '../lib/detectors';
import {
  ActionIcon, Alert, Anchor, Badge, Button, Card, Checkbox, Group, Menu, MultiSelect, Select, Stack, Switch, Table, Textarea, Text, TextInput, Tooltip,
} from '@mantine/core';
import { IconArrowDown, IconArrowUp, IconCopy, IconDots, IconPlus, IconTrash } from '@tabler/icons-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { FormModal } from '../components/FormModal';
import { useFormTemplates } from '../components/Forms';
import { PageHeader, confirmDelete, notifyError, notifyOk, Loading } from '../components/Ui';
import { useMe } from '../lib/auth';
import { insertRow, softDelete, updateRow } from '../lib/db';
import { FIELD_TYPES, FORM_KINDS, formKindLabel, makeKey, statusLabels } from '../lib/forms';
import { DISCIPLINES, disciplineLabel } from '../lib/labels';
import { q } from '../lib/queries';
import { supabase } from '../lib/supabase';
import type { ChecklistQuestion, FormDefinition, FormField, FormKind, FormTemplate } from '../lib/types';

/** Liste over vedleggsmaler (fanen «Vedlegg» under Maler). */
export function FormTemplatesTab() {
  const { orgId, isAdmin } = useMe();
  const qc = useQueryClient();
  const nav = useNavigate();
  const templates = useFormTemplates();
  const [creating, setCreating] = useState(false);
  const refresh = () => qc.invalidateQueries({ queryKey: ['form_templates'] });

  async function copy(t: FormTemplate) {
    try {
      const c = await insertRow<FormTemplate>('form_templates', orgId, {
        name: `${t.name} (kopi)`, kind: t.kind, disciplines: t.disciplines, auto_add: false, definition: t.definition, sort_order: t.sort_order + 1, is_active: false,
      });
      refresh();
      nav(`/maler/vedlegg/${c.id}`);
    } catch (e) { notifyError(e); }
  }

  return (
    <>
      <Group justify="space-between" mb="sm">
        <Text size="sm" c="dimmed">Vedlegg legges til på kontroller (f.eks. Brannalarmsentral, Detektorliste, Nødlysliste). Endringer i en mal påvirker bare nye vedlegg.</Text>
        {isAdmin && <Button leftSection={<IconPlus size={16} />} onClick={() => setCreating(true)}>Ny vedleggsmal</Button>}
      </Group>
      <Alert color="yellow" mb="md">Startmalene for vedlegg er et utgangspunkt og må kvalitetssikres (felt, kolonner og valglister).</Alert>
      {templates.isLoading ? <Loading what="vedleggsmaler" /> : (
        <Card withBorder p={0}>
          <Table.ScrollContainer minWidth={760}><Table highlightOnHover>
            <Table.Thead><Table.Tr><Table.Th>Navn</Table.Th><Table.Th>Type</Table.Th><Table.Th>Fag</Table.Th><Table.Th>Automatisk</Table.Th><Table.Th>Status</Table.Th><Table.Th /></Table.Tr></Table.Thead>
            <Table.Tbody>
              {(templates.data ?? []).map((t) => (
                <Table.Tr key={t.id}>
                  <Table.Td><Anchor component={Link} to={`/maler/vedlegg/${t.id}`} fw={500}>{t.name}</Anchor></Table.Td>
                  <Table.Td><Badge variant="light" color="gray">{formKindLabel(t.kind)}</Badge></Table.Td>
                  <Table.Td><Text size="sm">{t.disciplines.length ? t.disciplines.map(disciplineLabel).join(', ') : 'Alle fag'}</Text></Table.Td>
                  <Table.Td>{t.auto_add ? <Badge size="sm" variant="dot">Ja</Badge> : <Text size="sm" c="dimmed">–</Text>}</Table.Td>
                  <Table.Td>{t.is_active ? <Badge size="sm" color="green" variant="light">Aktiv</Badge> : <Badge size="sm" color="gray" variant="light">Inaktiv</Badge>}</Table.Td>
                  <Table.Td w={50}>
                    {isAdmin && (
                      <Menu position="bottom-end" withinPortal>
                        <Menu.Target><ActionIcon variant="subtle"><IconDots size={16} /></ActionIcon></Menu.Target>
                        <Menu.Dropdown>
                          <Menu.Item leftSection={<IconCopy size={14} />} onClick={() => copy(t)}>Kopier</Menu.Item>
                          <Menu.Item color="red" leftSection={<IconTrash size={14} />}
                            onClick={() => confirmDelete('vedleggsmalen', async () => { await softDelete('form_templates', t.id); refresh(); })}>Slett</Menu.Item>
                        </Menu.Dropdown>
                      </Menu>
                    )}
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table></Table.ScrollContainer>
        </Card>
      )}
      <FormModal opened={creating} onClose={() => setCreating(false)} title="Ny vedleggsmal"
        fields={[
          { key: 'name', label: 'Navn', type: 'text', required: true },
          { key: 'kind', label: 'Type', type: 'select', required: true, options: FORM_KINDS.map((k) => ({ value: k.value, label: `${k.label} – ${k.help}` })) },
        ]}
        initial={{ name: '', kind: 'table' }}
        onSubmit={async (v) => {
          const kind = v.kind as FormKind;
          const definition: FormDefinition = kind === 'checklist' ? { items: [] } : kind === 'detectors' ? { columns: DETECTOR_COLUMNS }
            : kind === 'table' ? { columns: [] } : { fields: [] };
          const t = await insertRow<FormTemplate>('form_templates', orgId, {
            name: v.name, kind, disciplines: [], auto_add: false, definition, sort_order: 1000, is_active: true,
          });
          refresh();
          nav(`/maler/vedlegg/${t.id}`);
        }} />
    </>
  );
}

function move<T>(list: T[], i: number, dir: -1 | 1): T[] {
  const j = i + dir;
  if (j < 0 || j >= list.length) return list;
  const next = [...list];
  [next[i], next[j]] = [next[j], next[i]];
  return next;
}

/** Rediger en vedleggsmal: navn, fag, automatisk, og felt/kolonner/spørsmål. */
export function FormTemplateDetailPage() {
  const { id = '' } = useParams();
  const { isAdmin } = useMe();
  const qc = useQueryClient();
  const t = useQuery({ queryKey: ['form_template', id], queryFn: () => q<FormTemplate>(supabase.from('form_templates').select('*').eq('id', id).single()) });
  const lists = useQuery({ queryKey: ['checklist_templates', 'navn'], queryFn: () => q<{ id: string; name: string }[]>(supabase.from('checklist_templates').select('id, name').is('deleted_at', null).order('name')) });
  const [draft, setDraft] = useState<FormTemplate | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (t.data) setDraft(structuredClone(t.data)); }, [t.data]);
  const dirty = useMemo(() => JSON.stringify(draft) !== JSON.stringify(t.data), [draft, t.data]);
  if (t.isLoading || !draft) return <Loading what="malen" />;

  // Detektorliste har kolonner som tabell (adresse, type, sone/sløyfe, plassering)
  const isTable = draft.kind === 'table' || draft.kind === 'detectors';
  const fieldList: FormField[] = (isTable ? draft.definition.columns : draft.definition.fields) ?? [];
  const setFields = (fields: FormField[]) =>
    setDraft((d) => (d ? { ...d, definition: isTable ? { ...d.definition, columns: fields } : { ...d.definition, fields } } : d));
  const items: ChecklistQuestion[] = draft.definition.items ?? [];
  const setItems = (list: ChecklistQuestion[]) => setDraft((d) => (d ? { ...d, definition: { ...d.definition, items: list } } : d));
  const ro = !isAdmin;
  // Ferdige rader (tabell): én per linje, fyller første kolonne
  const presetKey = draft.definition.preset_keys?.[0] ?? fieldList[0]?.key;
  const presetText = (draft.definition as FormDefinition & { preset_text?: string }).preset_text ?? (draft.definition.preset_rows ?? []).map((r) => (presetKey ? r[presetKey] : '') ?? '').join('\n');
  const setPresetText = (text: string) => setDraft((d) => (d ? { ...d, definition: { ...d.definition, preset_text: text } as FormDefinition } : d));

  async function save() {
    if (!draft!.name.trim()) return notifyError('Navn må fylles ut');
    // Nye felt får nøkkel fra etiketten; eksisterende nøkler beholdes (data er lagret på nøkkelen)
    const fixFields = (list: FormField[]) => {
      const taken: string[] = [];
      return list.filter((f) => f.label.trim()).map((f) => {
        const key = f.key || makeKey(f.label, taken);
        taken.push(key);
        return { ...f, key, options: f.type === 'select' ? (f.options ?? []).map((o) => o.trim()).filter(Boolean) : undefined };
      });
    };
    const definition: FormDefinition = draft!.kind === 'checklist'
      ? { items: (() => { const taken: string[] = []; return items.filter((x) => x.text.trim()).map((x) => { const key = x.key || makeKey(x.text.slice(0, 40), taken); taken.push(key); return { ...x, key }; }); })(), ...(draft!.definition.with_templates?.length ? { with_templates: draft!.definition.with_templates } : {}) }
      : isTable ? tableDefinition(draft!.definition, fixFields(fieldList)) : { ...draft!.definition, fields: fixFields(fieldList) };
    setBusy(true);
    try {
      await updateRow('form_templates', id, { name: draft!.name, disciplines: draft!.disciplines, auto_add: draft!.auto_add, is_active: draft!.is_active, definition });
      notifyOk('Malen er lagret');
      qc.invalidateQueries({ queryKey: ['form_template', id] });
      qc.invalidateQueries({ queryKey: ['form_templates'] });
    } catch (e) { notifyError(e); } finally { setBusy(false); }
  }

  return (
    <>
      <PageHeader title={draft.name || 'Vedleggsmal'} crumbs={[{ label: 'Maler', to: '/maler?fane=vedlegg' }, { label: 'Vedlegg' }]}
        subtitle={formKindLabel(draft.kind)}
        actions={isAdmin && <Button disabled={!dirty} loading={busy} onClick={save}>Lagre</Button>} />
      {ro && <Alert color="gray" mb="md">Kun admin kan endre maler.</Alert>}
      <Card withBorder mb="md">
        <Stack gap="sm">
          <TextInput label="Navn" value={draft.name} disabled={ro} onChange={(e) => { const v = e.currentTarget.value; setDraft((d) => (d ? { ...d, name: v } : d)); }} />
          <MultiSelect label="Fag" description="Tom = tilgjengelig for alle fag" data={DISCIPLINES} value={draft.disciplines} disabled={ro}
            onChange={(v) => setDraft((d) => (d ? { ...d, disciplines: v } : d))} clearable />
          <MultiSelect label="Følger med sjekklisten" description="Vedlegget legges til når en ny kontroll lages med en av disse malene" searchable clearable disabled={ro}
            data={(lists.data ?? []).map((x) => ({ value: x.id, label: x.name }))} value={draft.definition.with_templates ?? []}
            onChange={(v) => setDraft((d) => (d ? { ...d, definition: { ...d.definition, with_templates: v.length ? v : undefined } } : d))} />
          <Group>
            <Checkbox label="Legges til automatisk på nye kontroller i faget (når det ikke finnes en tidligere kontroll å kopiere fra)" checked={draft.auto_add} disabled={ro}
              onChange={(e) => { const v = e.currentTarget.checked; setDraft((d) => (d ? { ...d, auto_add: v } : d)); }} />
            <Switch label="Aktiv" checked={draft.is_active} disabled={ro} onChange={(e) => { const v = e.currentTarget.checked; setDraft((d) => (d ? { ...d, is_active: v } : d)); }} />
          </Group>
        </Stack>
      </Card>

      {draft.kind !== 'checklist' ? (
        <Card withBorder p={0}>
          <Table.ScrollContainer minWidth={760}><Table>
            <Table.Thead><Table.Tr>
              <Table.Th>{isTable ? 'Kolonne' : 'Felt'}</Table.Th><Table.Th w={150}>Type</Table.Th><Table.Th w={110}>Enhet</Table.Th>
              <Table.Th>Valg (kommaseparert, for valgliste)</Table.Th><Table.Th w={110} />
            </Table.Tr></Table.Thead>
            <Table.Tbody>
              {fieldList.map((f, i) => {
                const upd = (patch: Partial<FormField>) => setFields(fieldList.map((x, j) => (j === i ? { ...x, ...patch } : x)));
                return (
                  <Table.Tr key={i}>
                    <Table.Td><TextInput size="xs" value={f.label} disabled={ro} onChange={(e) => upd({ label: e.currentTarget.value })} /></Table.Td>
                    <Table.Td><Select size="xs" data={isTable ? FIELD_TYPES.filter((t) => t.value !== 'heading') : FIELD_TYPES} value={f.type} disabled={ro} allowDeselect={false} onChange={(v) => upd({ type: (v ?? 'text') as FormField['type'] })} /></Table.Td>
                    <Table.Td><TextInput size="xs" value={f.unit ?? ''} disabled={ro} onChange={(e) => upd({ unit: e.currentTarget.value || undefined })} /></Table.Td>
                    <Table.Td>
                      {f.type === 'select' && <TextInput size="xs" disabled={ro} value={(f.options ?? []).join(', ')} placeholder="F.eks. Røyk, Varme, Multi"
                        onChange={(e) => upd({ options: e.currentTarget.value.split(',') })} />}
                    </Table.Td>
                    <Table.Td>
                      {!ro && (
                        <Group gap={2} wrap="nowrap">
                          <Tooltip label="Flytt opp"><ActionIcon size="sm" variant="subtle" onClick={() => setFields(move(fieldList, i, -1))}><IconArrowUp size={14} /></ActionIcon></Tooltip>
                          <Tooltip label="Flytt ned"><ActionIcon size="sm" variant="subtle" onClick={() => setFields(move(fieldList, i, 1))}><IconArrowDown size={14} /></ActionIcon></Tooltip>
                          <Tooltip label="Slett"><ActionIcon size="sm" variant="subtle" color="red" onClick={() => setFields(fieldList.filter((_, j) => j !== i))}><IconTrash size={14} /></ActionIcon></Tooltip>
                        </Group>
                      )}
                    </Table.Td>
                  </Table.Tr>
                );
              })}
            </Table.Tbody>
          </Table></Table.ScrollContainer>
          {!ro && <Button m="sm" size="xs" variant="light" leftSection={<IconPlus size={14} />}
            onClick={() => setFields([...fieldList, { key: '', label: '', type: 'text' }])}>{isTable ? 'Ny kolonne' : 'Nytt felt'}</Button>}
          {isTable && <Text size="xs" c="dimmed" px="sm" pb="sm">Hver rad får i tillegg «{draft.definition.status_label ?? 'Status'}» ({Object.values(statusLabels(draft.definition)).join('/')}) og kan kobles til et avvik.</Text>}
          {draft.kind === 'table' && fieldList.length > 0 && (
            <Textarea m="sm" mt={0} label="Ferdige rader" autosize minRows={3} maxRows={14} disabled={ro} value={presetText}
              description={`Én per linje. Fyller kolonnen «${fieldList.find((f) => f.key === presetKey)?.label ?? fieldList[0].label}» når vedlegget legges til. Rader som ikke fylles ut videre, regnes som ikke relevante og kommer ikke med i rapporten.`}
              onChange={(e) => setPresetText(e.currentTarget.value)} />
          )}
        </Card>
      ) : (
        <Card withBorder p={0}>
          <Table.ScrollContainer minWidth={760}><Table>
            <Table.Thead><Table.Tr><Table.Th>Spørsmål</Table.Th><Table.Th w={130}>Svar</Table.Th><Table.Th w={110} /></Table.Tr></Table.Thead>
            <Table.Tbody>
              {items.map((it, i) => (
                <Table.Tr key={i}>
                  <Table.Td><TextInput size="xs" value={it.text} disabled={ro} onChange={(e) => { const v = e.currentTarget.value; setItems(items.map((x, j) => (j === i ? { ...x, text: v } : x))); }} /></Table.Td>
                  <Table.Td><Select size="xs" aria-label="Svartype" data={[{ value: 'janei', label: 'Ja/Nei' }, { value: 'text', label: 'Tekst' }]} value={it.type ?? 'janei'} disabled={ro} allowDeselect={false}
                    onChange={(v) => setItems(items.map((x, j) => (j === i ? { ...x, type: v === 'text' ? 'text' : undefined } : x)))} /></Table.Td>
                  <Table.Td>
                    {!ro && (
                      <Group gap={2} wrap="nowrap">
                        <ActionIcon size="sm" variant="subtle" onClick={() => setItems(move(items, i, -1))}><IconArrowUp size={14} /></ActionIcon>
                        <ActionIcon size="sm" variant="subtle" onClick={() => setItems(move(items, i, 1))}><IconArrowDown size={14} /></ActionIcon>
                        <ActionIcon size="sm" variant="subtle" color="red" onClick={() => setItems(items.filter((_, j) => j !== i))}><IconTrash size={14} /></ActionIcon>
                      </Group>
                    )}
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table></Table.ScrollContainer>
          {!ro && <Button m="sm" size="xs" variant="light" leftSection={<IconPlus size={14} />} onClick={() => setItems([...items, { key: '', text: '' }])}>Nytt spørsmål</Button>}
        </Card>
      )}
    </>
  );
}

/**
 * Tabellmal ved lagring: kolonner + ferdige rader. Ferdige rader skrives én per linje og fyller første kolonne;
 * de regnes som «ikke relevant» i rapporten til noe annet er fylt ut på raden.
 */
function tableDefinition(prev: FormDefinition, columns: FormField[]): FormDefinition {
  const { preset_text, ...rest } = prev as FormDefinition & { preset_text?: string };
  const out: FormDefinition = { ...rest, columns };
  if (preset_text === undefined || !columns.length) return out;
  const key = columns.some((c) => c.key === rest.preset_keys?.[0]) ? rest.preset_keys![0] : columns[0].key;
  const lines = preset_text.split('\n').map((l) => l.trim()).filter(Boolean);
  if (!lines.length) { delete out.preset_rows; delete out.preset_keys; return out; }
  return { ...out, preset_keys: [key], preset_rows: lines.map((l) => ({ [key]: l })) };
}
