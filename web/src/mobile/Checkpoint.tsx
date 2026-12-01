import { ActionIcon, Box, Button, Group, Modal, SegmentedControl, Stack, Tabs, Text, Textarea, TextInput, UnstyledButton } from '@mantine/core';
import {
  IconAlertCircle, IconArrowLeft, IconArrowRight, IconCamera, IconCheck, IconChevronRight, IconCircleMinus, IconDownload, IconEye, IconGauge,
  IconQuestionMark, IconThumbUp, IconTrash,
} from '@tabler/icons-react';
import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { carriedFor } from '../lib/carryover';
import { categoryOf, CATEGORIES, fmtDate, statusLabel } from '../lib/labels';
import type { ChecklistItem, CheckpointBankItem, Deviation, Inspection, InspectionMeasurement, InspectionResult } from '../lib/types';
import { addPhoto, copyMeasurements, createDeviationFrom, deletePhoto, type Local, removeAdded, saveResult } from '../offline/repo';
import { bankGuidance } from '../lib/bank';
import { useCarryover, usePhotos, useRow, useRows } from './data';
import { measurementText } from './Measurement';
import { ActionMenu, BottomBar, C, DarkHeader, Empty, PhotoStrip, Row, Screen, useFilePicker } from './ui';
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
  const [tab, setTab] = useState<string>('tiltak');
  const carry = useCarryover(r?.inspection_id);
  const tplItem = useRow<ChecklistItem>('checklist_items', r?.checklist_item_id);
  const bankItem = useRow<CheckpointBankItem>('checkpoint_bank', r?.bank_item_id);
  const [showHelp, setShowHelp] = useState(false);
  const [askIk, setAskIk] = useState(false);
  const [reason, setReason] = useState('');
  const [rev, setRev] = useState(0);
  const [openCamera, cameraInput] = useFilePicker((f) => addPhoto({ table: 'inspection_results', id }, f).catch(notifyError));

  if (r === undefined) return null;
  if (r === null) return <Screen top={<DarkHeader title="Sjekkpunkt" onBack={() => nav(-1)} />}><Empty>Fant ikke sjekkpunktet</Empty></Screen>;
  const locked = inspection?.status === 'fullfort' || inspection?.status === 'planlagt';
  const index = siblings.findIndex((s) => s.id === id);
  const prev = siblings[index - 1];
  const next = siblings[index + 1];
  const go = (target?: { id: string }) => target && nav(`/m/punkt/${target.id}`, { replace: true });
  const carried = carriedFor(carry, r);
  const save = (value: string | null) => saveResult({ ...r, result: value as InspectionResult['result'] }).catch(notifyError);
  // «Ikke kontrollert» spør alltid om årsak (forhåndsutfylt fra forrige kontroll)
  const setResult = (value: string | null) => {
    if (value === 'ik' && r.result !== 'ik') { setReason(r.comment ?? carried?.comment ?? ''); setAskIk(true); return Promise.resolve(); }
    return save(value);
  };
  const saveIk = async (withDeviation: boolean) => {
    setAskIk(false);
    try {
      const next = { ...r, result: 'ik' as const, comment: reason.trim() || null };
      await saveResult(next);
      setRev((x) => x + 1);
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
  const newDeviation = (kind: 'avvik' | 'anbefaling' | 'observasjon') => createDeviationFrom(r, kind).then((dId) => nav(`/m/avvik/${dId}`)).catch(notifyError);

  return (
    <Screen
      top={<DarkHeader title={inspection?.title ?? 'Sjekkpunkt'} onBack={() => nav(`/m/kontroll/${r.inspection_id}`, { replace: true })} />}
      bottom={<BottomBar onMenu={() => setMenu(true)}
        left={<ActionIcon variant="subtle" color="dark" size="xl" disabled={locked} aria-label="OK og neste"
          onClick={() => { void setResult('ok'); go(next); }}><IconCheck /></ActionIcon>}
        right={<ActionIcon variant="subtle" color="dark" size="xl" disabled={locked} onClick={openCamera} aria-label="Ta bilde"><IconCamera /></ActionIcon>} />}
    >
      {cameraInput}
      <Stack gap={4} align="center" p={12} style={{ background: C.group }}>
        <Group gap={4}>
          <ActionIcon variant="subtle" color="dark" disabled={!prev} onClick={() => go(prev)} aria-label="Forrige"><IconArrowLeft size={18} /></ActionIcon>
          <Text fw={600}>{index + 1} / {siblings.length}</Text>
          <ActionIcon variant="subtle" color="dark" disabled={!next} onClick={() => go(next)} aria-label="Neste"><IconArrowRight size={18} /></ActionIcon>
        </Group>
        {r.section && <Text size="xs" c="dimmed">{r.section}</Text>}
        <Text fw={600} ta="center">{r.item_text}</Text>
        {r.regulation_ref && <Text size="xs" c="dimmed">{r.regulation_ref}</Text>}
        {r.added_from && <Text size="xs" fw={600} c="#1565c0">Lagt til · {r.added_from}</Text>}
        {(() => {
          const help = bankItem ? bankGuidance(bankItem) : tplItem?.guidance;
          if (!help) return null;
          return showHelp
            ? <Text size="xs" ta="left" style={{ whiteSpace: 'pre-line' }} onClick={() => setShowHelp(false)}>{help}</Text>
            : <UnstyledButton onClick={() => setShowHelp(true)}><Text size="xs" c={C.accent} fw={600}>Vis veiledning</Text></UnstyledButton>;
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
      <Box p={12}>
        <SegmentedControl fullWidth disabled={locked} value={r.result ?? ''} color={r.result === 'avvik' ? 'red' : r.result === 'ok' ? 'green' : 'gray'}
          onChange={(v) => void setResult(v === r.result ? null : v)}
          data={[{ value: 'ok', label: 'OK' }, { value: 'avvik', label: 'Avvik' }, { value: 'ia', label: 'IA' }, { value: 'ik', label: 'Ikke k.' }]} />
        <Texts key={`${r.id}:${rev}`} r={r} locked={locked} />
        <PhotoStrip photos={photos} onAdd={locked ? undefined : (f) => addPhoto({ table: 'inspection_results', id }, f).catch(notifyError)}
          onDelete={locked ? undefined : (a) => deletePhoto(a).catch(notifyError)} />
      </Box>
      <Tabs value={tab} color={C.accent} onChange={(v) => setTab(v ?? 'tiltak')} bg="white">
        <Tabs.List grow>
          <Tabs.Tab value="tiltak">Tiltak {deviations.length}</Tabs.Tab>
          <Tabs.Tab value="malinger">Målinger {measurements.length}</Tabs.Tab>
        </Tabs.List>
      </Tabs>
      {tab === 'tiltak' ? (
        deviations.length === 0 ? <Empty>Ingen tiltak. Bruk «…» for nytt avvik, anbefaling eller observasjon.</Empty>
          : deviations.map((d) => {
            const Ico = d.kind === 'observasjon' ? IconEye : d.kind === 'anbefaling' ? IconThumbUp : IconAlertCircle;
            return (
              <Row key={d.id} onClick={() => nav(`/m/avvik/${d.id}`)}>
                <Ico size={20} color={d.kind === 'observasjon' ? C.obs : d.kind === 'anbefaling' ? C.anb : C.avvik} />
                <Box style={{ flex: 1, minWidth: 0 }}>
                  <Text fw={500}>{d.number != null ? `#${d.number} ` : ''}{d.title}</Text>
                  <Text size="xs" c="dimmed">{CATEGORIES.find((c) => c.value === categoryOf(d))?.label} · {statusLabel(d.status)}</Text>
                </Box>
                <IconChevronRight size={18} color="#868E96" />
              </Row>
            );
          })
      ) : (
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
function Texts({ r, locked }: { r: Local<InspectionResult>; locked: boolean }) {
  const [comment, setComment] = useState(r.comment ?? '');
  const [measured, setMeasured] = useState(r.measurement_type === 'number' ? (r.measured_value?.toString() ?? '') : (r.measured_text ?? ''));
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
      if (!nan && (next.comment !== cur.comment || next.measured_value !== cur.measured_value || next.measured_text !== cur.measured_text)) {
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
      {r.measurement_type !== 'none' && (
        <TextInput mt="sm" label={`Måling${r.measurement_unit ? ` (${r.measurement_unit})` : ''}`} disabled={locked} value={measured}
          inputMode={r.measurement_type === 'number' ? 'decimal' : 'text'} onChange={(e) => setMeasured(e.currentTarget.value)}
          error={outside ? 'Utenfor grenseverdi – vurder avvik' : undefined} description={!outside && limits ? `Grense: ${limits} ${r.measurement_unit ?? ''}` : undefined} />
      )}
      <Textarea mt="sm" label="Kommentar" autosize minRows={1} disabled={locked} value={comment} onChange={(e) => setComment(e.currentTarget.value)} />
    </>
  );
}
