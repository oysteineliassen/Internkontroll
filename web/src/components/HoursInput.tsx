import { NumberInput, type NumberInputProps } from '@mantine/core';

/** Timer brukt på kontrollen. Brukes ved fullføring, i planleggingen og i årsrapporten. */
export function HoursInput({ value, onChange, ...rest }: { value: number | null; onChange: (v: number | null) => void } & Omit<NumberInputProps, 'value' | 'onChange'>) {
  return (
    <NumberInput min={0} max={9999} decimalScale={1} decimalSeparator="," allowedDecimalSeparators={[',', '.']} allowNegative={false} hideControls inputMode="decimal"
      value={value ?? ''} onChange={(x) => onChange(x === '' || Number.isNaN(Number(x)) ? null : Number(x))} {...rest} />
  );
}
export const HOURS_LABEL = { label: 'Timer brukt (valgfritt)', description: 'Inkludert rapportering. Telles i årsrapporten.' };
