import { ActionIcon, Box, Button, Chip, Group, Modal, ScrollArea, Stack, Text, TextInput } from '@mantine/core';
import { IconCheck, IconTrash } from '@tabler/icons-react';
import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import type { Inspection, InspectionMeasurement, InspectionResult } from '../lib/types';
import { deleteMeasurement, type Local, newMeasurement, saveMeasurement } from '../offline/repo';
import { localDb } from '../offline/localdb';
import { BottomBar, DarkHeader, Screen } from './ui';
import { useInstallationHistory } from './data';
import { PreviousValue } from '../components/History';
import { measurementKey } from '../lib/history';
import { notifyError } from './util';

/** «Sentral · Spenning: 230 V (min 207, maks 253)» */
export function measurementText(m: Pick<InspectionMeasurement, 'element' | 'type' | 'unit' | 'result' | 'min_result' | 'max_result'>) {
  const what = [m.element, m.type].filter((x) => x && x.trim()).join(' · ');
  const value = [m.result, m.unit].filter((x) => x && x.trim()).join(' ') || '–';
  const limits = [m.min_result && `min ${m.min_result}`, m.max_result && `maks ${m.max_result}`].filter(Boolean).join(', ');
  return `${what ? `${what}: ` : ''}${value}${limits ? ` (${limits})` : ''}`;
}

const TYPES: [string, string][] = [
  ['Spenning', 'V'], ['Strøm', 'A'], ['Isolasjonsmotstand', 'MΩ'], ['Kontinuitet', 'Ω'], ['Jordingsmotstand', 'Ω'],
  ['Utløsetid jordfeil', 'ms'], ['Utløsestrøm jordfeil', 'mA'], ['Batterispenning', 'V'], ['Lydnivå', 'dB'], ['Belysningsstyrke', 'lux'], ['Temperatur', '°C'],
];
const UNITS = ['V', 'A', 'mA', 'MΩ', 'Ω', 'ms', 'dB', 'lux', '°C', '%'];

/** Skjema for én måling: element, type, enhet, resultat og min/maks (som i Norik). */
export function MeasurementPage() {
  const nav = useNavigate();
  const [params] = useSearchParams();
  const id = params.get('id');
  const inspectionId = params.get('inspectionId') ?? '';
  const resultId = params.get('resultId');
  const [m, setM] = useState<Local<InspectionMeasurement> | null>(null);
  const [itemText, setItemText] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [installationId, setInstallationId] = useState<string | null>(null);
  const history = useInstallationHistory(installationId);

  useEffect(() => {
    (async () => {
      const db = localDb();
      const existing = id ? ((await db.t('inspection_measurements').get(id)) as unknown as Local<InspectionMeasurement> | undefined) : undefined;
      const insp = (await db.t('inspections').get(inspectionId)) as unknown as Inspection | undefined;
      setInstallationId(insp?.installation_id ?? null);
      const mm = existing ?? (insp ? newMeasurement(insp, resultId) : null);
      setM(mm);
      const rid = mm?.inspection_result_id;
      setItemText(rid ? (((await db.t('inspection_results').get(rid)) as unknown as InspectionResult | undefined)?.item_text ?? null) : null);
    })().catch(notifyError);
  }, [id, inspectionId, resultId]);

  if (!m) return <Screen top={<DarkHeader title="Måling" onBack={() => nav(-1)} />}>{null}</Screen>;
  const set = (k: keyof InspectionMeasurement, v: string) => setM({ ...m, [k]: v.slice(0, 50) });
  const save = () => {
    const clean = (v: string | null) => (v && v.trim() ? v.trim() : null);
    saveMeasurement({ ...m, element: clean(m.element), type: clean(m.type), unit: clean(m.unit), result: clean(m.result), min_result: clean(m.min_result), max_result: clean(m.max_result) })
      .then(() => nav(-1)).catch(notifyError);
  };

  return (
    <Screen
      top={<DarkHeader title="Måling" onBack={() => nav(-1)} right={<Group gap={4}>
        {id && <ActionIcon variant="transparent" c="white" onClick={() => setConfirmDelete(true)} aria-label="Slett"><IconTrash /></ActionIcon>}
        <Button variant="transparent" c="white" onClick={() => nav(-1)}>AVBRYT</Button>
      </Group>} />}
      bottom={<BottomBar onMenu={save} center={<IconCheck />} />}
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
        <TextInput label="Resultat" value={m.result ?? ''} onChange={(e) => set('result', e.currentTarget.value)} description={`${(m.result ?? '').length} / 50`} />
        {/* Forrige måling av samme element og type på anlegget */}
        <PreviousValue trend={history?.trends.get(measurementKey(m))} />
        <Group grow gap="sm">
          <TextInput label="Min resultat" value={m.min_result ?? ''} onChange={(e) => set('min_result', e.currentTarget.value)} />
          <TextInput label="Maks resultat" value={m.max_result ?? ''} onChange={(e) => set('max_result', e.currentTarget.value)} />
        </Group>
        <Box h={20} />
      </Stack>
      <Modal opened={confirmDelete} onClose={() => setConfirmDelete(false)} title="Slette målingen?" centered>
        <Group justify="flex-end"><Button variant="default" onClick={() => setConfirmDelete(false)}>Avbryt</Button>
          <Button color="red" onClick={() => deleteMeasurement(m).then(() => nav(-1)).catch(notifyError)}>Slett</Button></Group>
      </Modal>
    </Screen>
  );
}
