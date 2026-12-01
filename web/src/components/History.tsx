import { Badge, Button, Group, Stack, Text, Timeline, UnstyledButton } from '@mantine/core';
import { IconAlertTriangle, IconCircleCheck, IconClipboardCheck, IconMessage, IconTool } from '@tabler/icons-react';
import { useState } from 'react';
import type { HistoryEvent, HistoryTone, Trend } from '../lib/history';
import { trendChange } from '../lib/history';
import { fmtDate } from '../lib/labels';

const TONE: Record<HistoryTone, { color: string; icon: typeof IconClipboardCheck }> = {
  kontroll: { color: 'dark', icon: IconClipboardCheck },
  avvik3: { color: 'red', icon: IconAlertTriangle },
  avvik: { color: 'orange', icon: IconAlertTriangle },
  utbedret: { color: 'yellow', icon: IconTool },
  lukket: { color: 'green', icon: IconCircleCheck },
  ordre: { color: 'grape', icon: IconTool },
  merknad: { color: 'gray', icon: IconMessage },
};

/** Tidslinje for et anlegg (nettside og mobilapp). Viser de nyeste først, resten bak «Vis alt». */
export function HistoryTimeline({ events, onOpen, initial = 12 }: { events: HistoryEvent[]; onOpen: (e: HistoryEvent) => void; initial?: number }) {
  const [all, setAll] = useState(false);
  if (!events.length) return <Text size="sm" c="dimmed">Ingen historikk ennå</Text>;
  const shown = all ? events : events.slice(0, initial);
  return (
    <>
      <Timeline bulletSize={24} lineWidth={2}>
        {shown.map((e, i) => {
          const t = TONE[e.tone];
          return (
            <Timeline.Item key={`${e.link.id}-${e.at}-${i}`} color={t.color} bullet={<t.icon size={13} />}
              title={<UnstyledButton onClick={() => onOpen(e)}><Text size="sm" fw={600}>{e.title}</Text></UnstyledButton>}>
              {e.sub && <Text size="xs" c="dimmed" lineClamp={2}>{e.sub}</Text>}
              <Text size="xs" c="dimmed">{fmtDate(e.at)}</Text>
            </Timeline.Item>
          );
        })}
      </Timeline>
      {events.length > initial && <Button variant="subtle" size="xs" mt="xs" onClick={() => setAll(!all)}>{all ? 'Vis færre' : `Vis alt (${events.length})`}</Button>}
    </>
  );
}

/** Liten kurve over måleverdier (eldst til venstre), siste punkt markert. */
export function Sparkline({ trend, width = 120, height = 32 }: { trend: Trend; width?: number; height?: number }) {
  const v = trend.points.map((p) => p.value);
  if (v.length < 2) return null;
  const min = Math.min(...v), max = Math.max(...v), span = max - min || 1, pad = 4;
  const x = (i: number) => pad + (i * (width - 2 * pad)) / (v.length - 1);
  const y = (n: number) => height - pad - ((n - min) * (height - 2 * pad)) / span;
  const d = v.map((n, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(n).toFixed(1)}`).join(' ');
  return (
    <svg width={width} height={height} role="img" aria-label={`Utvikling: ${v.join(', ')} ${trend.unit ?? ''}`} style={{ display: 'block', flexShrink: 0 }}>
      <path d={d} fill="none" stroke="#6c6c75" strokeWidth={1.5} />
      <circle cx={x(v.length - 1)} cy={y(v[v.length - 1])} r={3} fill="#232326" />
    </svg>
  );
}

const fmtNum = (n: number) => String(Math.round(n * 100) / 100).replace('.', ',');

/** Måleverdier over tid for et anlegg: siste verdi, endring fra forrige kontroll og kurve. */
export function TrendList({ trends }: { trends: Trend[] }) {
  if (!trends.length) return <Text size="sm" c="dimmed">Ingen målinger fra fullførte kontroller ennå</Text>;
  return (
    <Stack gap={8}>
      {trends.map((t) => {
        const last = t.points[t.points.length - 1];
        const ch = trendChange(t);
        return (
          <Group key={t.key} justify="space-between" wrap="nowrap" gap="sm" style={{ borderTop: '1px solid var(--mantine-color-gray-2)', paddingTop: 6 }}>
            <div style={{ minWidth: 0, flex: 1 }}>
              <Text size="sm" lineClamp={1}>{t.label}</Text>
              <Text size="xs" c="dimmed">
                {fmtNum(last.value)} {t.unit ?? ''} · {fmtDate(last.at)}{t.points.length > 1 ? ` · ${t.points.length} målinger` : ''}
              </Text>
            </div>
            <Group gap={8} wrap="nowrap" style={{ flexShrink: 0 }}>
              {ch != null && Math.abs(ch) >= 1 && (
                <Badge variant="light" color={Math.abs(ch) >= 20 ? 'orange' : 'gray'} style={{ flexShrink: 0 }}>{ch > 0 ? '+' : ''}{Math.round(ch)} %</Badge>
              )}
              <Sparkline trend={t} width={84} />
            </Group>
          </Group>
        );
      })}
    </Stack>
  );
}

/** «Forrige: 120 MΩ (01.03.2026)» under et målefelt. */
export function PreviousValue({ trend }: { trend: Trend | undefined }) {
  if (!trend?.points.length) return null;
  const last = trend.points[trend.points.length - 1];
  return (
    <Group gap={8} mt={4} wrap="nowrap">
      <Text size="xs" c="dimmed">Forrige: <b>{fmtNum(last.value)} {trend.unit ?? ''}</b> ({fmtDate(last.at)})</Text>
      <Sparkline trend={trend} width={80} height={22} />
    </Group>
  );
}
