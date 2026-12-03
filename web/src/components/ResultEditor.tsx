import { Badge, Button, Group, NumberInput, Text, TextInput, UnstyledButton } from '@mantine/core';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { firstNumber, lineKindFor, type MultiValue, readMulti } from '../lib/multiValue';
import { MultiValueEditor } from './MultiValueEditor';
import { useNavigate } from 'react-router-dom';
import { useMe } from '../lib/auth';
import { insertRow, updateRow } from '../lib/db';
import { RESULTS } from '../lib/labels';
import type { Deviation, InspectionResult, ResultValue } from '../lib/types';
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

/** Måling (tall eller tekst), lagres når feltet forlates. Utenfor grenseverdi markeres rødt. */
export function MeasurementCell({ r, inspectionId, readOnly, capacity }: { r: InspectionResult; inspectionId: string; readOnly: boolean; capacity?: number | null }) {
  const kind = r.measurement_type === 'number' ? lineKindFor(r.item_text) : null;
  if (kind) return <MultiCell r={r} inspectionId={inspectionId} readOnly={readOnly} kind={kind} capacity={capacity ?? null} />;
  return <SingleMeasurementCell r={r} inspectionId={inspectionId} readOnly={readOnly} />;
}

/** Batterispenning / strømtrekk: én verdi per batteri eller Hvile/Alarm, med kalkulator. Lagres litt etter siste endring. */
function MultiCell({ r, inspectionId, readOnly, kind, capacity }: {
  r: InspectionResult; inspectionId: string; readOnly: boolean; kind: NonNullable<ReturnType<typeof lineKindFor>>; capacity: number | null;
}) {
  const save = useSaveResult(inspectionId);
  const [mv, setMv] = useState<MultiValue | null>(() => readMulti(r.measured_values));
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    if (!mv) return;
    const t = setTimeout(() => { void save(r, { measured_values: mv, measured_value: firstNumber(mv.lines) }); }, 700);
    return () => clearTimeout(t);
  }, [mv]); // eslint-disable-line react-hooks/exhaustive-deps
  return <MultiValueEditor compact value={mv} kind={kind} unit={r.measurement_unit} onChange={setMv} readOnly={readOnly} capacityFromForm={capacity} />;
}

function SingleMeasurementCell({ r, inspectionId, readOnly }: { r: InspectionResult; inspectionId: string; readOnly: boolean }) {
  const save = useSaveResult(inspectionId);
  const [num, setNum] = useState<string | number>(r.measured_value ?? '');
  const [txt, setTxt] = useState(r.measured_text ?? '');
  useEffect(() => { setNum(r.measured_value ?? ''); setTxt(r.measured_text ?? ''); }, [r.measured_value, r.measured_text]);
  if (r.measurement_type === 'none') return null;
  const n = typeof num === 'number' ? num : num === '' ? null : Number(String(num).replace(',', '.'));
  const outside = n != null && ((r.limit_min != null && n < r.limit_min) || (r.limit_max != null && n > r.limit_max));
  if (readOnly) {
    const shown = r.measurement_type === 'number' ? (r.measured_value != null ? `${r.measured_value} ${r.measurement_unit ?? ''}` : '–') : (r.measured_text ?? '–');
    return <Text size="sm" c={outside ? 'red' : undefined}>{shown}</Text>;
  }
  return r.measurement_type === 'number'
    ? <NumberInput size="xs" hideControls decimalSeparator="," value={num} onChange={setNum} error={outside ? ' ' : undefined}
        rightSection={r.measurement_unit ? <Text size="xs" c="dimmed">{r.measurement_unit}</Text> : null} rightSectionWidth={r.measurement_unit ? 46 : undefined}
        title={[r.limit_min != null && `min ${r.limit_min}`, r.limit_max != null && `maks ${r.limit_max}`].filter(Boolean).join(' · ') || undefined}
        onBlur={() => { if ((n ?? null) !== (r.measured_value ?? null)) void save(r, { measured_value: n }); }} />
    : <TextInput size="xs" value={txt} onChange={(e) => setTxt(e.currentTarget.value)}
        onBlur={() => { if ((txt || null) !== (r.measured_text || null)) void save(r, { measured_text: txt || null }); }} />;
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
export function CreateDeviationButton({ r, installationId, deviations }: { r: InspectionResult; installationId: string; deviations: Deviation[] }) {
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
          title: r.item_text, description: r.comment, kind: 'avvik', status: 'apen',
        });
        qc.invalidateQueries({ queryKey: ['deviations'] });
        nav(`/avvik/${d.id}`);
      } catch (e) { notifyError(e); } finally { setBusy(false); }
    }}>+ Opprett avvik</Button>
  );
}
