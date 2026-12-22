import { ActionIcon, Box, Button, Group, Modal, Progress, Stack, Tabs, Text, Textarea, UnstyledButton } from '@mantine/core';
import {
  IconAlertCircle, IconArrowLeft, IconArrowRight, IconCamera, IconChevronRight, IconCircleMinus, IconDownload, IconEye, IconGauge,
  IconQuestionMark, IconThumbUp, IconTrash,
} from '@tabler/icons-react';
import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { carriedFor } from '../lib/carryover';
import { categoryInfo, fmtDate, statusLabel } from '../lib/labels';
import type { ChecklistItem, CheckpointBankItem, Deviation, Inspection, InspectionMeasurement, InspectionResult } from '../lib/types';
import { addPhoto, copyMeasurements, createDeviationFrom, deletePhoto, type Local, removeAdded, saveResult } from '../offline/repo';
import { bankGuidance } from '../lib/bank';
import { useBatteryCapacity, useCarryover, useInstallationHistory, usePhotos, useQuickDrafts, useRow, useRows } from './data';
import { PreviousValue } from '../components/History';
import { lineKey, resultKey, type Trend } from '../lib/history';
import { firstNumber, lineKindFor, type MultiValue, readMulti } from '../lib/multiValue';
import { MultiValueEditor } from '../components/MultiValueEditor';
import { measurementText } from './Measurement';
import { InspectionSwitch } from './Switcher';
import { ActionMenu, C, DarkHeader, Empty, PhotoStrip, Row, Screen, useFilePicker, useMarkNew } from './ui';
import { AnswerButtons, QuickDeviationSheet } from './QuickAnswer';
import { IconDots } from '@tabler/icons-react';
import { below } from './trail';
import { notifyError, notifyOk } from './util';

/** Ett sjekkpunkt (som i Norik): «12 / 19» med piler, svar, kommentar, bilder, tiltak og målinger. */
export function CheckpointPage() {
  const { id = '' } = useParams();
  const nav = useNavigate();
  const r = useRow<Local<InspectionResult>>('inspection_results', id);
  const inspection = useRow<Local<Inspection>>('inspections', r?.inspection_id);
  const siblings = useRows<Local<InspectionResult>>('inspection_results', 'inspection_id', r?.inspection_id, (a, b) => a.sort_order - b.sort_order) ?? [];
  const deviations = useRows<Local<Deviation>>('deviations', 'inspection_result_id', id) ?? [];
  const allMeasurements = useRows<Local<InspectionMeasurement>>('inspection_measurements', 'inspection_id', r?.inspection_id) ?? [];
  const measurements = allMeasurements.filter((m) => m.inspection_result_id === id);
  const photos = usePhotos('inspection_result_id', id) ?? [];
  const [menu, setMenu] = useState(false);
  const [importing, setImporting] = useState(false);
  // Valgt fane per punkt; uten valg vises Målinger når punktet har målinger (og ingen tiltak) eller er et målepunkt
  const [tabChoice, setTabChoice] = useState<{ id: string; tab: string } | null>(null);
  const carry = useCarryover(r?.inspection_id);
  const tplItem = useRow<ChecklistItem>('checklist_items', r?.checklist_item_id);
  const bankItem = useRow<CheckpointBankItem>('checkpoint_bank', r?.bank_item_id);
  const [showHelp, setShowHelp] = useState(false);
  const history = useInstallationHistory(inspection?.installation_id);
  const [askIk, setAskIk] = useState(false);
  const [reason, setReason] = useState('');
  const [rev, setRev] = useState(0);
  const [quickDev, setQuickDev] = useState(false);
  const hasDraft = useQuickDrafts(r?.inspection_id).includes(id);
  const [markNew, markNode] = useMarkNew();
  const [openCamera, cameraInput] = useFilePicker((f, n) => addPhoto({ table: 'inspection_results', id }, f).then((pid) => (n === 1 ? markNew(pid) : undefined)).catch(notifyError));

  const isMeasurePoint = !!r && (r.measurement_type !== 'none' || /måling/i.test(r.section ?? ''));
  const tab = tabChoice?.id === id ? tabChoice.tab
    : (measurements.length > 0 && deviations.length === 0) || (isMeasurePoint && deviations.length === 0) ? 'malinger' : 'tiltak';
  const setTab = (t: string) => setTabChoice({ id, tab: t });
  if (r === undefined) return null;
  if (r === null) return <Screen top={<DarkHeader title="Sjekkpunkt" onBack={() => nav(-1)} />}><Empty>Fant ikke sjekkpunktet</Empty></Screen>;
  // En planlagt kontroll starter av seg selv ved første svar
  const locked = inspection?.status === 'fullfort';
  const index = siblings.findIndex((s) => s.id === id);
  const prev = siblings[index - 1];
  const next = siblings[index + 1];
  const go = (target?: { id: string }) => target && nav(`/m/punkt/${target.id}`, { replace: true });
  const answered = siblings.filter((s) => s.result != null).length;
  const left = siblings.length - answered;
  // Neste ubesvarte: først etter dette punktet, ellers fra starten
  const nextOpen = siblings.slice(index + 1).find((s) => s.result == null) ?? siblings.slice(0, index).find((s) => s.result == null);
  const toList = () => { const list = `/m/kontroll/${r.inspection_id}`; if (below() === list) nav(-1); else nav(list, { replace: true }); };
  /** Etter et svar: videre til neste punkt, eller tilbake til listen etter siste. */
  const advance = () => {
    if (next) go(next);
    else { notifyOk(left <= 1 ? 'Alle punkter er besvart' : 'Siste punkt – se listen for ubesvarte'); toList(); }
  };
  const carried = carriedFor(carry, r);
  const save = (value: string | null) => saveResult({ ...r, result: value as InspectionResult['result'] }).catch(notifyError);
  // «Ikke kontrollert» spør alltid om årsak (forhåndsutfylt fra forrige kontroll)
  const setResult = (value: string | null) => {
    if (value === 'ik' && r.result !== 'ik') { setReason(r.comment ?? carried?.comment ?? ''); setAskIk(true); return Promise.resolve(); }
    return save(value);
  };
  /** Store svarknapper: OK og Ikke aktuelt går rett videre; Avvik åpner avviksarket; samme svar igjen fjerner svaret. */
  const pick = (v: 'ok' | 'avvik' | 'ia' | 'ik') => {
    if (v === r.result && v !== 'avvik') { void save(null); return; }
    // Avvik åpner alltid skjemaet for nytt avvik – også når punktet har avvik fra før (flere avvik per punkt)
    if (v === 'avvik') { setQuickDev(true); return; }
    if (v === 'ik') { void setResult('ik'); return; }
    void save(v).then(advance);
  };
  const saveIk = async (withDeviation: boolean) => {
    setAskIk(false);
    try {
      const next = { ...r, result: 'ik' as const, comment: reason.trim() || null };
      await saveResult(next);
      setRev((x) => x + 1);
      if (!withDeviation) advance();
      if (withDeviation) {
        const dId = await createDeviationFrom(next, 'avvik', {
          keepResult: true, severity: null,
          title: `Ikke kontrollert ved ${(carried?.dates.length ?? 0) + 1} kontroller på rad: ${r.item_text}`,
          action: 'Gi tilgang slik at punktet kan kontrolleres',
        });
        nav(`/m/avvik/${dId}`);
      }
    } catch (e) { notifyError(e); }
  };
  const newDeviation = (kind: 'avvik' | 'anbefaling' | 'observasjon') => createDeviationFrom(r, kind).then((dId) => nav(`/m/avvik/${dId}${kind === 'avvik' ? '?kamera=1' : ''}`)).catch(notifyError);

  return (
    <Screen
      top={<>
        <DarkHeader title={inspection?.title ?? 'Sjekkpunkt'} onBack={toList} />
        <Box bg={C.header}><InspectionSwitch inspectionId={r.inspection_id} ready={r.id === id} /></Box>
        <Box px={14} py={8} bg={C.header}>
          <Group justify="space-between" gap={8}>
            <Text size="sm" fw={700} c="white">Punkt {index + 1} av {siblings.length}</Text>
            <Text size="sm" c={C.onHeaderDim}>{left === 0 ? 'Alle besvart' : `${left} gjenstår`}</Text>
          </Group>
          <Progress value={siblings.length ? (answered * 100) / siblings.length : 0} color="#4FB3C4" size={5} radius="xl" mt={6} bg="#3F4260" />
        </Box>
      </>}
      bottom={
        <Group h={64} px={10} gap={8} wrap="nowrap" bg="white" style={{ borderTop: `1px solid ${C.line}`, paddingBottom: 'env(safe-area-inset-bottom)', boxSizing: 'content-box' }}>
          <Button variant="default" size="md" style={{ flex: 1 }} leftSection={<IconArrowLeft size={18} />} disabled={!prev} onClick={() => go(prev)}>Forrige</Button>
          <ActionIcon size={48} radius="md" color="dark" variant="filled" onClick={() => setMenu(true)} aria-label="Meny"><IconDots /></ActionIcon>
          <Button color="dark" size="md" style={{ flex: 1 }} rightSection={<IconArrowRight size={18} />} onClick={() => (next ? go(next) : toList())}>{next ? 'Neste' : 'Til listen'}</Button>
        </Group>}
    >
      {cameraInput}{markNode}
      <Stack gap={4} p={14} style={{ background: 'white', borderBottom: `1px solid ${C.line}` }}>
        {r.section && <Text size="xs" c="dimmed" fw={600}>{r.section}</Text>}
        <Text fw={700} size="lg" lh={1.3}>{r.item_text}</Text>
        {r.regulation_ref && <Text size="xs" c="dimmed">{r.regulation_ref}</Text>}
        {r.added_from && <Text size="xs" fw={600} c="#388697">Lagt til · {r.added_from}</Text>}
        {(() => {
          const help = bankItem ? bankGuidance(bankItem) : tplItem?.guidance;
          if (!help) return null;
          return showHelp
            ? <Text size="xs" ta="left" style={{ whiteSpace: 'pre-line' }} onClick={() => setShowHelp(false)}>{help}</Text>
            : <UnstyledButton onClick={() => setShowHelp(true)} style={{ alignSelf: 'flex-start' }}><Text size="xs" c="#2B6B78" fw={600}>Vis veiledning</Text></UnstyledButton>;
        })()}
      </Stack>
      {carried && (
        <Box mx={12} mt={12} p={10} style={{ borderLeft: `4px solid ${C.ik}`, background: '#FFF6E5', borderRadius: 6 }}>
          <Text size="xs" fw={700} c={C.ik} tt="uppercase">Ikke kontrollert ved forrige kontroll</Text>
          <Text size="sm">{fmtDate(carried.dates[0])}{carry?.performedByName ? ` · ${carry.performedByName}` : ''}</Text>
          {carried.comment && <Text size="sm">«{carried.comment}»</Text>}
          {carried.dates.length > 1 && <Text size="sm" fw={600} c={C.avvik}>Også ikke kontrollert {carried.dates.slice(1).map(fmtDate).join(', ')}</Text>}
        </Box>
      )}
      {hasDraft && !quickDev && !locked && (
        <Group mx={12} mt={12} p={12} justify="space-between" wrap="nowrap" style={{ borderRadius: 10, background: '#FFF6E5', border: '1px solid #F0C36D' }}>
          <Text size="sm" fw={600} c="#5a3d00">Avvik påbegynt, ikke lagret</Text>
          <Button size="xs" color="dark" onClick={() => setQuickDev(true)}>Fortsett</Button>
        </Group>
      )}
      <Box p={12}>
        <AnswerButtons value={r.result} disabled={locked} onPick={pick} />
        {nextOpen && nextOpen.id !== next?.id && (
          <UnstyledButton mt={8} onClick={() => go(nextOpen)}><Text size="sm" fw={600} c={C.header}>Neste ubesvarte →</Text></UnstyledButton>
        )}
        <Texts key={`${r.id}:${rev}`} r={r} locked={locked} previous={history?.trends.get(resultKey(r))}
          previousLine={(label) => history?.trends.get(lineKey(resultKey(r), label))}
          onLowBattery={() => createDeviationFrom(r, 'avvik', { keepResult: true, title: 'Batterikapasiteten dekker ikke strømtrekket', severity: 2, action: 'Beregne nødstrøm på nytt og skifte til større batterier' }).then((dId) => nav(`/m/avvik/${dId}`)).catch(notifyError)} />
        <Group grow mt="sm" gap={8}>
          <Button variant="default" leftSection={<IconCamera size={16} />} disabled={locked} onClick={openCamera}>Bilde</Button>
          <Button variant="default" leftSection={<IconGauge size={16} />} disabled={locked} onClick={() => nav(`/m/maling?inspectionId=${r.inspection_id}&resultId=${id}`)}>Måling</Button>
        </Group>
        <PhotoStrip photos={photos} onAdd={locked ? undefined : (f) => addPhoto({ table: 'inspection_results', id }, f).catch(notifyError)}
          onDelete={locked ? undefined : (a) => deletePhoto(a).catch(notifyError)} />
      </Box>
      <Tabs value={tab} color={C.header} onChange={(v) => setTab(v ?? 'tiltak')} bg="white">
        <Tabs.List grow>
          <Tabs.Tab value="tiltak">Tiltak {deviations.length}</Tabs.Tab>
          <Tabs.Tab value="malinger">Målinger {measurements.length}</Tabs.Tab>
        </Tabs.List>
      </Tabs>
      {tab === 'tiltak' ? (<>
        {deviations.length === 0 ? <Empty>Ingen tiltak. Bruk «…» for nytt avvik, anbefaling eller observasjon.</Empty>
          : deviations.map((d) => {
            const Ico = d.kind === 'observasjon' ? IconEye : d.kind === 'anbefaling' ? IconThumbUp : IconAlertCircle;
            return (
              <Row key={d.id} onClick={() => nav(`/m/avvik/${d.id}`)}>
                <Ico size={20} color={d.kind === 'observasjon' ? C.obs : d.kind === 'anbefaling' ? C.anb : C.avvik} />
                <Box style={{ flex: 1, minWidth: 0 }}>
                  <Text fw={500}>{d.number != null ? `#${d.number} ` : ''}{d.title}</Text>
                  <Text size="xs" c="dimmed">{categoryInfo(d).label} · {statusLabel(d.status)}</Text>
                </Box>
                <IconChevronRight size={18} color="#868E96" />
              </Row>
            );
          })}
        {!locked && <Box p="md"><Button variant="default" leftSection={<IconAlertCircle size={16} />} onClick={() => setQuickDev(true)}>Nytt avvik</Button></Box>}
      </>) : (
        measurements.length === 0 ? <Empty>Ingen målinger. Bruk «…» → «Ny måling».</Empty>
          : measurements.map((m) => (
            <Row key={m.id} onClick={() => nav(`/m/maling?id=${m.id}&inspectionId=${r.inspection_id}`)}>
              <IconGauge size={20} color={C.maling} />
              <Text fw={500} style={{ flex: 1 }}>{measurementText(m)}</Text>
              <IconChevronRight size={18} color="#868E96" />
            </Row>
          ))
      )}

      <ActionMenu opened={menu} onClose={() => setMenu(false)} items={[
        { label: 'Nytt avvik', icon: IconAlertCircle, color: C.avvik, disabled: locked, onClick: () => newDeviation('avvik') },
        { label: 'Ny anbefaling', icon: IconThumbUp, color: C.anb, disabled: locked, onClick: () => newDeviation('anbefaling') },
        { label: 'Ny observasjon', icon: IconEye, color: C.obs, disabled: locked, onClick: () => newDeviation('observasjon') },
        { label: 'Ny måling', icon: IconGauge, color: C.maling, disabled: locked, divider: true, onClick: () => nav(`/m/maling?inspectionId=${r.inspection_id}&resultId=${id}`) },
        { label: 'Importer fra sjekkpunkt', icon: IconDownload, disabled: locked, onClick: () => setImporting(true) },
        { label: 'Ikke aktuelt', icon: IconCircleMinus, color: C.ia, disabled: locked, divider: true, onClick: () => void setResult('ia') },
        { label: 'Ikke kontrollert', icon: IconQuestionMark, color: C.ik, disabled: locked, onClick: () => void setResult('ik') },
        !!r.added_from && r.result == null && !locked && { label: 'Fjern punktet fra kontrollen', icon: IconTrash, color: C.avvik, divider: true,
          onClick: () => removeAdded(r).then(() => nav(`/m/kontroll/${r.inspection_id}`, { replace: true })).catch(notifyError) },
      ]} />
      <Modal opened={askIk} onClose={() => setAskIk(false)} title="Ikke kontrollert" centered>
        {carried && (
          <Text size="sm" c={C.avvik} fw={600} mb="xs">
            Punktet ble heller ikke kontrollert {carried.dates.map(fmtDate).join(', ')}. Dette blir {carried.dates.length + 1}. gang på rad – vurder å registrere et avvik.
          </Text>
        )}
        <Textarea label="Årsak (f.eks. rom låst, ikke tilgang)" autosize minRows={2} data-autofocus value={reason} onChange={(e) => setReason(e.currentTarget.value)} />
        <Group justify="flex-end" mt="md">
          <Button variant="default" onClick={() => setAskIk(false)}>Avbryt</Button>
          {carried && <Button color="red" variant="light" onClick={() => void saveIk(true)}>Lagre og registrer avvik</Button>}
          <Button color="dark" onClick={() => void saveIk(false)}>Lagre</Button>
        </Group>
      </Modal>
      <QuickDeviationSheet r={r} opened={quickDev} onClose={() => setQuickDev(false)}
        onSaved={() => { setQuickDev(false); notifyOk('Avvik lagret'); advance(); }}
        onFullForm={(dId) => { setQuickDev(false); nav(`/m/avvik/${dId}`); }} />
      <Modal opened={importing} onClose={() => setImporting(false)} title="Importer målinger fra sjekkpunkt" centered>
        {(() => {
          const list = siblings.filter((s) => s.id !== id && allMeasurements.some((m) => m.inspection_result_id === s.id));
          if (list.length === 0) return <Text size="sm">Ingen andre punkter på kontrollen har målinger.</Text>;
          return list.map((s) => (
            <UnstyledButton key={s.id} w="100%" py={10} style={{ borderBottom: `1px solid ${C.line}` }}
              onClick={async () => {
                setImporting(false);
                try {
                  const n = await copyMeasurements(inspection!, s.id, id);
                  notifyOk(n ? `${n} måling(er) importert – fyll inn resultat` : 'Fant ingen målinger');
                  setTab('malinger');
                } catch (e) { notifyError(e); }
              }}>
              <Text>{s.item_text}</Text>
              <Text size="xs" c="dimmed">{allMeasurements.filter((m) => m.inspection_result_id === s.id).length} måling(er)</Text>
            </UnstyledButton>
          ));
        })()}
      </Modal>
    </Screen>
  );
}

/** Kommentar og eventuelt målefelt fra malen. Lagres litt etter at man slutter å skrive. */
function Texts({ r, locked, previous, previousLine, onLowBattery }: {
  r: Local<InspectionResult>; locked: boolean; previous?: Trend; previousLine?: (label: string) => Trend | undefined; onLowBattery?: () => void;
}) {
  // Batterispenning (Batteri 1, 2 …) og strømtrekk (Hvile/Alarm + kalkulator): flere verdier i samme punkt
  // Måleverdier føres i Målinger-fanen; sjekkpunktet har bare svar og kommentar
  void previousLine; void onLowBattery; void previous; void MultiTexts;
  return <SingleTexts r={r} locked={locked} />;
}

function MultiTexts({ r, locked, kind, previousLine, onLowBattery }: {
  r: Local<InspectionResult>; locked: boolean; kind: NonNullable<ReturnType<typeof lineKindFor>>;
  previousLine?: (label: string) => Trend | undefined; onLowBattery?: () => void;
}) {
  const [mv, setMv] = useState<MultiValue | null>(() => readMulti(r.measured_values));
  const [comment, setComment] = useState(r.comment ?? '');
  const capacity = useBatteryCapacity(r.inspection_id);
  const latest = useRef(r);
  latest.current = r;
  useEffect(() => {
    const t = setTimeout(() => {
      const cur = latest.current;
      const c = comment.trim() || null;
      const changedValues = mv != null && JSON.stringify(mv) !== JSON.stringify(readMulti(cur.measured_values));
      if (!changedValues && c === (cur.comment ?? null)) return;
      saveResult({ ...cur, comment: c, ...(mv ? { measured_values: mv, measured_value: firstNumber(mv.lines) } : {}) }).catch(notifyError);
    }, 600);
    return () => clearTimeout(t);
  }, [mv, comment]);
  return (
    <>
      <Box mt="sm">
        <Text size="sm" fw={500} mb={4}>{kind === 'current' ? 'Strømtrekk (hvile og alarm)' : 'Måling per batteri'}</Text>
        <MultiValueEditor value={mv} kind={kind} unit={r.measurement_unit} onChange={setMv} readOnly={locked} capacityFromForm={capacity ?? null}
          onAddDeviation={onLowBattery} previous={(label) => <PreviousValue trend={previousLine?.(label)} />} />
      </Box>
      <Textarea mt="sm" label="Kommentar" autosize minRows={1} disabled={locked} value={comment} onChange={(e) => setComment(e.currentTarget.value)} />
    </>
  );
}

function SingleTexts({ r, locked }: { r: Local<InspectionResult>; locked: boolean }) {
  const [comment, setComment] = useState(r.comment ?? '');
  const [measured] = useState(r.measurement_type === 'number' ? (r.measured_value?.toString() ?? '') : (r.measured_text ?? ''));
  const latest = useRef(r);
  latest.current = r;
  useEffect(() => {
    const t = setTimeout(() => {
      const cur = latest.current;
      const c = comment.trim() || null;
      const m = measured.trim() || null;
      const next = cur.measurement_type === 'number'
        ? { ...cur, comment: c, measured_value: m != null ? Number(m.replace(',', '.')) : null }
        : { ...cur, comment: c, measured_text: m };
      const nan = cur.measurement_type === 'number' && m != null && Number.isNaN(next.measured_value);
      if (!nan && (next.comment !== (cur.comment ?? null) || (next.measured_value ?? null) !== (cur.measured_value ?? null) || (next.measured_text ?? null) !== (cur.measured_text ?? null))) {
        saveResult(next).catch(notifyError);
      }
    }, 600);
    return () => clearTimeout(t);
  }, [comment, measured]);
  const v = r.measured_value;
  const outside = v != null && ((r.limit_min != null && v < r.limit_min) || (r.limit_max != null && v > r.limit_max));
  const limits = [r.limit_min != null && `≥ ${r.limit_min}`, r.limit_max != null && `≤ ${r.limit_max}`].filter(Boolean).join(', ');
  return (
    <>
      {r.measured_value != null && <Text size="sm" mt="sm" c={outside ? C.avvik : undefined}>Målt tidligere: {r.measured_value} {r.measurement_unit ?? ''}{limits ? ` (grense ${limits})` : ''}</Text>}
      <Textarea mt="sm" label="Kommentar" autosize minRows={1} disabled={locked} value={comment} onChange={(e) => setComment(e.currentTarget.value)} />
    </>
  );
}
