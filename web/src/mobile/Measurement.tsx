import { withUnit } from '../lib/multiValue';
import { ActionIcon, Alert, Box, Button, Chip, Group, Modal, ScrollArea, Stack, Text, TextInput } from '@mantine/core';
import { isOutside, measurementPlan, measurementPrefill } from '../lib/measurements';
import { IconArrowRight, IconCheck, IconTrash } from '@tabler/icons-react';
import { useEffect, useState } from 'react';
import { MultiValueEditor } from '../components/MultiValueEditor';
import { lineKey } from '../lib/history';
import { defaultLines, lineKindFor, linesText, linesTitle, type MultiValue, readMulti } from '../lib/multiValue';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import type { Inspection, InspectionMeasurement, InspectionResult } from '../lib/types';
import { createDeviationFrom, createStandaloneDeviation, deleteMeasurement, type Local, newMeasurement, saveMeasurement } from '../offline/repo';
import { localDb } from '../offline/localdb';
import { LeaveDialog, useLeaveGuard } from './LeaveGuard';
import { C, DarkHeader, Screen } from './ui';
import { boilerInfo, elementCount } from '../lib/elkjel';
import { useBatteryCapacity, useInspectionForms, useInstallationHistory, useRows } from './data';
import { PreviousValue } from '../components/History';
import { measurementKey } from '../lib/history';
import { notifyError } from './util';

/** «Sentral · Spenning: 230 V (min 207, maks 253)» */
export function measurementText(m: Pick<InspectionMeasurement, 'element' | 'type' | 'unit' | 'result' | 'min_result' | 'max_result'>) {
  const what = [m.element, m.type].filter((x) => x && x.trim()).join(' · ');
  const value = withUnit(m.result, m.unit) || '–';
  const limits = [m.min_result && `min ${m.min_result}`, m.max_result && `maks ${m.max_result}`].filter(Boolean).join(', ');
  return `${what ? `${what}: ` : ''}${value}${limits ? ` (${limits})` : ''}`;
}

/** Det brukeren kan ha ført inn. Tomme batterilinjer teller ikke som endring. */
function entered(m: InspectionMeasurement | null, mv: MultiValue | null): string {
  if (!m) return '';
  const lines = (mv?.lines ?? []).filter((l) => l.value != null && String(l.value).trim() !== '').map((l) => [l.label, String(l.value)]);
  return JSON.stringify([[m.element, m.type, m.unit, m.result, m.min_result, m.max_result].map((v) => (v ?? '').trim()), lines, mv?.capacity_ah ?? null, mv?.hours ?? 24, !!mv?.connected]);
}

const TYPES: [string, string][] = [
  ['Spenning', 'V'], ['Strøm', 'A'], ['Isolasjonsmotstand', 'MΩ'], ['Kontinuitet', 'Ω'], ['Jordingsmotstand', 'Ω'],
  ['Utløsetid jordfeil', 'ms'], ['Utløsestrøm jordfeil', 'mA'], ['Batterispenning', 'V'], ['Lydnivå', 'dB'], ['Belysningsstyrke', 'lux'], ['Temperatur', '°C'],
];
const UNITS = ['V', 'A', 'mA', 'MΩ', 'Ω', 'ms', 'dB', 'lux', '°C', '%'];

/** Skjema for én måling: element, type, enhet, resultat og min/maks (som i Norik). */
export function MeasurementPage() {
  const nav = useNavigate();
  const location = useLocation();
  const [params] = useSearchParams();
  const id = params.get('id');
  const inspectionId = params.get('inspectionId') ?? '';
  const resultId = params.get('resultId');
  const [m, setM] = useState<Local<InspectionMeasurement> | null>(null);
  const [itemText, setItemText] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [installationId, setInstallationId] = useState<string | null>(null);
  const history = useInstallationHistory(installationId);
  const [mv, setMv] = useState<MultiValue | null>(null);
  const capacity = useBatteryCapacity(inspectionId);
  const forms = useInspectionForms(inspectionId) ?? [];
  const elements = elementCount(forms);
  const siblings = useRows<Local<InspectionMeasurement>>('inspection_measurements', 'inspection_id', inspectionId, (a, b) => a.sort_order - b.sort_order) ?? [];
  const results = useRows<Local<InspectionResult>>('inspection_results', 'inspection_id', inspectionId, (a, b) => a.sort_order - b.sort_order) ?? [];
  const [result, setResult] = useState<Local<InspectionResult> | null>(null);
  const [loaded, setLoaded] = useState('');
  const guard = useLeaveGuard(m != null && entered(m, mv) !== loaded);

  useEffect(() => {
    (async () => {
      const db = localDb();
      const existing = id ? ((await db.t('inspection_measurements').get(id)) as unknown as Local<InspectionMeasurement> | undefined) : undefined;
      const insp = (await db.t('inspections').get(inspectionId)) as unknown as Inspection | undefined;
      setInstallationId(insp?.installation_id ?? null);
      const rid = existing?.inspection_result_id ?? resultId;
      const r = rid ? ((await db.t('inspection_results').get(rid)) as unknown as Local<InspectionResult> | undefined) : undefined;
      // Ny måling fra et målepunkt i sjekklisten: type, enhet og grenseverdier fra malen
      const mm = existing ?? (insp ? { ...newMeasurement(insp, resultId), ...(r ? measurementPrefill(r) : {}) } : null);
      setM(mm);
      setMv(readMulti(mm?.result_values));
      setLoaded(entered(mm, readMulti(mm?.result_values)));
      setResult(r ?? null);
      setItemText(r?.item_text ?? null);
    })().catch(notifyError);
    // location.key: «Lagre og ny måling» åpner samme side på nytt – start da med en tom måling
  }, [id, inspectionId, resultId, location.key]);

  if (!m) return <Screen top={<DarkHeader title="Måling" onBack={() => nav(-1)} />}>{null}</Screen>;
  const set = (k: keyof InspectionMeasurement, v: string) => setM({ ...m, [k]: v.slice(0, 50) });
  // Flere verdier: batterispenning (Batteri 1, 2 …) og strømtrekk (Hvile/Alarm + kalkulator)
  const kind = lineKindFor(m.element, m.type);
  const multi = kind != null || mv != null;
  const store = async () => {
    const clean = (v: string | null) => (v && v.trim() ? v.trim() : null);
    const lines = mv ?? (kind ? { lines: defaultLines(kind, elements) } : null);
    await saveMeasurement({
      ...m, element: clean(m.element), type: clean(m.type), unit: clean(m.unit), min_result: clean(m.min_result), max_result: clean(m.max_result),
      ...(multi && lines ? { result: linesText(lines.lines, clean(m.unit)).slice(0, 200) || null, result_values: lines } : { result: clean(m.result) }),
    });
  };
  const save = () => store().then(guard.leave).catch(notifyError);
  // «Neste måling»: lagre og gå til neste i listen, eller en ny hvis dette var den siste (erstatter i historikken,
  // så «tilbake» går til Målinger-fanen)
  const saveAndNext = () => store().then(() => {
    // Neste i Målinger-fanen: neste måling, eller neste målepunkt som ikke er målt, ellers en ny generell måling
    const plan = measurementPlan(results, siblings);
    const idx = plan.findIndex((p) => (p.measurement ? p.measurement.id === m.id : false));
    const next = idx >= 0 ? plan[idx + 1] : plan.find((p) => !p.measurement && p.result?.id !== m.inspection_result_id);
    nav(next?.measurement ? `/m/maling?id=${next.measurement.id}&inspectionId=${inspectionId}`
      : next?.result ? `/m/maling?inspectionId=${inspectionId}&resultId=${next.result.id}`
        : `/m/maling?inspectionId=${inspectionId}`, { replace: true });
  }).catch(notifyError);
  const addDeviation = () => store().then(async () => {
    if (!installationId) return;
    const dId = await createStandaloneDeviation(installationId, inspectionId, 'avvik', {
      title: 'Batterikapasiteten dekker ikke strømtrekket', severity: 2,
      description: linesText((mv ?? { lines: [] }).lines, m.unit), action_text: 'Beregne nødstrøm på nytt og skifte til større batterier',
    });
    nav(`/m/avvik/${dId}`);
  }).catch(notifyError);
  const plan = measurementPlan(results, siblings);
  const pos = plan.findIndex((p) => p.measurement?.id === m.id);
  const hasNext = pos >= 0 ? pos < plan.length - 1 : plan.some((p) => !p.measurement && p.result?.id !== m.inspection_result_id);
  // Utenfor grenseverdi: tilby avvik på sjekkpunktet (ingenting skjer automatisk)
  const lines = mv ?? null;
  const outside = isOutside({ ...m, result: multi && lines ? linesText(lines.lines, m.unit) : m.result, result_values: lines ?? undefined });
  const markDeviation = () => store().then(async () => {
    if (!result) return;
    const dId = await createDeviationFrom(result, 'avvik');
    nav(`/m/avvik/${dId}`);
  }).catch(notifyError);

  return (
    <Screen
      top={<DarkHeader title="Måling" onBack={guard.back} right={<Group gap={4}>
        {id && <ActionIcon variant="transparent" c="white" onClick={() => setConfirmDelete(true)} aria-label="Slett"><IconTrash /></ActionIcon>}
        <Button variant="transparent" c="white" onClick={guard.back}>AVBRYT</Button>
      </Group>} />}
      bottom={
        <Group h={64} px={12} gap={10} wrap="nowrap" style={{ background: 'white', borderTop: `1px solid ${C.line}`, paddingBottom: 'env(safe-area-inset-bottom)', boxSizing: 'content-box' }}>
          <Button variant="default" size="md" style={{ flex: 1 }} leftSection={<IconCheck size={18} />} onClick={save}>Lagre</Button>
          <Button color="dark" size="md" style={{ flex: 1.4 }} rightSection={<IconArrowRight size={18} />} onClick={saveAndNext}>{hasNext ? 'Neste måling' : 'Lagre og ny måling'}</Button>
        </Group>
      }
    >
      <Stack p={12} gap="sm">
        <Text size="sm" c="dimmed">{itemText ?? 'Generell måling (ikke knyttet til sjekkpunkt)'}</Text>
        <TextInput label="Element" placeholder="F.eks. Sentral, kurs 3, detektor 1.034" value={m.element ?? ''} onChange={(e) => set('element', e.currentTarget.value)} />
        <Group grow gap="sm">
          <TextInput label="Type" value={m.type ?? ''} onChange={(e) => set('type', e.currentTarget.value)} />
          <TextInput label="Enhet" value={m.unit ?? ''} onChange={(e) => set('unit', e.currentTarget.value)} maw={120} />
        </Group>
        <ScrollArea type="never"><Group gap={6} wrap="nowrap">
          {TYPES.map(([t, u]) => <Chip key={t} size="xs" checked={m.type === t} onChange={() => setM({ ...m, type: t, unit: m.unit || u })}>{t}</Chip>)}
        </Group></ScrollArea>
        <ScrollArea type="never"><Group gap={6} wrap="nowrap">
          {UNITS.map((u) => <Chip key={u} size="xs" checked={m.unit === u} onChange={() => setM({ ...m, unit: u })}>{u}</Chip>)}
        </Group></ScrollArea>
        {multi ? (
          <Box>
            <Text size="sm" fw={500} mb={4}>{linesTitle(kind)}</Text>
            <MultiValueEditor value={mv} kind={kind} unit={m.unit} onChange={setMv} capacityFromForm={capacity ?? null} onAddDeviation={addDeviation} boiler={boilerInfo(forms)} elements={elements}
              previous={(label) => <PreviousValue trend={history?.trends.get(lineKey(measurementKey(m), label))} />} />
          </Box>
        ) : <>
          <TextInput label="Resultat" value={m.result ?? ''} onChange={(e) => set('result', e.currentTarget.value)} description={`${(m.result ?? '').length} / 50`} />
          {/* Forrige måling av samme element og type på anlegget */}
          <PreviousValue trend={history?.trends.get(measurementKey(m))} />
        </>}
        {outside && (
          <Alert color="red" variant="light" title="Utenfor grenseverdi">
            {result ? <>
              <Text size="sm">Vil du registrere avvik på sjekkpunktet? Målingen tas med i avviksteksten.</Text>
              {result.result !== 'avvik' && <Button mt="xs" size="xs" color="red" onClick={markDeviation}>Registrer avvik</Button>}
            </> : <Text size="sm">Målingen er ikke knyttet til et sjekkpunkt.</Text>}
          </Alert>
        )}
        <Group grow gap="sm">
          <TextInput label="Min resultat" value={m.min_result ?? ''} onChange={(e) => set('min_result', e.currentTarget.value)} />
          <TextInput label="Maks resultat" value={m.max_result ?? ''} onChange={(e) => set('max_result', e.currentTarget.value)} />
        </Group>
        <Box h={20} />
      </Stack>
      <LeaveDialog guard={guard} onSave={save} text="Målingen har verdier som ikke er lagret." />
      <Modal opened={confirmDelete} onClose={() => setConfirmDelete(false)} title="Slette målingen?" centered>
        <Group justify="flex-end"><Button variant="default" onClick={() => setConfirmDelete(false)}>Avbryt</Button>
          <Button color="red" onClick={() => deleteMeasurement(m).then(guard.leave).catch(notifyError)}>Slett</Button></Group>
      </Modal>
    </Screen>
  );
}
