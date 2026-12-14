import { Box, Text } from '@mantine/core';
import { readMulti, toNum } from '../lib/multiValue';
import type { InspectionMeasurement } from '../lib/types';

type M = Pick<InspectionMeasurement, 'element' | 'type' | 'result' | 'result_values' | 'unit' | 'min_result' | 'max_result'>;

/** Tall med komma og uten unødvendige desimaler; tekst vises som den er. */
export const fmtValue = (v: unknown) => {
  const n = toNum(v);
  if (n == null) return v == null ? '' : String(v);
  return String(Math.round(n * 1000) / 1000).replace('.', ',');
};

/** Verdiene i målingen: én linje per batteri/hvile/alarm, ellers én linje uten etikett. */
export function valueRows(m: M): { label: string | null; value: string; num: number | null }[] {
  const mv = readMulti(m.result_values);
  if (mv?.lines.length) return mv.lines.filter((l) => l.value != null && String(l.value).trim() !== '')
    .map((l) => ({ label: l.label, value: fmtValue(l.value), num: toNum(l.value) }));
  const r = (m.result ?? '').trim();
  // Enheten står i egen kolonne / bak tallet – fjern den om den også står i resultatet
  const u = (m.unit ?? '').trim();
  const bare = u && r.endsWith(u) ? r.slice(0, -u.length).trim() : r;
  return r ? [{ label: null, value: fmtValue(bare) || bare, num: toNum(bare) }] : [];
}

const outside = (n: number | null, m: M) => {
  if (n == null) return false;
  const min = toNum(m.min_result), max = toNum(m.max_result);
  return (min != null && n < min) || (max != null && n > max);
};

export const limitsText = (m: M) => {
  const min = (m.min_result ?? '').trim(), max = (m.max_result ?? '').trim();
  if (min && max) return `${min}–${max}`;
  if (min) return `min ${min}`;
  if (max) return `maks ${max}`;
  return '';
};

/**
 * Verdiene som et lite rutenett: etikett til venstre (Batteri 1 …), verdi til høyre med enhet.
 * Verdier utenfor grensene vises i rødt.
 */
export function ValueGrid({ m, withUnit = true, size = 'sm' }: { m: M; withUnit?: boolean; size?: 'xs' | 'sm' }) {
  const rows = valueRows(m);
  if (!rows.length) return <Text size={size} c="dimmed">–</Text>;
  const unit = withUnit && m.unit ? ` ${m.unit}` : '';
  return (
    <Box style={{ display: 'grid', gridTemplateColumns: rows.some((r) => r.label) ? 'auto auto' : 'auto', columnGap: 12, rowGap: 0, justifyContent: 'start', alignItems: 'baseline' }}>
      {rows.map((r, i) => [
        r.label ? <Text key={`l${i}`} size={size} c="dimmed" style={{ whiteSpace: 'nowrap' }}>{r.label}</Text> : null,
        <Text key={`v${i}`} size={size} fw={600} c={outside(r.num, m) ? 'red' : undefined} style={{ fontVariantNumeric: 'tabular-nums', textAlign: 'right', whiteSpace: 'nowrap' }}>
          {r.value}{unit}
        </Text>,
      ])}
    </Box>
  );
}

/** Måling på et sjekkpunkt: hva som er målt (når det sier noe mer enn punktet), verdiene og grensene. */
export function MeasurementBlock({ m, pointText }: { m: M; pointText?: string }) {
  const same = (a?: string | null) => !!a && !!pointText && a.trim().toLowerCase() === pointText.trim().toLowerCase();
  const what = [m.element, same(m.type) ? null : m.type].filter((x) => x && x.trim()).join(' · ');
  const lim = limitsText(m);
  return (
    <Box>
      {what && <Text size="xs" c="dimmed" lh={1.3}>{what}</Text>}
      <ValueGrid m={m} />
      {lim && <Text size="xs" c="dimmed" lh={1.3}>Grense {lim}{m.unit ? ` ${m.unit}` : ''}</Text>}
    </Box>
  );
}
