import { Group, Select, Table, Text } from '@mantine/core';
import { useState, type ReactNode } from 'react';

/** En sortering: navn i nedtrekkslisten og sammenligning (ctx = ekstra data, f.eks. antall avvik). */
export type SortDef<T, C> = { label: string; cmp: (a: T, b: T, ctx: C) => number };

/**
 * Sortering i to nivåer («1.» og «2.»), husket i nettleseren.
 * Klikk på en kolonne gjør den til første sortering, og den forrige blir nummer to.
 */
export function useTwoLevelSort<T, C, K extends string>(storageKey: string, defs: Record<K, SortDef<T, C>>, initial: [K, K]) {
  const [sort, setState] = useState<[K, K]>(() => {
    try {
      const v = JSON.parse(localStorage.getItem(storageKey) ?? 'null');
      if (Array.isArray(v) && v.length === 2 && v.every((x) => x in defs)) return v as [K, K];
    } catch { /* privat modus */ }
    return initial;
  });
  const setSort = (v: [K, K]) => { setState(v); try { localStorage.setItem(storageKey, JSON.stringify(v)); } catch { /* privat modus */ } };
  const byColumn = (k: K) => setSort(k === sort[0] ? sort : [k, sort[0]]);
  const compare = (a: T, b: T, ctx: C) => defs[sort[0]].cmp(a, b, ctx) || defs[sort[1]].cmp(a, b, ctx);
  const opts = (Object.keys(defs) as K[]).map((value) => ({ value, label: defs[value].label }));

  const selects: ReactNode = (
    <Group gap="xs" wrap="nowrap">
      <Select size="xs" w={160} aria-label="Sorter etter" data={opts} value={sort[0]} allowDeselect={false}
        leftSection={<Text size="xs" c="dimmed" pl={6}>1.</Text>} onChange={(v) => v && setSort([v as K, v === sort[1] ? sort[0] : sort[1]])} />
      <Select size="xs" w={160} aria-label="Deretter etter" data={opts.filter((o) => o.value !== sort[0])} value={sort[1]} allowDeselect={false}
        leftSection={<Text size="xs" c="dimmed" pl={6}>2.</Text>} onChange={(v) => v && setSort([sort[0], v as K])} />
    </Group>
  );
  /** Kolonneoverskrift som sorterer ved klikk (▾ = første, ▿ = andre sortering). */
  const th = (k: K, label: ReactNode, props: Record<string, unknown> = {}) => (
    <Table.Th {...props} style={{ cursor: 'pointer', userSelect: 'none', whiteSpace: 'nowrap', ...(props.style as object) }}
      onClick={() => byColumn(k)} aria-sort={sort[0] === k ? 'ascending' : undefined}>
      {label}{sort[0] === k ? ' ▾' : sort[1] === k ? ' ▿' : ''}
    </Table.Th>
  );
  return { sort, setSort, compare, selects, th };
}
