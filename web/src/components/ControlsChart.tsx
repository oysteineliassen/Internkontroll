import { Box, Group, SegmentedControl, Table, Text, Tooltip } from '@mantine/core';
import { useState } from 'react';

export interface MonthBucket { month: number; done: number; ongoing: number; planned: number }

const SERIES = [
  { key: 'done', label: 'Utført', color: 'var(--series-1)' },
  { key: 'ongoing', label: 'Pågår', color: 'var(--series-2)' },
  { key: 'planned', label: 'Planlagt', color: 'var(--series-3)' },
] as const;

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'mai', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'des'];

/** «Pene» akseverdier: 1, 2, 5 × 10^n. */
export function niceMax(v: number): { max: number; step: number } {
  if (v <= 0) return { max: 4, step: 1 };
  const raw = v / 4;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((m) => m * mag).find((s) => s >= raw)!;
  return { max: Math.ceil(v / step) * step, step };
}

/** Stablet søylediagram per måned: utførte, pågående og planlagte kontroller. */
export function ControlsChart({ data }: { data: MonthBucket[] }) {
  const [view, setView] = useState('graf');
  const totals = data.map((d) => d.done + d.ongoing + d.planned);
  const { max, step } = niceMax(Math.max(...totals, 0));
  const H = 220;
  const ticks = Array.from({ length: Math.round(max / step) + 1 }, (_, i) => i * step);

  return (
    <Box className="ik-chart">
      <Group justify="space-between" mb="sm">
        {/* Legende: alltid synlig (3 serier) */}
        <Group gap="md">
          {SERIES.map((s) => (
            <Group key={s.key} gap={6}>
              <Box w={12} h={12} style={{ background: s.color, borderRadius: 3 }} />
              <Text size="sm">{s.label}</Text>
            </Group>
          ))}
        </Group>
        <SegmentedControl size="xs" value={view} onChange={setView} data={[{ value: 'graf', label: 'Graf' }, { value: 'tabell', label: 'Tabell' }]} />
      </Group>

      {view === 'tabell' ? (
        <Table striped withTableBorder>
          <Table.Thead><Table.Tr><Table.Th>Måned</Table.Th>{SERIES.map((s) => <Table.Th key={s.key} ta="right">{s.label}</Table.Th>)}<Table.Th ta="right">Sum</Table.Th></Table.Tr></Table.Thead>
          <Table.Tbody>
            {data.map((d, i) => (
              <Table.Tr key={d.month}>
                <Table.Td>{MONTHS[d.month]}</Table.Td>
                <Table.Td ta="right">{d.done}</Table.Td><Table.Td ta="right">{d.ongoing}</Table.Td><Table.Td ta="right">{d.planned}</Table.Td>
                <Table.Td ta="right" fw={600}>{totals[i]}</Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      ) : (
        <Box style={{ display: 'flex', gap: 8 }}>
          {/* Y-akse */}
          <Box style={{ position: 'relative', width: 28, height: H, flexShrink: 0, marginTop: 16 }}>
            {ticks.map((t) => (
              <Text key={t} size="xs" c="dimmed" style={{ position: 'absolute', right: 0, bottom: (t / max) * H - 8 }}>{t}</Text>
            ))}
          </Box>
          <Box style={{ flex: 1, minWidth: 0 }}>
            <Box style={{ position: 'relative', height: H, marginTop: 16 }}>
              {/* Rutenett (dempet) */}
              {ticks.map((t) => (
                <Box key={t} style={{ position: 'absolute', left: 0, right: 0, bottom: (t / max) * H, borderTop: `1px solid var(--grid)` }} />
              ))}
              <Box style={{ position: 'absolute', inset: 0, display: 'grid', gridTemplateColumns: 'repeat(12, 1fr)' }}>
                {data.map((d, i) => {
                  const segs = SERIES.map((s) => ({ ...s, value: d[s.key] })).filter((s) => s.value > 0);
                  return (
                    <Tooltip key={d.month} withArrow label={
                      <div>
                        <b>{MONTHS[d.month]}</b>
                        {SERIES.map((s) => <div key={s.key}>{s.label}: {d[s.key]}</div>)}
                      </div>
                    }>
                      {/* Treffflate = hele kolonnen. Søyle og tall plasseres absolutt, så de alltid står på riktig verdi */}
                      <Box style={{ position: 'relative', height: H, cursor: 'default' }}>
                        {totals[i] > 0 && (
                          <Text size="xs" c="dimmed" ta="center" style={{ position: 'absolute', left: 0, right: 0, bottom: (totals[i] / max) * H + 2, lineHeight: '14px' }}>{totals[i]}</Text>
                        )}
                        <Box style={{ position: 'absolute', bottom: 0, left: '50%', transform: 'translateX(-50%)', width: '56%', maxWidth: 36, display: 'flex', flexDirection: 'column-reverse' }}>
                          {segs.map((s, si) => (
                            <Box key={s.key} style={{
                              height: (s.value / max) * H,
                              flexShrink: 0,
                              background: s.color,
                              // Skille mellom segmentene uten å endre høyden
                              boxShadow: si > 0 ? 'inset 0 2px 0 var(--mantine-color-body)' : undefined,
                              // 4 px avrundet topp kun på øverste segment
                              borderRadius: si === segs.length - 1 ? '4px 4px 0 0' : 0,
                            }} />
                          ))}
                        </Box>
                      </Box>
                    </Tooltip>
                  );
                })}
              </Box>
            </Box>
            <Box style={{ display: 'grid', gridTemplateColumns: 'repeat(12, 1fr)', marginTop: 4 }}>
              {MONTHS.map((m) => <Text key={m} size="xs" c="dimmed" ta="center">{m}</Text>)}
            </Box>
          </Box>
        </Box>
      )}
    </Box>
  );
}
