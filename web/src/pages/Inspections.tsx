import { Anchor, Button, Card, Checkbox, Chip, Grid, Group, Modal, NumberInput, Select, Stack, Table, Text, TextInput, Textarea } from '@mantine/core';
import { CardTable } from '../components/CardTable';
import { useShowMore } from '../components/ShowMore';
import { DateInput } from '@mantine/dates';
import { IconPlus } from '@tabler/icons-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import dayjs from 'dayjs';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { InspectionBulkMenu } from '../components/InspectionBulk';
import { useTwoLevelSort, type SortDef } from '../components/TwoLevelSort';
import { IntervalInput } from '../components/IntervalInput';
import { NewInstallationCard } from '../components/NewInstallation';
import { InspectionStatusBadge, inspectionEdge, inspectionRowBg, PageHeader, PlaceText, notifyError, notifyOk, Loading } from '../components/Ui';
import { useDeviations } from './Deviations';

/** Fargestripe per status: grå = planlagt, rød = pågår, grønn = fullført. */
import { useMe } from '../lib/auth';
import { createPlannedInspection } from '../lib/inspections';
import { addInitialForms } from '../lib/forms';
import { MONTHS, controlNumber, intervalLabel, disciplineLabel, fmtDate, inspectionNumber, plannedLabel } from '../lib/labels';
import { PLACE_SELECT, placeLabel, profileName, q, useInstallationsWithPlace, useProfiles, useTemplates } from '../lib/queries';
import { inScope, useScope } from '../lib/scope';
import { supabase } from '../lib/supabase';
import type { Inspection, InstallationWithPlace } from '../lib/types';
import { useSchedule } from './Schedule';

export type InspectionWithPlace = Inspection & { installations: InstallationWithPlace | null };

export const useInspections = () =>
  useQuery({
    queryKey: ['inspections', 'all'],
    queryFn: () => q<InspectionWithPlace[]>(
      supabase.from('inspections').select(`*, installations(${PLACE_SELECT})`).is('deleted_at', null).order('created_at', { ascending: false }),
    ),
  });

/** Sorteringsdato: utført → startet → planlagt. */
type ListCtx = { devCount: Record<string, number>; who: (id: string | null) => string };
const STATUS_RANK: Record<string, number> = { utkast: 0, planlagt: 1, fullfort: 2 };
const plannedKey = (k: Inspection) => k.planned_date ?? (k.planned_year ? `${k.planned_year}-${String(k.planned_month ?? 1).padStart(2, '0')}` : '');
const byText = (x: string, y: string) => (!x ? 1 : !y ? -1 : x.localeCompare(y, 'nb', { numeric: true })); // tomme sist
/** Sorteringer for kontrollisten. Standard: status, deretter navn. */
const LIST_SORTS = {
  status: { label: 'Status', cmp: (a: Inspection, b: Inspection) => (STATUS_RANK[a.status] ?? 9) - (STATUS_RANK[b.status] ?? 9) },
  navn: { label: 'Kontroll (navn)', cmp: (a: Inspection, b: Inspection) => byText(`${controlNumber(a)} ${a.title ?? ''}`, `${controlNumber(b)} ${b.title ?? ''}`) },
  sted: { label: 'Sted', cmp: (a: Inspection & { installations?: InstallationWithPlace | null }, b: Inspection & { installations?: InstallationWithPlace | null }) => byText(a.installations ? placeLabel(a.installations) : '', b.installations ? placeLabel(b.installations) : '') },
  planlagt: { label: 'Planlagt (først)', cmp: (a: Inspection, b: Inspection) => byText(plannedKey(a), plannedKey(b)) },
  utfort: { label: 'Utført (nyest)', cmp: (a: Inspection, b: Inspection) => (b.completed_at ?? '').localeCompare(a.completed_at ?? '') },
  dato: { label: 'Dato (nyest)', cmp: (a: Inspection, b: Inspection) => whenOf(b).localeCompare(whenOf(a)) },
  avvik: { label: 'Avvik (flest)', cmp: (a: Inspection, b: Inspection, c: ListCtx) => (c.devCount[b.id] ?? 0) - (c.devCount[a.id] ?? 0) },
  utfores: { label: 'Utføres av', cmp: (a: Inspection, b: Inspection, c: ListCtx) => byText(a.performed_by ? c.who(a.performed_by) : '', b.performed_by ? c.who(b.performed_by) : '') },
  ansvarlig: { label: 'Ansvarlig', cmp: (a: Inspection, b: Inspection, c: ListCtx) => byText(a.responsible_id ? c.who(a.responsible_id) : '', b.responsible_id ? c.who(b.responsible_id) : '') },
} satisfies Record<string, SortDef<Inspection, ListCtx>>;
type ListSort = keyof typeof LIST_SORTS;

const whenOf = (k: Inspection) =>
  k.completed_at ?? k.started_at ?? k.planned_date ?? (k.planned_year ? `${k.planned_year}-${String(k.planned_month ?? 1).padStart(2, '0')}-01` : k.created_at ?? '');

export function InspectionsPage() {
  const nav = useNavigate();
  const { scope } = useScope();
  const profiles = useProfiles();
  const inspections = useInspections();
  // Statusene som vises (huk av). Standard: pågår og fullført – planlagte må velges.
  const [shown, setShown] = useState<string[]>(() => {
    try { const s = JSON.parse(localStorage.getItem('ik.kontroller.vis') ?? 'null'); if (Array.isArray(s)) return s; } catch { /* ignorer */ }
    return ['utkast', 'fullfort'];
  });
  const setShownSaved = (v: string[]) => { setShown(v); try { localStorage.setItem('ik.kontroller.vis', JSON.stringify(v)); } catch { /* ignorer */ } };
  const [creating, setCreating] = useState(false);
  const deviations = useDeviations();
  const devCount = useMemo(() => {
    const m: Record<string, number> = {};
    for (const d of deviations.data ?? []) if (d.inspection_id) m[d.inspection_id] = (m[d.inspection_id] ?? 0) + 1;
    return m;
  }, [deviations.data]);

  const { sort, compare, selects, th } = useTwoLevelSort<Inspection, ListCtx, ListSort>('ik.kontroller.sort', LIST_SORTS, ['status', 'navn']);
  const rows = useMemo(() => {
    const ctx: ListCtx = { devCount, who: (id) => profileName(profiles.data, id) };
    return (inspections.data ?? [])
      .filter((k) => inScope(scope, k.installations))
      .filter((k) => shown.includes(k.status))
      .sort((a, b) => compare(a, b, ctx) || whenOf(b).localeCompare(whenOf(a)) || (b.number ?? 0) - (a.number ?? 0));
  }, [inspections.data, scope, shown, sort, devCount, profiles.data]);
  // Flervalg: avkrysning per rad + handlingsmeny
  const [selIds, setSelIds] = useState<string[]>([]);
  const selSet = useMemo(() => new Set(selIds), [selIds]);
  const selected = useMemo(() => rows.filter((k) => selSet.has(k.id)), [rows, selSet]);
  const { shown: visible, more } = useShowMore(rows);
  const toggleSel = (id: string) => setSelIds((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  const allSel = rows.length > 0 && selected.length === rows.length;
  const counts = useMemo(() => {
    const m: Record<string, number> = {};
    for (const k of inspections.data ?? []) if (inScope(scope, k.installations)) m[k.status] = (m[k.status] ?? 0) + 1;
    return m;
  }, [inspections.data, scope]);
  const countOf = (st: string) => counts[st] ?? 0;

  return (
    <>
      <PageHeader title="Kontroller" subtitle="Planlegg kontroller her – teknikeren utfører dem i appen etter synk"
        actions={<><Button leftSection={<IconPlus size={16} />} onClick={() => setCreating(true)}>Ny kontroll</Button></>} />
      <Chip.Group multiple value={shown} onChange={setShownSaved}>
        <Group gap="xs" mb="md" justify="space-between">
          <Group gap="xs">
            <Text size="sm" c="dimmed">Vis:</Text>
            {[['planlagt', 'Planlagt'], ['utkast', 'Pågår'], ['fullfort', 'Fullført']].map(([v, l]) => (
              <Chip key={v} value={v} variant="outline">{l} ({countOf(v)})</Chip>
            ))}
          </Group>
          <Group gap="xs">
            {selects}
            <InspectionBulkMenu selected={selected} all={rows} setSelected={setSelIds} />
          </Group>
        </Group>
      </Chip.Group>
      {inspections.isLoading ? <Loading what="kontroller" /> : (
        <Card withBorder p={0}>
          <CardTable minWidth={900}>
            <Table highlightOnHover>
              <Table.Thead><Table.Tr>
                <Table.Th w={40}>
                  <Checkbox size="sm" aria-label="Velg alle" checked={allSel} indeterminate={selected.length > 0 && !allSel}
                    onChange={() => setSelIds(allSel ? [] : rows.map((k) => k.id))} />
                </Table.Th>
                {th('navn', 'Kontroll')}{th('sted', 'Sted')}{th('status', 'Status')}
                {th('planlagt', 'Planlagt')}{th('utfort', 'Utført')}{th('avvik', 'Avvik', { ta: 'right' })}{th('utfores', 'Utføres av')}{th('ansvarlig', 'Ansvarlig')}
              </Table.Tr></Table.Thead>
              <Table.Tbody>
                {visible.map((k) => (
                  <Table.Tr key={k.id} style={{ cursor: 'pointer', background: selSet.has(k.id) ? 'var(--mantine-color-blue-light)' : inspectionRowBg(k.status) }} onClick={() => nav(`/kontroller/${k.id}`)}>
                    <Table.Td style={{ borderLeft: inspectionEdge(k.status), cursor: 'default' }} onClick={(e) => { e.stopPropagation(); toggleSel(k.id); }}>
                      <Checkbox size="sm" aria-label={`Velg ${controlNumber(k)}`} checked={selSet.has(k.id)} onChange={() => toggleSel(k.id)} onClick={(e) => e.stopPropagation()} />
                    </Table.Td>
                    <Table.Td style={{ maxWidth: 300 }}>
                      <Text size="sm" fw={600} lineClamp={1}>{controlNumber(k)} {k.title ?? 'Kontroll'}</Text>
                      <Text size="xs" c="dimmed">Id {k.number ?? 'ny'}{(k.project_number ?? k.case_number) ? ` · prosjektnr. ${k.project_number ?? k.case_number}` : ''}{k.interval_months ? ` · gjentas ${intervalLabel(k.interval_months)}` : ''}</Text>
                    </Table.Td>
                    <Table.Td style={{ maxWidth: 280 }}><PlaceText place={k.installations} /></Table.Td>
                    <Table.Td><InspectionStatusBadge status={k.status} /></Table.Td>
                    <Table.Td style={{ whiteSpace: 'nowrap' }}>{plannedLabel(k)}</Table.Td>
                    <Table.Td>{fmtDate(k.completed_at)}</Table.Td>
                    {devCount[k.id]
                      ? <Table.Td ta="right" className="ik-devcell" role="button" title="Vis avvikene fra denne kontrollen" onClick={(e) => { e.stopPropagation(); nav(`/avvik?kontroll=${k.id}&status=&kt=${encodeURIComponent(`${controlNumber(k)} ${k.title ?? 'Kontroll'}`)}`); }}><Text span fw={600} c="blue">{devCount[k.id]}</Text></Table.Td>
                      : <Table.Td ta="right">–</Table.Td>}
                    <Table.Td>{profileName(profiles.data, k.performed_by)}</Table.Td>
                    <Table.Td>{profileName(profiles.data, k.responsible_id)}</Table.Td>
                  </Table.Tr>
                ))}
                {rows.length === 0 && <Table.Tr><Table.Td colSpan={9}><Text c="dimmed" ta="center" py="md">{shown.length ? 'Ingen kontroller' : 'Huk av hvilke kontroller som skal vises'}</Text></Table.Td></Table.Tr>}
              </Table.Tbody>
            </Table>
          </CardTable>
          {more}
        </Card>
      )}
      <PlanInspectionModal opened={creating} onClose={() => setCreating(false)} />
    </>
  );
}

/** «Ny kontroll» – planlegging fra nettsiden. installation låser anlegget (fra anleggssiden). */
export function PlanInspectionModal({ opened, onClose, installation }: { opened: boolean; onClose: () => void; installation?: InstallationWithPlace }) {
  const { orgId, userId } = useMe();
  const qc = useQueryClient();
  const nav = useNavigate();
  const { scope } = useScope();
  const installations = useInstallationsWithPlace();
  const templates = useTemplates();
  const profiles = useProfiles();
  const schedule = useSchedule();
  const now = dayjs();

  const initial = () => ({
    installation_id: installation?.id ?? (scope.kind === 'installation' ? scope.id : null),
    template_id: null as string | null, title: '', planned_year: now.year(), planned_month: now.month() + 1,
    planned_date: null as string | null, performed_by: userId as string | null, responsible_id: null as string | null,
    observer_id: null as string | null, hour_estimate: null as number | null, is_self_check: false,
    comment: '', declaration: '', schedule_task_id: null as string | null, interval_months: null as number | null,
  });
  const [v, setV] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [addingInst, setAddingInst] = useState(false);
  const set = <K extends keyof ReturnType<typeof initial>>(k: K, val: ReturnType<typeof initial>[K]) => setV((s) => ({ ...s, [k]: val }));

  const inst = installation ?? (installations.data ?? []).find((i) => i.id === v.installation_id);
  const instOptions = useMemo(() => (installations.data ?? [])
    .filter((i) => showAll || inScope(scope, i) || i.id === v.installation_id)
    .map((i) => ({ value: i.id, label: `${placeLabel(i)} (${disciplineLabel(i.discipline)})` }))
    .sort((a, b) => a.label.localeCompare(b.label, 'nb')), [installations.data, scope, v.installation_id, showAll]);

  // Maler for anleggets fag øverst; alle andre aktive maler kan også velges
  const activeTpl = (templates.data ?? []).filter((t) => t.is_active);
  const tplOptions = activeTpl.filter((t) => !inst || t.discipline === inst.discipline).map((t) => ({ value: t.id, label: t.name }));
  const otherTpl = inst ? activeTpl.filter((t) => t.discipline !== inst.discipline)
    .sort((a, b) => disciplineLabel(a.discipline).localeCompare(disciplineLabel(b.discipline), 'nb') || a.name.localeCompare(b.name, 'nb'))
    .map((t) => ({ value: t.id, label: `${t.name} (${disciplineLabel(t.discipline)})` })) : [];
  const tplData = inst && otherTpl.length
    ? [...(tplOptions.length ? [{ group: `Maler for ${disciplineLabel(inst.discipline).toLowerCase()}`, items: tplOptions }] : []), { group: 'Andre maler', items: otherTpl }]
    : tplOptions;
  const staff = (profiles.data ?? []).filter((p) => p.active && p.role !== 'forvalter').map((p) => ({ value: p.id, label: p.full_name || p.email || p.id }));
  const tasks = (schedule.data ?? []).filter((t) => t.installation_id === v.installation_id && t.active)
    .map((t) => ({ value: t.id, label: `${t.title} (forfall ${fmtDate(t.next_due)})` }));

  // Velg mal automatisk når anlegget bare har én
  useEffect(() => {
    if (!v.template_id && tplOptions.length === 1) set('template_id', tplOptions[0].value);
  }, [tplOptions.length, v.installation_id]);

  async function save() {
    if (!v.installation_id) return notifyError('Velg anlegg');
    if (!v.template_id) return notifyError('Velg kontrollmal');
    setBusy(true);
    try {
      const k = await createPlannedInspection(orgId, {
        ...v, installation_id: v.installation_id, template_id: v.template_id,
        title: v.title.trim(), comment: v.comment.trim() || null, declaration: v.declaration.trim() || null,
      });
      // Vedlegg: kopi fra forrige kontroll på anlegget, ellers standardvedlegg for faget
      let forms = 0;
      try { forms = await addInitialForms(orgId, k.id, k.installation_id, inst?.discipline ?? '', v.template_id); }
      catch (e) { notifyError(new Error(`Kontrollen er planlagt, men vedleggene kunne ikke legges til: ${e instanceof Error ? e.message : e}`)); }
      notifyOk(`Kontroll ${inspectionNumber(k)} er planlagt${forms ? ` med ${forms} vedlegg` : ''}`);
      qc.invalidateQueries({ queryKey: ['inspections'] });
      onClose();
      nav(`/kontroller/${k.id}`);
    } catch (e) { notifyError(e); } finally { setBusy(false); }
  }

  return (
    <Modal opened={opened} onClose={onClose} title="Ny kontroll" size="xl">
      <Stack gap="sm">
        {installation
          ? <Text size="sm"><b>Anlegg:</b> {placeLabel(installation)}</Text>
          : <>
              <Select label="Anlegg" required searchable data={instOptions} value={v.installation_id}
                nothingFoundMessage="Ingen anlegg"
                disabled={installations.isPending} placeholder={installations.isPending ? 'Henter anlegg …' : instOptions.length === 0 ? 'Ingen anlegg her – se under' : 'Velg anlegg'}
                onChange={(x) => setV((s) => ({ ...s, installation_id: x, template_id: null, schedule_task_id: null }))}
                description={scope.kind !== 'all' && !showAll ? `Viser anlegg i «${scope.label}»` : undefined} />
              {scope.kind !== 'all' && (
                <Checkbox size="xs" label="Vis anlegg for alle kunder" checked={showAll} onChange={(e) => setShowAll(e.currentTarget.checked)} />
              )}
              {/* Ingen anlegg her (ny kunde/bygg): opprett kunde, bygg og anlegg rett i vinduet */}
              {(addingInst || (installations.isSuccess && instOptions.length === 0 && !showAll)) ? (
                <NewInstallationCard scope={scope}
                  intro={instOptions.length === 0 ? (scope.kind === 'building' ? 'Bygget har ingen anlegg ennå. Opprett det her:' : scope.kind === 'customer' ? 'Kunden har ingen anlegg ennå. Opprett bygg og anlegg her:' : 'Ingen anlegg ennå. Opprett kunde, bygg og anlegg her:') : undefined}
                  onCreated={(instId) => { setAddingInst(false); setShowAll(true); setV((s) => ({ ...s, installation_id: instId, template_id: null, schedule_task_id: null })); }} />
              ) : (
                <Anchor component="button" type="button" size="sm" onClick={() => setAddingInst(true)} style={{ alignSelf: 'flex-start' }}>+ Nytt anlegg</Anchor>
              )}
            </>}
        <Select label="Kontrollmal" required searchable data={tplData} value={v.template_id} onChange={(x) => set('template_id', x)}
          allowDeselect={false} placeholder={templates.isLoading ? 'Henter maler …' : undefined} disabled={!v.installation_id || templates.isLoading} description={inst && tplOptions.length === 0 ? `Ingen aktive maler for ${disciplineLabel(inst.discipline)} – velg blant andre maler` : undefined} />
        <Grid>
          <Grid.Col span={{ base: 12, sm: 6 }}>
            <Stack gap="sm">
              <TextInput label="Tittel" placeholder="Malens navn brukes hvis tomt" value={v.title} onChange={(e) => set('title', e.currentTarget.value)} />
              <Group grow>
                <Select label="Kontrollmåned" required data={MONTHS.map((m, i) => ({ value: String(i + 1), label: m }))}
                  value={String(v.planned_month)} onChange={(x) => set('planned_month', Number(x ?? 1))} allowDeselect={false} />
                <NumberInput label="Kontrollår" required min={2000} max={2100} value={v.planned_year} onChange={(x) => set('planned_year', Number(x) || now.year())} />
              </Group>
              <DateInput label="Kontrolldato (valgfri)" valueFormat="DD.MM.YYYY" clearable value={v.planned_date ? dayjs(v.planned_date).toDate() : null}
                description={<Anchor component="button" type="button" size="xs" onClick={() => setV((s) => ({ ...s, planned_date: dayjs().format('YYYY-MM-DD'), planned_year: dayjs().year(), planned_month: dayjs().month() + 1 }))}>Sett til i dag</Anchor>}
                onChange={(d) => setV((s) => ({ ...s, planned_date: d ? dayjs(d).format('YYYY-MM-DD') : null,
                  ...(d ? { planned_year: dayjs(d).year(), planned_month: dayjs(d).month() + 1 } : {}) }))} />
              <IntervalInput value={v.interval_months} onChange={(x) => set('interval_months', x)} />
              <Checkbox label="Egenkontroll" checked={v.is_self_check} onChange={(e) => set('is_self_check', e.currentTarget.checked)} />
              <Textarea label="Kommentar (til tekniker)" autosize minRows={3} value={v.comment} onChange={(e) => set('comment', e.currentTarget.value)} />
            </Stack>
          </Grid.Col>
          <Grid.Col span={{ base: 12, sm: 6 }}>
            <Stack gap="sm">
              <Select label="Utføres av" data={staff} clearable searchable value={v.performed_by} onChange={(x) => set('performed_by', x)} />
              <Select label="Ansvarlig" data={staff} clearable searchable value={v.responsible_id} onChange={(x) => set('responsible_id', x)} />
              <Select label="Observatør" data={staff} clearable searchable value={v.observer_id} onChange={(x) => set('observer_id', x)} />
              <NumberInput label="Timeestimat" min={0} decimalScale={1} decimalSeparator="," value={v.hour_estimate ?? ''} onChange={(x) => set('hour_estimate', x === '' ? null : Number(x))} />
              {tasks.length > 0 && (
                <Select label="Årshjul-oppgave" clearable data={tasks} value={v.schedule_task_id} onChange={(x) => set('schedule_task_id', x)}
                  description="Neste forfall flyttes fram når kontrollen fullføres" />
              )}
            </Stack>
          </Grid.Col>
        </Grid>
        <Textarea label="Kontrollerklæring" autosize minRows={3} description="Vises i rapporten" value={v.declaration} onChange={(e) => set('declaration', e.currentTarget.value)} />
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>Avbryt</Button>
          <Button loading={busy} onClick={save}>Lagre</Button>
        </Group>
      </Stack>
    </Modal>
  );
}
