import { TextInput } from '@mantine/core';
import { DateInput } from '@mantine/dates';
import dayjs from 'dayjs';
import { fmtDate } from '../lib/labels';
import type { Inspection } from '../lib/types';

/**
 * Feltet «Kontrolldato» ved fullføring. Foreslår datoen fra sist når kontrollen har vært fullført før.
 * [native]: telefonens egen datovelger (appen). Nettsiden bruker samme datofelt som ellers (DD.MM.ÅÅÅÅ).
 */
export function CompletionDate({ k, day, onChange, native }: {
  k: Pick<Inspection, 'completed_at' | 'started_at'>; day: string; onChange: (day: string) => void; native?: boolean;
}) {
  const today = dayjs().format('YYYY-MM-DD');
  const common = {
    label: 'Kontrolldato',
    error: !day ? 'Velg dato' : day > today ? 'Datoen kan ikke være fram i tid' : undefined,
    description: k.completed_at ? `Kontrollen var fullført ${fmtDate(k.completed_at)}. Datoen beholdes hvis du ikke endrer den.` : 'Datoen som står i rapporten.',
  };
  if (native) return <TextInput type="date" {...common} value={day} max={today} onChange={(e) => onChange(e.currentTarget.value)} />;
  return (
    <DateInput {...common} valueFormat="DD.MM.YYYY" maxDate={new Date()} value={day ? dayjs(day).toDate() : null}
      popoverProps={{ withinPortal: true }} onChange={(d) => onChange(d ? dayjs(d).format('YYYY-MM-DD') : '')} />
  );
}
export const validDay = (day: string) => !!day && day <= dayjs().format('YYYY-MM-DD');
