import { MeasurementBlock } from './MeasurementView';
import { Badge, Button, Group, Stack, Text, TextInput, UnstyledButton } from '@mantine/core';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMe } from '../lib/auth';
import { insertRow, updateRow } from '../lib/db';
import { RESULTS } from '../lib/labels';
import type { Deviation, InspectionMeasurement, InspectionResult, ResultValue } from '../lib/types';
import { hasMeasurement, measurementLinesFor } from '../lib/measurements';
import { notifyError } from './Ui';

const ORDER: ResultValue[] = ['ok', 'avvik', 'ia', 'ik'];
const SHORT: Record<ResultValue, string> = { ok: 'OK', avvik: 'Avvik', ia: 'IA', ik: 'IK' };

/** Lagre ett felt på et sjekkpunkt og oppdater listen uten å laste alt på nytt. */
function useSaveResult(inspectionId: string) {
  const qc = useQueryClient();
  return async (r: InspectionResult, patch: Partial<InspectionResult>) => {
    const key = ['inspection_results', inspectionId];
    const prev = qc.getQueryData<InspectionResult[]>(key);
    qc.setQueryData<InspectionResult[]>(key, (l) => l?.map((x) => (x.id === r.id ? { ...x, ...patch } : x)));
    try {
      const saved = await updateRow<InspectionResult>('inspection_results', r.id, patch as Record<string, unknown>);
      qc.setQueryData<InspectionResult[]>(key, (l) => l?.map((x) => (x.id === r.id ? saved : x)));
    } catch (e) { qc.setQueryData(key, prev); notifyError(e); }
  };
}

/** Svarknapper OK / Avvik / IA / IK (klikk på valgt svar for å fjerne det). */
export function ResultButtons({ r, inspectionId, readOnly }: { r: InspectionResult; inspectionId: string; readOnly: boolean }) {
  const save = useSaveResult(inspectionId);
  if (readOnly) return r.result ? <Badge color={RESULTS[r.result].color}>{RESULTS[r.result].label}</Badge> : <Text size="sm" c="dimmed">–</Text>;
  return (
    <Group gap={4} wrap="nowrap">
      {ORDER.map((v) => {
        const on = r.result === v;
        const color = `var(--mantine-color-${RESULTS[v].color}-${v === 'ia' ? 6 : 7})`;
        return (
          <UnstyledButton key={v} title={RESULTS[v].label} onClick={() => void save(r, { result: on ? null : v })}
            style={{ padding: '3px 8px', borderRadius: 6, fontSize: 12, fontWeight: 700, border: `1px solid ${on ? color : 'var(--mantine-color-gray-3)'}`,
              background: on ? color : 'white', color: on ? 'white' : 'var(--mantine-color-gray-7)' }}>
            {SHORT[v]}
          </UnstyledButton>
        );
      })}
    </Group>
  );
}

/** Målingene på sjekkpunktet (føres under «Målinger»). Eldre kontroller kan ha verdien på selve punktet. */
export function MeasurementCell({ r, measurements }: { r: InspectionResult; measurements: InspectionMeasurement[] }) {
  const ms = measurements.filter((m) => m.inspection_result_id === r.id && (m.result ?? '').trim());
  if (ms.length) return <Stack gap={6}>{ms.map((m) => <MeasurementBlock key={m.id} m={m} pointText={r.item_text} />)}</Stack>;
  if (r.measured_value != null) return <Text size="sm">{r.measured_value} {r.measurement_unit ?? ''}</Text>;
  if (r.measured_text) return <Text size="sm">{r.measured_text}</Text>;
  return hasMeasurement(r) ? <Text size="xs" c="dimmed">Ikke målt</Text> : null;
}

/** Kommentar, lagres når feltet forlates. */
export function CommentCell({ r, inspectionId, readOnly }: { r: InspectionResult; inspectionId: string; readOnly: boolean }) {
  const save = useSaveResult(inspectionId);
  const [v, setV] = useState(r.comment ?? '');
  useEffect(() => { setV(r.comment ?? ''); }, [r.comment]);
  if (readOnly) return <Text size="sm">{r.comment ?? ''}</Text>;
  return <TextInput size="xs" placeholder="Kommentar" value={v} onChange={(e) => setV(e.currentTarget.value)}
    onBlur={() => { if ((v.trim() || null) !== (r.comment || null)) void save(r, { comment: v.trim() || null }); }} />;
}

/** «Opprett avvik» for et sjekkpunkt besvart med Avvik som ikke har avvik ennå. */
export function CreateDeviationButton({ r, installationId, deviations, measurements = [] }: { r: InspectionResult; installationId: string; deviations: Deviation[]; measurements?: InspectionMeasurement[] }) {
  const { orgId } = useMe();
  const nav = useNavigate();
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  if (r.result !== 'avvik') return null;
  const linked = deviations.filter((d) => d.inspection_result_id === r.id);
  if (linked.length) return null;
  return (
    <Button size="compact-xs" variant="light" color="red" mt={4} loading={busy} onClick={async () => {
      setBusy(true);
      try {
        const d = await insertRow<Deviation>('deviations', orgId, {
          installation_id: installationId, inspection_id: r.inspection_id, inspection_result_id: r.id,
          title: r.item_text, kind: 'avvik', status: 'apen',
          description: [...measurementLinesFor(r.id, measurements), r.comment].filter(Boolean).join('\n') || null,
        });
        qc.invalidateQueries({ queryKey: ['deviations'] });
        nav(`/avvik/${d.id}`);
      } catch (e) { notifyError(e); } finally { setBusy(false); }
    }}>+ Opprett avvik</Button>
  );
}
