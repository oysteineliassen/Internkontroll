import { ActionIcon, Box, Button, Checkbox, Group, NumberInput, SegmentedControl, Stack, Text, TextInput } from '@mantine/core';
import { IconCircleCheck, IconAlertTriangle, IconPlus, IconX } from '@tabler/icons-react';
import type { ReactNode } from 'react';
import { type BoilerInfo, expectedOhm, expectedText, OHM_WARN, ohmDiff } from '../lib/elkjel';
import {
  batteryCalc, batteryCalcSteps, defaultLines, fmtAh, type LineKind, type MultiValue, nextLabel, type ValueLine,
} from '../lib/multiValue';

/**
 * Flere verdier i én måling (Batteri 1, Batteri 2 … eller Hvile/Alarm for strømtrekk).
 * For strømtrekk vises batterikalkulatoren (NS 3960) under verdiene.
 * Brukes i appen (måling og sjekkpunkt) og på nettsiden (sjekkpunkt-tabellen, compact).
 */
export function MultiValueEditor({ value, kind, unit, onChange, readOnly, capacityFromForm, previous, compact, onAddDeviation, boiler, elements }: {
  value: MultiValue | null; kind: LineKind | null; unit: string | null | undefined; onChange: (v: MultiValue) => void;
  readOnly?: boolean; capacityFromForm?: number | null; previous?: (label: string) => ReactNode; compact?: boolean;
  /** Elementmotstand: forventet verdi og antall linjer, fra vedlegget «Elektrokjele». */
  boiler?: BoilerInfo | null; elements?: number | null;
  /** Vises når batteriet er for lite (lag avvik). */
  onAddDeviation?: () => void;
}) {
  const mv: MultiValue = value ?? { lines: kind ? defaultLines(kind, elements) : [{ label: 'Verdi 1', value: null }] };
  const size = compact ? 'xs' : 'md';
  const setLine = (i: number, patch: Partial<ValueLine>) => onChange({ ...mv, lines: mv.lines.map((l, j) => (j === i ? { ...l, ...patch } : l)) });
  const calc = kind === 'current' ? batteryCalc(mv, unit, capacityFromForm ?? null) : null;
  return (
    <Stack gap={compact ? 4 : 8}>
      {kind === 'element' && (
        <Box>
          <SegmentedControl size="xs" readOnly={readOnly} value={mv.connected ? 'til' : 'fra'} onChange={(v) => onChange({ ...mv, connected: v === 'til' })}
            data={[{ value: 'fra', label: 'Målt frakoblet' }, { value: 'til', label: 'Målt tilkoblet' }]} />
          <Text size="xs" c="dimmed" mt={4}>{boiler ? expectedText(boiler, !!mv.connected) : 'Fyll ut effekt og spenning per element i vedlegget «Elektrokjele» for å se forventet motstand.'}</Text>
        </Box>
      )}
      {mv.lines.map((l, i) => (
        <Box key={i}>
          <Group gap={6} wrap="nowrap" align="flex-end">
            <TextInput size={size} w={compact ? 70 : 120} value={l.label} readOnly={readOnly} aria-label="Navn"
              onChange={(e) => setLine(i, { label: e.currentTarget.value })} styles={{ input: { fontWeight: 600 } }} />
            <NumberInput size={size} style={{ flex: 1 }} hideControls decimalSeparator="," readOnly={readOnly} aria-label={`${l.label}: verdi`}
              placeholder={kind === 'current' && /alarm/i.test(l.label) ? 'Tomt = samme som hvile' : undefined}
              value={l.value == null ? '' : (l.value as number | string)} onChange={(v) => setLine(i, { value: v === '' ? null : v })}
              rightSection={unit ? <Text size="xs" c="dimmed">{unit}</Text> : null} rightSectionWidth={unit ? 40 : undefined} />
            {!readOnly && mv.lines.length > 1 && (
              <ActionIcon variant="subtle" color="gray" size={compact ? 'sm' : 'lg'} aria-label={`Fjern ${l.label}`}
                onClick={() => onChange({ ...mv, lines: mv.lines.filter((_, j) => j !== i) })}><IconX size={14} /></ActionIcon>
            )}
          </Group>
          {kind === 'element' && boiler && (() => {
            const p = ohmDiff(l.value, expectedOhm(boiler, !!mv.connected));
            if (p == null) return null;
            const warn = Math.abs(p) > OHM_WARN;
            return <Text size="xs" c={warn ? 'orange.8' : 'dimmed'}>{p >= 0 ? '+' : '−'}{Math.abs(Math.round(p))} % fra forventet{warn ? ' – kontroller elementet og hvordan det er målt' : ''}</Text>;
          })()}
          {previous?.(l.label)}
        </Box>
      ))}
      {!readOnly && (
        <Button size={compact ? 'compact-xs' : 'xs'} variant="subtle" leftSection={<IconPlus size={14} />} style={{ alignSelf: 'flex-start' }}
          onClick={() => onChange({ ...mv, lines: [...mv.lines, { label: nextLabel(kind, mv.lines), value: null }] })}>
          {kind === 'battery' ? 'Legg til batteri' : kind === 'element' ? 'Legg til element' : 'Legg til verdi'}
        </Button>
      )}

      {kind === 'current' && (
        <Box p={compact ? 6 : 10} style={{ borderRadius: 10, background: '#F3F8F9', border: '1px solid #D5E8EB' }}>
          <Text size={compact ? 'xs' : 'sm'} fw={700} c="#2B6B78">Batterikapasitet etter NS 3960</Text>
          <Checkbox mt={6} size="xs" disabled={readOnly} checked={mv.hours === 12} onChange={(e) => onChange({ ...mv, hours: e.currentTarget.checked ? 12 : 24 })}
            label="Alarmmottak med garantert responstid (12 timer i stedet for 24)" />
          <Group gap={6} mt={6} wrap="nowrap" align="center">
            <Text size="xs" c="dimmed" style={{ flex: 1 }}>
              Installert batteri{capacityFromForm != null && mv.capacity_ah == null ? ' (fra skjemaet Brannalarmsentral)' : ''}:
            </Text>
            <NumberInput size="xs" w={110} hideControls decimalSeparator="," readOnly={readOnly} aria-label="Installert batterikapasitet (Ah)"
              placeholder={capacityFromForm != null ? String(capacityFromForm).replace('.', ',') : 'Ah'}
              value={mv.capacity_ah ?? ''} onChange={(v) => onChange({ ...mv, capacity_ah: v === '' ? null : Number(v) })}
              rightSection={<Text size="xs" c="dimmed">Ah</Text>} rightSectionWidth={30} />
          </Group>
          {calc ? <>
            <Stack gap={2} mt={8}>
              {batteryCalcSteps(calc).map((s) => <Text key={s} size="xs" ff="monospace">{s}</Text>)}
            </Stack>
            {calc.ok == null
              ? <Text size="sm" mt={6}>Batteriet må være minst <b>{fmtAh(calc.required)}</b>. Fyll inn installert kapasitet for å sammenligne.</Text>
              : calc.ok
                ? <Group gap={6} mt={6} wrap="nowrap"><IconCircleCheck size={18} color="#2E7D32" /><Text size="sm" c="#2E7D32" fw={600}>OK: {fmtAh(calc.capacity!)} er større enn kravet på {fmtAh(calc.required)}</Text></Group>
                : <Box mt={6}>
                    <Group gap={6} wrap="nowrap"><IconAlertTriangle size={18} color="#C62828" /><Text size="sm" c="#C62828" fw={600}>For lite batteri: {fmtAh(calc.capacity!)} er mindre enn kravet på {fmtAh(calc.required)}</Text></Group>
                    {onAddDeviation && !readOnly && <Button mt={6} size="xs" color="red" variant="light" onClick={onAddDeviation}>Registrer avvik</Button>}
                  </Box>}
          </> : <Text size="xs" c="dimmed" mt={6}>Fyll inn strømtrekk i hvile (og alarm) for å regne ut nødvendig batterikapasitet.</Text>}
        </Box>
      )}
    </Stack>
  );
}
