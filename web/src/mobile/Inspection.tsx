import { ActionIcon, Box, Button, FileButton, Group, Modal, Progress, Stack, Tabs, Text, Textarea, TextInput, UnstyledButton } from '@mantine/core';
import {
  IconAlertCircle, IconCamera, IconChevronRight, IconCircleCheck, IconEye, IconGauge, IconInfoCircle, IconPaperclip,
  IconCircleMinus, IconFileTypePdf, IconListCheck, IconListSearch, IconPlayerPlay, IconQuestionMark, IconRefresh, IconRotate, IconSearch, IconThumbUp, IconX,
  IconUsers,
} from '@tabler/icons-react';
import { notifications } from '@mantine/notifications';
import { QMark } from '../components/QMark';
import { useState } from 'react';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { formKindLabel, isFormEmpty, templatesFor } from '../lib/forms';
import { carriedFor, type Carryover } from '../lib/carryover';
import { suggestedDay } from '../lib/completion';
import { CompletionDate, validDay } from '../components/CompletionDate';
import { HOURS_LABEL, HoursInput } from '../components/HoursInput';
import { categoryOf, CATEGORIES, controlNumber, disciplineLabel, fmtDate, fmtDateTime, plannedLabel } from '../lib/labels';
import type { Attachment, Deviation, FormTemplate, InspectionForm, InspectionMeasurement, InspectionResult } from '../lib/types';
import {
  addDocument, addForm, completeInspection, copyPreviousForms, createStandaloneDeviation, type Local, reopenInspection, saveResult, setUnanswered, startPlanned, undoUnanswered,
} from '../offline/repo';
import { useSyncAction } from './useSync';
import { useCard, useCarryover, usePlace, usePreviousDeviations, useRows, useTable, useQuickDrafts } from './data';
import { PreviousBanner } from './PreviousDeviations';
import { useBuildingTenants, useTenantsEnabled } from './Tenants';
import { tenantsFor } from '../lib/tenants';
import { QuickDeviationSheet } from './QuickAnswer';
import { InspectionSwitch } from './Switcher';
import { homeSteps } from './trail';
import { ActionMenu, BarButton, BottomBar, C, CarryTag, Chip, CounterTile, DarkHeader, Empty, GroupHeader, ResultCircle, Row, Screen, Thumb, UndoBar } from './ui';
import { notifyError, notifyOk } from './util';
import { measurementText } from './Measurement';
import { isOutside, measurementPlan } from '../lib/measurements';

export const kindTitle = (k: string) => (k === 'observasjon' ? 'Observasjoner' : k === 'anbefaling' ? 'Anbefalinger' : 'Avvik');
const NO_GROUP = 'Ingen gruppe';

type ListFilter = 'alle' | 'sist' | 'ubesvart';
const OPEN_KEY = (id: string) => `ik.m.ubesvart.${id}`;
const remembersOpen = (id: string) => { try { return localStorage.getItem(OPEN_KEY(id)) === '1'; } catch { return false; } };
const rememberOpen = (id: string, on: boolean) => { try { if (on) localStorage.setItem(OPEN_KEY(id), '1'); else localStorage.removeItem(OPEN_KEY(id)); } catch { /* privat modus */ } };

export function InspectionPage() {
  const { id = '' } = useParams();
  const nav = useNavigate();
  const card = useCard(id);
  const results = useRows<Local<InspectionResult>>('inspection_results', 'inspection_id', id, (a, b) => a.sort_order - b.sort_order) ?? [];
  const deviations = useRows<Local<Deviation>>('deviations', 'inspection_id', id) ?? [];
  const measurements = useRows<Local<InspectionMeasurement>>('inspection_measurements', 'inspection_id', id, (a, b) => a.sort_order - b.sort_order) ?? [];
  // Målinger-fanen: målepunktene fra sjekklisten («ikke målt» til de er målt) + generelle målinger
  const plan = measurementPlan(results, measurements);
  const notMeasured = plan.filter((p) => !p.measurement || !(p.measurement.result ?? '').trim()).length;
  const forms = useRows<Local<InspectionForm>>('inspection_forms', 'inspection_id', id, (a, b) => a.sort_order - b.sort_order) ?? [];
  const formTemplates = useTable<FormTemplate>('form_templates') ?? [];
  const docs = (useRows<Local<Attachment>>('attachments', 'inspection_id', id, (a, b) => String(a.created_at).localeCompare(String(b.created_at))) ?? [])
    .filter((a) => a.kind === 'dokument' && a.deleted_at == null);
  // Fanen ligger i adressen (?tab=): «tilbake» fra Vedlegg/Målinger går til Sjekkliste, fra Sjekkliste til oversikten
  // (både pilen og telefonens tilbakeknapp), og «tilbake» fra en måling/et vedlegg lander på samme fane.
  const [params] = useSearchParams();
  const location = useLocation();
  const tab = params.get('tab') ?? 'sjekkliste';
  const setTab = (v: string) => {
    if (v === tab) return;
    const pushed = (location.state as { pushedTab?: boolean } | null)?.pushedTab;
    if (tab === 'sjekkliste') nav(`?tab=${v}`, { state: { pushedTab: true } });
    else if (v === 'sjekkliste') { if (pushed) nav(-1); else nav(location.pathname, { replace: true }); }
    else nav(`?tab=${v}`, { replace: true, state: location.state });
  };
  const goBack = () => (tab !== 'sjekkliste' ? setTab('sjekkliste') : goHome());
  // Går tilbake til oversikten som ligger under, i stedet for å legge en ny oppå (ellers vokser veien tilbake)
  const goHome = () => { const n = homeSteps(); if (n) nav(-n); else nav('/m'); };
  const [menu, setMenu] = useState(false);
  const [q, setQ] = useState('');
  const [day, setDay] = useState('');
  const [searching, setSearching] = useState(false);
  // Resten av sjekklisten, eller resten av én gruppe: OK eller Ikke aktuelt
  const [bulk, setBulk] = useState<{ list: Local<InspectionResult>[]; group: string | null } | null>(null);
  const [undo, setUndo] = useState<{ ids: string[]; result: 'ok' | 'ia' } | null>(null);
  const [showKind, setShowKind] = useState<string | null>(null);
  const [completing, setCompleting] = useState(false);
  const [summary, setSummary] = useState('');
  const [hours, setHours] = useState<number | null>(null);
  const [addingForm, setAddingForm] = useState(false);
  const [chosen, setChosen] = useState<{ id: string; f: ListFilter } | null>(null);
  const [answering, setAnswering] = useState<Local<InspectionResult> | null>(null);
  const [quickDev, setQuickDev] = useState<Local<InspectionResult> | null>(null);
  const sync = useSyncAction();
  const draftIds = useQuickDrafts(id);
  const carry = useCarryover(id);
  const previous = usePreviousDeviations(id) ?? [];
  const tplace = usePlace(card?.inspection?.installation_id);
  const tenants = tenantsFor(useBuildingTenants(tplace?.building?.id), tplace?.building?.id);
  const tenantsOn = useTenantsEnabled();

  if (card === undefined) return null;
  if (card === null) return <Screen top={<DarkHeader title="Kontroll" onBack={() => nav(-1)} />}><Empty>Fant ikke kontrollen</Empty></Screen>;
  const i = card.inspection;
  const planned = i.status === 'planlagt';
  const completed = i.status === 'fullfort';
  // «Ubesvart» huskes per kontroll til man bytter selv, så man slipper å velge det på nytt etter hvert punkt
  const filter: ListFilter = chosen?.id === id ? chosen.f : !completed && remembersOpen(id) ? 'ubesvart' : 'alle';
  const setFilter = (f: ListFilter) => { setChosen({ id, f }); rememberOpen(id, f === 'ubesvart'); };
  // En planlagt kontroll starter av seg selv ved første kryss. Sjekkpunkter og vedlegg legges til etter start.
  const locked = completed;
  const noAdd = planned || completed;
  const answered = results.filter((r) => r.result != null).length;
  const devByResult = new Map<string, number>();
  deviations.filter((d) => d.inspection_result_id && d.kind === 'avvik').forEach((d) => devByResult.set(d.inspection_result_id!, (devByResult.get(d.inspection_result_id!) ?? 0) + 1));
  const measByResult = new Map<string, number>();
  measurements.filter((m) => m.inspection_result_id).forEach((m) => measByResult.set(m.inspection_result_id!, (measByResult.get(m.inspection_result_id!) ?? 0) + 1));
  const fromLast = results.filter((r) => carriedFor(carry, r));
  const shown = results.filter((r) => (!q.trim() || r.item_text.toLowerCase().includes(q.trim().toLowerCase()))
    && (filter === 'alle' || (filter === 'ubesvart' ? r.result == null : !!carriedFor(carry, r))));
  const groups = new Map<string, Local<InspectionResult>[]>();
  shown.forEach((r) => { const k = r.section?.trim() || NO_GROUP; groups.set(k, [...(groups.get(k) ?? []), r]); });

  const run = (fn: () => Promise<unknown>, ok?: string) => fn().then(() => ok && notifyOk(ok)).catch(notifyError);
  const newDeviation = (kind: string) => run(async () => nav(`/m/avvik/${await createStandaloneDeviation(i.installation_id, i.id, kind)}${kind === 'avvik' ? '?kamera=1' : ''}`));
  const count = (k: string) => deviations.filter((d) => d.kind === k).length;

  return (
    <Screen scrollKey={`kontroll-${id}`}
      top={<>
        <Box style={{ position: 'relative', overflow: 'hidden', background: C.header }}>
        <QMark style={{ width: 240, height: 240, right: -60, top: -30 }} />
        <Box style={{ position: 'relative' }}>
        <DarkHeader title={i.title ?? disciplineLabel(card.installation?.discipline ?? '') ?? 'Kontroll'} onBack={goBack} transparent
          right={<ActionIcon variant="transparent" c="white" size="lg" onClick={() => nav(`/m/detaljer/${id}`)} aria-label="Detaljer"><IconInfoCircle /></ActionIcon>} />
        <InspectionSwitch inspectionId={id} />
        <PlaceStrip card={card} onClick={() => nav(`/m/detaljer/${id}`)} />
        <Tabs className="ik-dark-tabs" value={tab} onChange={(v) => setTab(v ?? 'sjekkliste')} styles={{ list: { background: 'transparent', paddingBottom: 6, '--tab-border-color': 'transparent' }, tab: { color: C.onHeaderDim, borderBottomWidth: 3 } }} color="white">
          <Tabs.List grow>
            <Tabs.Tab value="sjekkliste" c={tab === 'sjekkliste' ? 'white' : undefined}>Sjekkliste</Tabs.Tab>
            <Tabs.Tab value="vedlegg" c={tab === 'vedlegg' ? 'white' : undefined}>Vedlegg {forms.length + docs.length}</Tabs.Tab>
            <Tabs.Tab value="malinger" c={tab === 'malinger' ? 'white' : undefined}>Målinger {notMeasured ? `${plan.length - notMeasured}/${plan.length}` : measurements.length}</Tabs.Tab>
          </Tabs.List>
        </Tabs>
        </Box>
        </Box>
        {searching && <Box bg="white" p={8}><TextInput autoFocus placeholder="Søk i sjekkpunkter" leftSection={<IconSearch size={16} />} value={q} onChange={(e) => setQ(e.currentTarget.value)}
          rightSection={<ActionIcon variant="subtle" onClick={() => { setQ(''); setSearching(false); }}><IconX size={16} /></ActionIcon>} /></Box>}
      </>}
      bottom={<>
        {undo && <UndoBar key={undo.ids.join()} text={`${undo.ids.length} ${undo.ids.length === 1 ? 'punkt' : 'punkter'} satt til ${undo.result === 'ok' ? 'OK' : 'Ikke aktuelt'}`}
          onUndo={() => { setUndo(null); run(() => undoUnanswered(undo.ids, undo.result)); }} onDone={() => setUndo(null)} />}
        <BottomBar onMenu={() => setMenu(true)}
          left={<BarButton icon={IconListCheck} label="Resten" name="Svar på resten av sjekklisten" disabled={locked || results.length === 0} onClick={() => setBulk({ list: results, group: null })} />}
          right={<BarButton icon={IconSearch} label="Søk" name="Søk" onClick={() => { setSearching((v) => !v); setTab('sjekkliste'); }} />} />
      </>}
    >
      {tab === 'sjekkliste' && <>
        {planned && (
          <Box m={12} p={12} bg="white" style={{ borderRadius: 12 }}>
            <Text fw={600}>Planlagt kontroll {controlNumber(i)}</Text>
            <Text size="sm">Planlagt: {plannedLabel(i)}</Text>
            {i.comment && <Text size="sm">Beskjed: {i.comment}</Text>}
            <Text size="sm" c="dimmed" mt={4}>Kontrollen starter også av seg selv når du begynner å krysse av.</Text>
            <Button mt="sm" color="dark" leftSection={<IconPlayerPlay size={16} />} onClick={() => run(() => startPlanned(i), 'Kontrollen er startet')}>Start kontroll</Button>
          </Box>
        )}
        {completed && (
          <Box m={12} p={12} bg="white" style={{ borderRadius: 12 }}>
            <Text fw={600}>Fullført {fmtDateTime(i.completed_at)}</Text>
            {i.summary && <Text size="sm">Oppsummering: {i.summary}</Text>}
            <Button mt="sm" variant="default" onClick={() => run(() => reopenInspection(i))}>Gjenåpne for å endre</Button>
          </Box>
        )}
        <Box bg="white" p={16} style={{ borderBottom: `1px solid ${C.line}` }}>
          <Group justify="space-between"><Text size="xs" c="dimmed" fw={600}>BESVART</Text><Text size="xs" fw={600}>{answered} / {results.length}</Text></Group>
          <Progress value={results.length ? (answered * 100) / results.length : 0} color="#388697" size={6} radius="xl" mt={6} bg="#EDF2F4" />
          <Group gap={8} mt={14} wrap="nowrap">
            <CounterTile count={count('avvik')} label="Avvik" icon={IconAlertCircle} color={C.avvik} onClick={() => setShowKind('avvik')} />
            <CounterTile count={count('observasjon')} label="Observasjoner" icon={IconEye} color={C.obs} onClick={() => setShowKind('observasjon')} />
            <CounterTile count={count('anbefaling')} label="Anbefalinger" icon={IconThumbUp} color={C.anb} onClick={() => setShowKind('anbefaling')} />
            <CounterTile count={measurements.length} label="Målinger" icon={IconGauge} color={C.maling} onClick={() => setTab('malinger')} />
          </Group>
        </Box>
        {!locked && results.filter((r) => draftIds.includes(r.id)).map((r) => (
          <Group key={r.id} m={12} mb={0} p={12} justify="space-between" wrap="nowrap" style={{ borderRadius: 10, background: '#FFF6E5', border: '1px solid #F0C36D' }}>
            <Box style={{ minWidth: 0 }}>
              <Text size="sm" fw={600} c="#5a3d00">Avvik påbegynt, ikke lagret</Text>
              <Text size="xs" c="#5a3d00" lineClamp={1}>{r.item_text}</Text>
            </Box>
            <Button size="xs" color="dark" style={{ flex: 'none' }} onClick={() => setQuickDev(r)}>Fortsett</Button>
          </Group>
        ))}
        {!completed && <PreviousBanner list={previous} onOpen={() => nav(`/m/fra-for/${id}`)} />}
        {fromLast.length > 0 && !completed && (
          <Box m={12} mb={0} p={12} style={{ borderRadius: 10, background: '#FFF6E5', border: '1px solid #F0C36D' }}>
            <Text size="sm" fw={700} c="#5a3d00">{fromLast.length} {fromLast.length === 1 ? 'punkt' : 'punkter'} ble ikke kontrollert sist ({fmtDate(carry?.previous?.completedAt)})</Text>
            <Text size="sm" c="#5a3d00">Disse bør kontrolleres nå. Trykk «Fra sist» for å se bare dem.</Text>
          </Box>
        )}
        {results.length > 0 && (
          <Group gap={6} px={12} py={10}>
            <Chip active={filter === 'alle'} onClick={() => setFilter('alle')}>Alle ({results.length})</Chip>
            {fromLast.length > 0 && <Chip active={filter === 'sist'} color={C.ik} onClick={() => setFilter('sist')}>Fra sist ({fromLast.length})</Chip>}
            <Chip active={filter === 'ubesvart'} onClick={() => setFilter('ubesvart')}>Ubesvart ({results.length - answered})</Chip>
          </Group>
        )}
        {results.length === 0 && <Empty>Kontrollen har ingen sjekkpunkter.</Empty>}
        {results.length > 0 && shown.length === 0 && <Empty>{filter === 'ubesvart' && answered === results.length ? 'Alle punktene er besvart. Trykk «Alle» for å se dem.' : 'Ingen punkter i dette utvalget.'}</Empty>}
        <Checklist groups={groups} locked={locked} devByResult={devByResult} measByResult={measByResult} carry={carry}
          onToggle={(r) => (r.result == null ? run(() => saveResult({ ...r, result: 'ok' })) : setAnswering(r))}
          onGroup={(group, list) => setBulk({ list, group })} onOpen={(r) => nav(`/m/punkt/${r.id}`)} />
        {!noAdd && results.length > 0 && (
          <Box p="md"><Button fullWidth variant="default" leftSection={<IconListSearch size={16} />} onClick={() => nav(`/m/legg-til/${id}`)}>Legg til sjekkpunkt</Button></Box>
        )}
      </>}

      {tab === 'vedlegg' && <>
        {forms.map((f) => (
          <Row key={f.id} onClick={() => nav(`/m/vedlegg/${f.id}`)}>
            <Box style={{ flex: 1 }}><Text fw={500}>{f.title}</Text><Text size="xs" c="dimmed">{formKindLabel(f.kind)} · {isFormEmpty(f) ? 'Ikke utfylt' : 'Utfylt'}</Text></Box>
            <IconChevronRight size={18} color="#868E96" />
          </Row>
        ))}
        {docs.map((a) => (
          <Row key={a.id}>
            <IconFileTypePdf size={22} color={a.mime_type === 'application/pdf' ? C.avvik : '#868E96'} />
            <Box style={{ flex: 1, minWidth: 0 }}>
              <Text fw={500} truncate>{a.caption || (a.mime_type === 'application/pdf' ? 'PDF' : 'Bilde')}</Text>
              <Text size="xs" c="dimmed">{a.mime_type === 'application/pdf' ? 'PDF – legges bakerst i rapporten' : 'Bilde'}{a.size_bytes ? ` · ${Math.max(1, Math.round(a.size_bytes / 1024))} kB` : ''}{(a as { _file?: string })._file === 'LOCAL_PENDING' ? ' · lastes opp ved synk' : ''}</Text>
            </Box>
          </Row>
        ))}
        {forms.length === 0 && docs.length === 0 && <Empty>Ingen vedlegg</Empty>}
        {!noAdd && <Group p="md" gap="sm">
          <Button variant="default" leftSection={<IconPaperclip size={16} />} onClick={() => setAddingForm(true)}>Legg til vedlegg</Button>
          <FileButton accept="application/pdf,image/*" multiple onChange={(files) => run(async () => {
            for (const f of files) await addDocument(i.id, f);
          }, files.length === 1 ? 'Filen er lagt ved' : `${files.length} filer er lagt ved`)}>
            {(props) => <Button {...props} variant="default" leftSection={<IconFileTypePdf size={16} />}>Legg ved PDF/fil</Button>}
          </FileButton>
        </Group>}
      </>}

      {tab === 'malinger' && <>
        {plan.map(({ result: r, measurement: m }) => (m ? (
          <Row key={m.id} onClick={() => nav(`/m/maling?id=${m.id}&inspectionId=${id}`)}>
            <IconGauge size={20} color={isOutside(m) ? C.avvik : C.maling} />
            <Box style={{ flex: 1, minWidth: 0 }}>
              <Text fw={500} c={isOutside(m) ? C.avvik : undefined}>{measurementText(m)}</Text>
              <Text size="xs" c="dimmed" lineClamp={2}>{r?.item_text ?? 'Generell måling'}</Text>
            </Box>
          </Row>
        ) : (
          <Row key={`plan-${r!.id}`} onClick={() => !locked && nav(`/m/maling?inspectionId=${id}&resultId=${r!.id}`)}>
            <IconGauge size={20} color="#ADB5BD" />
            <Box style={{ flex: 1, minWidth: 0 }}>
              <Text fw={500} c="dimmed">Ikke målt</Text>
              <Text size="xs" c="dimmed" lineClamp={2}>{r!.item_text}</Text>
            </Box>
          </Row>
        )))}
        {plan.length === 0 && <Empty>Ingen målinger. Legg til fra et sjekkpunkt (… → Ny måling) eller her.</Empty>}
        {!locked && <Box p="md"><Button variant="default" leftSection={<IconGauge size={16} />} onClick={() => nav(`/m/maling?inspectionId=${id}`)}>Ny måling</Button></Box>}
      </>}

      <ActionMenu opened={menu} onClose={() => setMenu(false)} items={[
        planned ? { label: 'Start kontroll', icon: IconPlayerPlay, onClick: () => run(() => startPlanned(i), 'Kontrollen er startet') }
          : completed ? { label: 'Gjenåpne kontrollen', icon: IconRotate, onClick: () => run(() => reopenInspection(i)) }
            : { label: 'Fullfør kontrollen', icon: IconCircleCheck, onClick: () => { setSummary(i.summary ?? ''); setDay(suggestedDay(i)); setHours(i.hours_spent ?? null); setCompleting(true); } },
        { label: 'Legg til sjekkpunkt', icon: IconListSearch, disabled: noAdd, divider: true, onClick: () => nav(`/m/legg-til/${id}`) },
        { label: 'Nytt avvik', icon: IconAlertCircle, color: C.avvik, disabled: locked, onClick: () => newDeviation('avvik') },
        { label: 'Ny anbefaling', icon: IconThumbUp, color: C.anb, disabled: locked, onClick: () => newDeviation('anbefaling') },
        { label: 'Ny observasjon', icon: IconEye, color: C.obs, disabled: locked, onClick: () => newDeviation('observasjon') },
        { label: 'Ny måling', icon: IconGauge, color: C.maling, disabled: locked, onClick: () => nav(`/m/maling?inspectionId=${id}`) },
        { label: 'Legg til vedlegg', icon: IconPaperclip, disabled: noAdd, onClick: () => setAddingForm(true) },
        ...(tenantsOn ? [{ label: `Leietakere${tenants.length ? ` (${tenants.length})` : ''}`, icon: IconUsers, disabled: !tplace?.building, onClick: () => nav(`/m/leietakere/${tplace!.building!.id}`) }] : []),
        { label: 'Last ned rapport (PDF)', icon: IconFileTypePdf, divider: true, onClick: () => void downloadReport(id) },
        { label: 'Detaljer og forsidebilde', icon: IconCamera, onClick: () => nav(`/m/detaljer/${id}`) },
        { label: 'Synkroniser', icon: IconRefresh, onClick: () => void sync() },
      ]} />

      <BulkAnswer bulk={bulk} onClose={() => setBulk(null)} onSet={(list, result) => run(async () => {
        const ids = await setUnanswered(list, result);
        setUndo({ ids, result });
      })} />

      <Modal opened={showKind != null} onClose={() => setShowKind(null)} title={kindTitle(showKind ?? '')} centered>
        <Stack gap={0}>
          {deviations.filter((d) => d.kind === showKind).map((d) => (
            <UnstyledButton key={d.id} py={10} style={{ borderBottom: `1px solid ${C.line}` }} onClick={() => nav(`/m/avvik/${d.id}`)}>
              <Text fw={500}>{d.number != null ? `#${d.number} ` : ''}{d.title}</Text>
              <Text size="xs" c="dimmed">{CATEGORIES.find((c) => c.value === categoryOf(d))?.label}</Text>
            </UnstyledButton>
          ))}
          {deviations.filter((d) => d.kind === showKind).length === 0 && <Text size="sm" c="dimmed">Ingen registrert</Text>}
        </Stack>
        {!locked && showKind && <Button mt="md" color="dark" onClick={() => { const k = showKind; setShowKind(null); newDeviation(k); }}>Ny</Button>}
      </Modal>

      <Modal opened={completing} onClose={() => setCompleting(false)} title="Fullføre kontrollen?" centered>
        {results.length - answered > 0 && <Text c="red" size="sm" mb="xs">{results.length - answered} punkt(er) er ikke besvart.</Text>}
        {(() => {
          // Påminnelse (kan fullføre likevel): bygget har leietakere, men noen avvik mangler leietaker/fellesareal
          const n = tenants.length ? deviations.filter((d) => !d.tenant_id && !d.common_area).length : 0;
          return n > 0 ? <Text c="orange.8" size="sm" mb="xs">{n === 1 ? '1 avvik mangler' : `${n} avvik mangler`} leietaker eller fellesareal.</Text> : null;
        })()}
        {(() => {
          const n = previous.filter((x) => !x.answer).length;
          return n > 0 ? <Text c="orange.8" size="sm" mb="xs">{n === 1 ? '1 avvik fra før er ikke gått gjennom.' : `${n} avvik fra før er ikke gått gjennom.`}</Text> : null;
        })()}
        {draftIds.length > 0 && <Text c="red" size="sm" mb="xs">{draftIds.length === 1 ? '1 påbegynt avvik er' : `${draftIds.length} påbegynte avvik er`} ikke lagret og kommer ikke med.</Text>}
        <Box mb="sm"><CompletionDate native k={i} day={day} onChange={setDay} /></Box>
        <HoursInput {...HOURS_LABEL} mb="sm" value={hours} onChange={setHours} />
        <Textarea label="Oppsummering (valgfritt)" autosize minRows={3} value={summary} onChange={(e) => setSummary(e.currentTarget.value)} />
        <Group justify="flex-end" mt="md">
          <Button variant="default" onClick={() => setCompleting(false)}>Avbryt</Button>
          <Button color="dark" disabled={!validDay(day)} onClick={() => { setCompleting(false); run(async () => { await completeInspection(i, summary.trim() || null, day, hours); void sync({ title: 'Kontrollen er fullført' }); }); }}>Fullfør</Button>
        </Group>
      </Modal>

      <ActionMenu opened={answering != null} onClose={() => setAnswering(null)} items={answering ? [
        { label: 'OK', icon: IconCircleCheck, color: C.ok, onClick: () => run(() => saveResult({ ...answering, result: 'ok' })) },
        // Flere avvik per sjekkpunkt: «Nytt avvik» åpner alltid skjemaet; finnes det avvik, kan de også åpnes
        { label: (devByResult.get(answering.id) ?? 0) > 0 ? 'Nytt avvik på punktet …' : 'Avvik …', icon: IconAlertCircle, color: C.avvik, onClick: () => setQuickDev(answering) },
        ...((devByResult.get(answering.id) ?? 0) > 0 ? [{ label: `Se avvik på punktet (${devByResult.get(answering.id)})`, icon: IconEye, onClick: () => nav(`/m/punkt/${answering.id}`) }] : []),
        { label: 'Ikke aktuelt', icon: IconCircleMinus, color: C.ia, onClick: () => run(() => saveResult({ ...answering, result: 'ia' })) },
        { label: 'Ikke kontrollert (åpne punktet for årsak)', icon: IconQuestionMark, color: C.ik, onClick: () => nav(`/m/punkt/${answering.id}`) },
        { label: 'Fjern svaret', icon: IconX, divider: true, onClick: () => run(() => saveResult({ ...answering, result: null })) },
      ] : []} />
      {quickDev && <QuickDeviationSheet r={quickDev} opened onClose={() => setQuickDev(null)}
        onSaved={() => { setQuickDev(null); notifyOk('Avvik lagret'); }} onFullForm={(dId) => { setQuickDev(null); nav(`/m/avvik/${dId}`); }} />}

      <Modal opened={addingForm} onClose={() => setAddingForm(false)} title="Legg til vedlegg" centered>
        <Stack gap={4}>
          <Button variant="light" onClick={() => { setAddingForm(false); run(async () => { const n = await copyPreviousForms(i); notifyOk(n ? 'Vedlegg kopiert fra forrige kontroll' : 'Fant ingen tidligere kontroll med vedlegg'); }); }}>Kopier fra forrige kontroll</Button>
          {templatesFor(formTemplates.filter((t) => t.is_active), card.installation?.discipline ?? '').map((t) => (
            <Button key={t.id} variant="subtle" justify="flex-start" onClick={() => { setAddingForm(false); run(async () => nav(`/m/vedlegg/${await addForm(i, t)}`)); }}>
              {t.name} · {formKindLabel(t.kind)}
            </Button>
          ))}
        </Stack>
      </Modal>
    </Screen>
  );
}

/** Svar på alle ubesvarte punkter samlet: i hele sjekklisten (knappen nederst) eller i én gruppe (ringen på gruppen). */
function BulkAnswer({ bulk, onClose, onSet }: {
  bulk: { list: Local<InspectionResult>[]; group: string | null } | null; onClose: () => void; onSet: (l: Local<InspectionResult>[], result: 'ok' | 'ia') => void;
}) {
  const open = (bulk?.list ?? []).filter((r) => r.result == null);
  const n = open.length;
  const groups = new Set(open.map((r) => r.section?.trim() || NO_GROUP)).size;
  const set = (result: 'ok' | 'ia') => { const l = bulk!.list; onClose(); onSet(l, result); };
  return (
    <Modal opened={bulk != null} onClose={onClose} title={bulk?.group ?? 'Resten av sjekklisten'} centered styles={{ title: { fontWeight: 700 } }}>
      <Text size="sm">{n === 0 ? 'Alle punktene er allerede besvart.'
        : `${n} ${n === 1 ? 'ubesvart punkt' : 'ubesvarte punkter'}${groups > 1 ? ` i ${groups} grupper` : ''}. Punkter som er besvart, endres ikke.`}</Text>
      <Stack gap={8} mt="md">
        {n > 0 && <Button size="md" variant="default" leftSection={<IconCircleCheck size={20} color={C.ok} />} onClick={() => set('ok')}>Resten er OK</Button>}
        {n > 0 && <Button size="md" variant="default" leftSection={<IconCircleMinus size={20} color={C.ia} />} onClick={() => set('ia')}>Resten er ikke aktuelt</Button>}
        <Button size="md" variant="subtle" color="gray" onClick={onClose}>{n > 0 ? 'Avbryt' : 'Lukk'}</Button>
      </Stack>
    </Modal>
  );
}

/** Mørk stripe: forsidebilde, «Kunde / Bygg» og «Fag / Anlegg». */
export function PlaceStrip({ card, onClick }: { card: NonNullable<ReturnType<typeof useCard>>; onClick: () => void }) {
  return (
    <Group px={12} py={8} gap={10} wrap="nowrap" onClick={onClick} style={{ background: 'transparent', cursor: 'pointer' }}>
      <Thumb attachmentId={card.coverId} size={44} round />
      <Box style={{ flex: 1, minWidth: 0 }}>
        <Text size="sm" fw={600} c="white" truncate>{[card.customer?.name, card.building?.name].filter(Boolean).join(' / ')}</Text>
        <Text size="xs" c={C.onHeaderDim} truncate>{[disciplineLabel(card.installation?.discipline ?? ''), card.installation?.name].filter(Boolean).join(' / ')}</Text>
      </Box>
      <IconChevronRight size={18} color={C.onHeaderDim} />
    </Group>
  );
}

function Checklist({ groups, locked, devByResult, measByResult, carry, onToggle, onGroup, onOpen }: {
  groups: Map<string, Local<InspectionResult>[]>; locked: boolean; devByResult: Map<string, number>; measByResult: Map<string, number>; carry: Carryover | null | undefined;
  onToggle: (r: Local<InspectionResult>) => void; onGroup: (group: string, l: Local<InspectionResult>[]) => void; onOpen: (r: Local<InspectionResult>) => void;
}) {
  const [collapsed, setCollapsed] = useState<string[]>([]);
  return <>{[...groups].map(([section, list]) => {
    const groupAnswered = list.filter((r) => r.result != null).length;
    const groupDevs = list.reduce((n, r) => n + (devByResult.get(r.id) ?? 0), 0);
    const groupResult = list.some((r) => r.result === 'avvik') ? 'avvik' : !list.every((r) => r.result != null) ? null : list.every((r) => r.result === 'ia') ? 'ia' : 'ok';
    return (
      <Box key={section}>
        <GroupHeader title={section} collapsed={collapsed.includes(section)}
          onToggle={() => setCollapsed((c) => (c.includes(section) ? c.filter((x) => x !== section) : [...c, section]))}
          sub={<Group gap={8}><Text size="xs" c="dimmed">{groupAnswered} / {list.length} besvart</Text>
            {groupDevs > 0 && <Group gap={2}><IconAlertCircle size={12} color={C.avvik} /><Text size="xs" c={C.avvik}>{groupDevs}</Text></Group>}</Group>}
          right={<ResultCircle result={groupResult} onClick={locked ? undefined : () => onGroup(section, list)} />} />
        {!collapsed.includes(section) && list.map((r) => {
          const d = devByResult.get(r.id) ?? 0;
          const m = measByResult.get(r.id) ?? 0;
          const carried = carriedFor(carry, r);
          // Teller med denne kontrollen hvis punktet heller ikke er kontrollert nå
          const times = carried ? carried.dates.length + (r.result === 'ik' ? 1 : 0) : 0;
          return (
            <Row key={r.id} pl={20} onClick={() => onOpen(r)}>
              <Box style={{ flex: 1, minWidth: 0 }}>
                <Text>{r.item_text}</Text>
                {carried && <CarryTag times={times} />}
                {r.added_from && <Text span size="xs" fw={600} px={6} py={1} ml={carried ? 6 : 0} style={{ borderRadius: 4, display: 'inline-block', color: '#2B6B78', background: '#E1F0F2' }}>Lagt til · {r.added_from}</Text>}
                {(d > 0 || m > 0 || r.comment) && (
                  <Group gap={10} mt={2}>
                    {d > 0 && <Group gap={2}><IconAlertCircle size={12} color={C.avvik} /><Text size="xs" c={C.avvik}>{d}</Text></Group>}
                    {m > 0 && <Group gap={2}><IconGauge size={12} color={C.maling} /><Text size="xs" c={C.maling}>{m}</Text></Group>}
                    {r.comment && <Text size="xs" c="dimmed">Kommentar</Text>}
                  </Group>
                )}
              </Box>
              <ResultCircle result={r.result} onClick={locked ? undefined : () => onToggle(r)} />
            </Row>
          );
        })}
      </Box>
    );
  })}</>;
}

/** PDF-rapport laget på telefonen fra lokale data (virker uten nett). */
async function downloadReport(inspectionId: string) {
  const nid = notifications.show({ loading: true, autoClose: false, withCloseButton: false, position: 'top-center', message: 'Lager rapport …' });
  try {
    const [{ downloadInspectionReport }, { localSource }] = await Promise.all([import('../lib/report/generate'), import('../offline/report')]);
    await downloadInspectionReport(inspectionId, localSource);
    notifications.update({ id: nid, loading: false, autoClose: 2500, color: 'green', message: 'Rapporten er laget' });
  } catch (e) {
    notifications.update({ id: nid, loading: false, autoClose: 5000, color: 'red', message: e instanceof Error ? e.message : String(e) });
  }
}
