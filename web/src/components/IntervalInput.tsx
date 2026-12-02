import { Chip, Group, NumberInput, Stack } from '@mantine/core';
import { intervalLabel } from '../lib/labels';

const QUICK = [3, 6, 12, 24, 36, 60];

/** Intervall i måneder: fritt antall, med hurtigvalg. Tom = ingen gjentakelse. */
export function IntervalInput({ value, onChange }: { value: number | null | undefined; onChange: (v: number | null) => void }) {
  return (
    <Stack gap={6}>
      <NumberInput label="Intervall (måneder)" placeholder="Ingen gjentakelse" min={1} max={120} allowDecimal={false} allowNegative={false}
        value={value ?? ''} onChange={(x) => onChange(x === '' || !Number(x) ? null : Math.min(120, Math.max(1, Math.round(Number(x)))))}
        description={value ? `Gjentas ${intervalLabel(value)} – neste kontroll planlegges når denne fullføres` : 'Neste kontroll planlegges automatisk når denne fullføres'} />
      <Group gap={6}>
        {QUICK.map((m) => (
          <Chip key={m} size="xs" checked={value === m} onChange={() => onChange(value === m ? null : m)}>{m} mnd</Chip>
        ))}
      </Group>
    </Stack>
  );
}
