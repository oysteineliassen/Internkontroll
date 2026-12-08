import { Anchor, ActionIcon, Alert, Badge, Button, Card, Group, Menu, Stack, Switch, Table, Text, Title, Tooltip } from '@mantine/core';
import { IconArrowDown, IconArrowUp, IconCopy, IconDatabase, IconDots, IconEdit, IconPlus, IconTrash } from '@tabler/icons-react';
import { BankPickerModal } from './Bank';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Tabs } from '@mantine/core';
import { FormTemplatesTab } from './FormTemplates';
import { FormModal, type Field } from '../components/FormModal';
import { PageHeader, confirmDelete, notifyError, notifyOk, Loading } from '../components/Ui';
import { useMe } from '../lib/auth';
import { blanksToNull, insertRow, softDelete, updateRow } from '../lib/db';
import { DISCIPLINES, MEASUREMENT_TYPES, SEVERITIES, disciplineLabel, severityLabel } from '../lib/labels';
import { q, useTemplates } from '../lib/queries';
import { supabase } from '../lib/supabase';
import type { ChecklistItem, ChecklistTemplate } from '../lib/types';

const templateFields: Field[] = [
  { key: 'discipline', label: 'Fag', type: 'select', options: DISCIPLINES, required: true },
  { key: 'name', label: 'Navn', type: 'text', required: true },
  { key: 'description', label: 'Beskrivelse', type: 'textarea' },
  { key: 'is_active', label: 'Aktiv (kan velges i appen)', type: 'checkbox' },
];

const itemFields: Field[] = [
  { key: 'section', label: 'Seksjon / overskrift', type: 'text', placeholder: 'F.eks. «Fordeling»' },
  { key: 'text', label: 'Sjekkpunkt', type: 'textarea', required: true },
  { key: 'regulation_ref', label: 'Forskriftshenvisning', type: 'text', placeholder: 'F.eks. «FEL § 10 / NEK 400-4-41»' },
  { key: 'guidance', label: 'Veiledning til tekniker', type: 'textarea' },
  { key: 'default_deviation_title', label: 'Avvikstekst (påstand)', type: 'text', placeholder: 'F.eks. «Branndetektor er skadet»', description: 'Første linje når tekniker oppretter avvik fra punktet. Tom = sjekkpunktteksten brukes.' },
  { key: 'default_deviation_action', label: 'Standard tiltak', type: 'textarea' },
  { key: 'default_severity', label: 'Standard alvorlighetsgrad', type: 'select', options: SEVERITIES, clearable: true },
  { key: 'measurement_type', label: 'Måling', type: 'select', options: MEASUREMENT_TYPES, required: true },
  { key: 'measurement_unit', label: 'Enhet', type: 'text', placeholder: 'MΩ, ms, lux, dB(A), °C …' },
  { key: 'limit_min', label: 'Grenseverdi min', type: 'number', decimal: true, description: 'Lavere måling markeres som utenfor grensen' },
  { key: 'limit_max', label: 'Grenseverdi maks', type: 'number', decimal: true },
];

const useItemCounts = () => useQuery({
  queryKey: ['template_item_counts'],
  queryFn: async () => {
    const rows = await q<{ template_id: string; default_deviation_title: string | null }[]>(
      supabase.from('checklist_items').select('template_id, default_deviation_title').is('deleted_at', null));
    const counts: Record<string, number> = {};
    const missing: Record<string, number> = {};
    for (const r of rows) {
      counts[r.template_id] = (counts[r.template_id] ?? 0) + 1;
      if (!r.default_deviation_title?.trim()) missing[r.template_id] = (missing[r.template_id] ?? 0) + 1;
    }
    return { counts, missing };
  },
});

export function TemplatesPage() {
  const { orgId, isAdmin } = useMe();
  const qc = useQueryClient();
  const nav = useNavigate();
  const templates = useTemplates();
  const counts = useItemCounts();
  const [creating, setCreating] = useState(false);
  const [params, setParams] = useSearchParams();
  const tab = params.get('fane') === 'vedlegg' ? 'vedlegg' : 'sjekklister';

  const grouped = useMemo(() => DISCIPLINES.map((d) => ({ ...d, list: (templates.data ?? []).filter((t) => t.discipline === d.value) })), [templates.data]);
  const refresh = () => { qc.invalidateQueries({ queryKey: ['templates'] }); qc.invalidateQueries({ queryKey: ['template_item_counts'] }); };

  async function copyTemplate(t: ChecklistTemplate) {
    try {
      const copy = await insertRow<ChecklistTemplate>('checklist_templates', orgId, {
        discipline: t.discipline, name: `${t.name} (kopi)`, description: t.description, version: 1, is_active: false,
      });
      const items = await q<ChecklistItem[]>(supabase.from('checklist_items').select('*').eq('template_id', t.id).is('deleted_at', null).order('sort_order'));
      for (const it of items) {
        const { id, org_id, created_at, updated_at, updated_by, client_updated_at, deleted_at, template_id, ...rest } = it;
        void id; void org_id; void created_at; void updated_at; void updated_by; void client_updated_at; void deleted_at; void template_id;
        await insertRow('checklist_items', orgId, { ...rest, template_id: copy.id });
      }
      notifyOk('Malen er kopiert (inaktiv til du aktiverer den)');
      refresh();
      nav(`/maler/${copy.id}`);
    } catch (e) { notifyError(e); }
  }

  return (
    <>
      <PageHeader title="Maler"
        subtitle="Sjekklister brukes når kontroller planlegges/startes. Vedlegg er skjemaer og lister som følger kontrollen."
        actions={isAdmin && tab === 'sjekklister' && <Button leftSection={<IconPlus size={16} />} onClick={() => setCreating(true)}>Ny mal</Button>} />
      <Tabs value={tab} onChange={(v) => setParams(v === 'vedlegg' ? { fane: 'vedlegg' } : {})} mb="md">
        <Tabs.List>
          <Tabs.Tab value="sjekklister">Sjekklister</Tabs.Tab>
          <Tabs.Tab value="vedlegg">Vedlegg</Tabs.Tab>
        </Tabs.List>
      </Tabs>
      {tab === 'vedlegg' ? <FormTemplatesTab /> : <>
      <Alert color="yellow" mb="md">
        Startmalene er et utgangspunkt. Forskriftshenvisninger, grenseverdier og standardtekster må kvalitetssikres før bruk.
      </Alert>
      {!isAdmin && <Alert color="gray" mb="md">Kun admin kan endre maler.</Alert>}
      {templates.isLoading ? <Loading what="maler" /> : (
        <Stack>
          {grouped.filter((g) => g.list.length > 0).map((g) => (
            <Card key={g.value} withBorder>
              <Title order={4} mb="xs">{g.label}</Title>
              {g.list.length === 0 ? <Text c="dimmed" size="sm">Ingen maler</Text> : (
                <Table>
                  <Table.Tbody>
                    {g.list.map((t) => (
                      <Table.Tr key={t.id}>
                        <Table.Td>
                          <Anchor component={Link} to={`/maler/${t.id}`} fw={500}>{t.name}</Anchor>
                          {!!counts.data?.missing[t.id] && <Badge ml="xs" size="xs" color="orange" variant="light">{counts.data.missing[t.id]} mangler avvikstekst</Badge>}
                        </Table.Td>
                        <Table.Td w={110}><Text size="sm" c="dimmed">{counts.data?.counts[t.id] ?? 0} punkter</Text></Table.Td>
                        <Table.Td w={80}><Text size="sm" c="dimmed">v{t.version}</Text></Table.Td>
                        <Table.Td w={110}>
                          <Switch size="sm" label={t.is_active ? 'Aktiv' : 'Inaktiv'} checked={t.is_active} disabled={!isAdmin}
                            onChange={async (e) => { try { await updateRow('checklist_templates', t.id, { is_active: e.currentTarget.checked }); refresh(); } catch (err) { notifyError(err); } }} />
                        </Table.Td>
                        <Table.Td w={50}>
                          {isAdmin && (
                            <Menu position="bottom-end">
                              <Menu.Target><ActionIcon variant="subtle"><IconDots size={16} /></ActionIcon></Menu.Target>
                              <Menu.Dropdown>
                                <Menu.Item leftSection={<IconCopy size={14} />} onClick={() => copyTemplate(t)}>Kopier</Menu.Item>
                                <Menu.Item color="red" leftSection={<IconTrash size={14} />}
                                  onClick={() => confirmDelete('malen', async () => { await softDelete('checklist_templates', t.id); refresh(); })}>Slett</Menu.Item>
                              </Menu.Dropdown>
                            </Menu>
                          )}
                        </Table.Td>
                      </Table.Tr>
                    ))}
                  </Table.Tbody>
                </Table>
              )}
            </Card>
          ))}
          {grouped.some((g) => g.list.length === 0) && (
            <Text size="sm" c="dimmed">
              Ingen maler for: {grouped.filter((g) => g.list.length === 0).map((g) => g.label).join(', ')}.
              {isAdmin ? ' Bruk «Ny mal» for å lage en.' : ''}
            </Text>
          )}
        </Stack>
      )}
      </>}
      <FormModal opened={creating} onClose={() => setCreating(false)} title="Ny mal" fields={templateFields}
        initial={{ discipline: 'elektro', name: '', description: '', is_active: true }}
        onSubmit={async (v) => {
          const t = await insertRow<ChecklistTemplate>('checklist_templates', orgId, { ...blanksToNull(v), version: 1 });
          refresh();
          nav(`/maler/${t.id}`);
        }} />
    </>
  );
}

export function TemplateDetailPage() {
  const { id = '' } = useParams();
  const { orgId, isAdmin } = useMe();
  const qc = useQueryClient();
  const template = useQuery({
    queryKey: ['template', id],
    queryFn: () => q<ChecklistTemplate>(supabase.from('checklist_templates').select('*').eq('id', id).single()),
  });
  const items = useQuery({
    queryKey: ['template_items', id],
    queryFn: () => q<ChecklistItem[]>(supabase.from('checklist_items').select('*').eq('template_id', id).is('deleted_at', null).order('sort_order')),
  });
  const [editHeader, setEditHeader] = useState(false);
  const [editing, setEditing] = useState<ChecklistItem | 'new' | null>(null);
  const [busy, setBusy] = useState(false);
  const [picking, setPicking] = useState(false);

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['template', id] });
    qc.invalidateQueries({ queryKey: ['template_items', id] });
    qc.invalidateQueries({ queryKey: ['templates'] });
    qc.invalidateQueries({ queryKey: ['template_item_counts'] });
  };

  /** Øk versjonsnummer ved endring i punktene, så det er synlig at malen er endret. */
  async function bumpVersion() {
    if (template.data) await updateRow('checklist_templates', id, { version: template.data.version + 1 });
  }

  async function move(index: number, dir: -1 | 1) {
    const list = items.data ?? [];
    const a = list[index];
    const b = list[index + dir];
    if (!a || !b) return;
    setBusy(true);
    try {
      // Normaliser rekkefølgen (10, 20, 30 …) og bytt de to punktene
      const reordered = [...list];
      reordered[index] = b;
      reordered[index + dir] = a;
      for (let i = 0; i < reordered.length; i++) {
        const want = (i + 1) * 10;
        if (reordered[i].sort_order !== want) await updateRow('checklist_items', reordered[i].id, { sort_order: want });
      }
      await bumpVersion();
      refresh();
    } catch (e) { notifyError(e); } finally { setBusy(false); }
  }

  if (template.isLoading) return <Loading what="malen" />;
  const t = template.data;
  if (!t) return <Text c="red">Fant ikke malen</Text>;

  let lastSection: string | null = null;

  return (
    <>
      <PageHeader title={t.name}
        crumbs={[{ label: 'Sjekklistemaler', to: '/maler' }, { label: disciplineLabel(t.discipline) }]}
        subtitle={<>{t.description} · v{t.version} · {t.is_active ? <Badge size="xs">Aktiv</Badge> : <Badge size="xs" color="gray">Inaktiv</Badge>}</>}
        actions={isAdmin && <>
          <Button variant="default" leftSection={<IconEdit size={16} />} onClick={() => setEditHeader(true)}>Rediger mal</Button>
          <Button variant="default" leftSection={<IconDatabase size={16} />} onClick={() => setPicking(true)}>Legg til fra banken</Button>
          <Button leftSection={<IconPlus size={16} />} onClick={() => setEditing('new')}>Nytt punkt</Button>
        </>} />
      <BankPickerModal opened={picking} onClose={() => setPicking(false)} templateId={id} discipline={t.discipline} existing={items.data ?? []}
        onAdded={() => { void bumpVersion().then(refresh); }} />
      <Alert color="blue" mb="md">
        Endringer gjelder kun kontroller som startes etter at appen er synkronisert. Kontroller som allerede er startet, har sin egen kopi av punktene.
      </Alert>
      <Card withBorder p={0}>
        <Table.ScrollContainer minWidth={800}>
          <Table striped>
            <Table.Thead>
              <Table.Tr>
                <Table.Th w={40}>#</Table.Th><Table.Th>Sjekkpunkt</Table.Th><Table.Th>Henvisning</Table.Th>
                <Table.Th>Måling</Table.Th><Table.Th>Avvikstekst</Table.Th>{isAdmin && <Table.Th w={130} />}
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {(items.data ?? []).map((it, i) => {
                const header = it.section && it.section !== lastSection ? it.section : null;
                lastSection = it.section;
                return [
                  header && (
                    <Table.Tr key={`s-${it.id}`}><Table.Td colSpan={isAdmin ? 6 : 5}><Text fw={600} c="blue.7">{header}</Text></Table.Td></Table.Tr>
                  ),
                  <Table.Tr key={it.id}>
                    <Table.Td>{i + 1}</Table.Td>
                    <Table.Td>
                      <Text size="sm">{it.text}</Text>
                      {it.guidance && <Text size="xs" c="dimmed">{it.guidance}</Text>}
                    </Table.Td>
                    <Table.Td><Text size="sm">{it.regulation_ref ?? '–'}</Text></Table.Td>
                    <Table.Td>
                      <Text size="sm">
                        {it.measurement_type === 'none' ? '–' : it.measurement_type === 'text' ? 'Tekst' : `Tall ${it.measurement_unit ?? ''}`}
                        {(it.limit_min != null || it.limit_max != null) && (
                          <Text span size="xs" c="dimmed"> ({it.limit_min != null ? `≥ ${it.limit_min}` : ''}{it.limit_min != null && it.limit_max != null ? ', ' : ''}{it.limit_max != null ? `≤ ${it.limit_max}` : ''})</Text>
                        )}
                      </Text>
                    </Table.Td>
                    <Table.Td>
                      {it.default_deviation_title?.trim()
                        ? <Text size="sm">{it.default_deviation_title}</Text>
                        : <Badge size="xs" color="orange" variant="light">Mangler avvikstekst</Badge>}
                      {it.default_severity && <Text size="xs" c="dimmed">{severityLabel(it.default_severity)}</Text>}
                    </Table.Td>
                    {isAdmin && (
                      <Table.Td>
                        <Group gap={2} wrap="nowrap">
                          <Tooltip label="Flytt opp"><ActionIcon variant="subtle" disabled={busy || i === 0} onClick={() => move(i, -1)}><IconArrowUp size={16} /></ActionIcon></Tooltip>
                          <Tooltip label="Flytt ned"><ActionIcon variant="subtle" disabled={busy || i === (items.data!.length - 1)} onClick={() => move(i, 1)}><IconArrowDown size={16} /></ActionIcon></Tooltip>
                          <Tooltip label="Rediger"><ActionIcon variant="subtle" onClick={() => setEditing(it)}><IconEdit size={16} /></ActionIcon></Tooltip>
                          <Tooltip label="Slett"><ActionIcon variant="subtle" color="red"
                            onClick={() => confirmDelete('punktet', async () => { await softDelete('checklist_items', it.id); await bumpVersion(); refresh(); })}><IconTrash size={16} /></ActionIcon></Tooltip>
                        </Group>
                      </Table.Td>
                    )}
                  </Table.Tr>,
                ];
              })}
              {(items.data ?? []).length === 0 && <Table.Tr><Table.Td colSpan={6}><Text c="dimmed" ta="center" py="md">Ingen punkter ennå</Text></Table.Td></Table.Tr>}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
      </Card>

      <FormModal opened={editHeader} onClose={() => setEditHeader(false)} title="Rediger mal" fields={templateFields}
        initial={{ discipline: t.discipline, name: t.name, description: t.description ?? '', is_active: t.is_active }}
        onSubmit={async (v) => { await updateRow('checklist_templates', id, blanksToNull(v)); refresh(); }} />

      <FormModal opened={editing != null} onClose={() => setEditing(null)}
        title={editing === 'new' ? 'Nytt sjekkpunkt' : 'Rediger sjekkpunkt'} fields={itemFields}
        initial={editing && editing !== 'new'
          ? { ...editing, default_severity: editing.default_severity != null ? String(editing.default_severity) : null }
          : { measurement_type: 'none', section: (items.data ?? []).at(-1)?.section ?? '' }}
        onSubmit={async (raw) => {
          const v = blanksToNull(raw);
          const values = {
            section: v.section, text: v.text, regulation_ref: v.regulation_ref, guidance: v.guidance,
            default_deviation_title: v.default_deviation_title, default_deviation_action: v.default_deviation_action,
            default_severity: v.default_severity != null ? Number(v.default_severity) : null,
            measurement_type: v.measurement_type ?? 'none',
            measurement_unit: v.measurement_type === 'none' ? null : v.measurement_unit,
            limit_min: v.measurement_type === 'number' ? v.limit_min : null,
            limit_max: v.measurement_type === 'number' ? v.limit_max : null,
          };
          if (editing === 'new') {
            const maxOrder = Math.max(0, ...(items.data ?? []).map((x) => x.sort_order));
            await insertRow('checklist_items', orgId, { ...values, template_id: id, sort_order: maxOrder + 10 });
          } else if (editing) {
            await updateRow('checklist_items', editing.id, values);
          }
          await bumpVersion();
          refresh();
        }} />
    </>
  );
}
