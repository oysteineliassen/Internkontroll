import { ActionIcon, Box, Group, ScrollArea, SegmentedControl, Stack, Text, TextInput, Tooltip, UnstyledButton } from '@mantine/core';
import { IconChevronDown, IconChevronRight, IconSearch, IconStar, IconStarFilled, IconX } from '@tabler/icons-react';
import { useMe } from '../lib/auth';

function readList(key: string): Scope[] { try { const v = localStorage.getItem(key); return v ? (JSON.parse(v) as Scope[]) : []; } catch { return []; } }
function writeList(key: string, list: Scope[]) { try { localStorage.setItem(key, JSON.stringify(list)); } catch { /* privat modus */ } }
import { useQuery } from '@tanstack/react-query';
import { useMemo, useState, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { disciplineLabel } from '../lib/labels';
import { q, useCustomers, useInstallationsWithPlace } from '../lib/queries';
import { SCOPED_PATHS, scopeLink, useScope, type Scope } from '../lib/scope';
import { supabase } from '../lib/supabase';
import type { Building, Customer } from '../lib/types';

const useAllBuildings = () =>
  useQuery({
    queryKey: ['buildings', 'all'],
    queryFn: () => q<Building[]>(supabase.from('buildings').select('*').is('deleted_at', null).order('name')),
  });

function Row({ depth, label, sub, selected, expanded, hasChildren, onToggle, onSelect, fav, onFav }: {
  depth: number; label: ReactNode; sub?: string; selected: boolean; expanded?: boolean; hasChildren?: boolean;
  onToggle?: () => void; onSelect: () => void; fav?: boolean; onFav?: () => void;
}) {
  return (
    <Group gap={2} wrap="nowrap" pl={depth * 14} pr={4}
      style={{ borderRadius: 6, background: selected ? '#2B2D42' : undefined, color: selected ? 'white' : undefined }}
      className="ik-tree-row">
      <ActionIcon variant="transparent" size="sm" c={selected ? 'gray.4' : 'dimmed'} onClick={onToggle} style={{ visibility: hasChildren ? 'visible' : 'hidden' }}
        aria-label={expanded ? 'Skjul innhold' : 'Vis innhold'}>
        {expanded ? <IconChevronDown size={14} /> : <IconChevronRight size={14} />}
      </ActionIcon>
      <UnstyledButton onClick={onSelect} py={5} style={{ flex: 1, minWidth: 0 }}>
        {/* Lange navn brytes over flere linjer (ingen sidelengs rulling) */}
        <Text size="sm" fw={selected ? 600 : 400} style={{ overflowWrap: 'anywhere', lineHeight: 1.3 }}>{label}</Text>
        {sub && <Text size="xs" c={selected ? 'gray.4' : 'dimmed'} style={{ overflowWrap: 'anywhere' }}>{sub}</Text>}
      </UnstyledButton>
      {onFav && (
        <Tooltip label={fav ? 'Fjern fra favoritter' : 'Legg til i favoritter'}>
          <ActionIcon variant="subtle" size="sm" color={fav ? 'yellow' : selected ? 'gray.3' : 'gray'} className={fav ? undefined : 'ik-tree-open'} onClick={onFav}
            aria-label={fav ? 'Fjern fra favoritter' : 'Legg til i favoritter'}>
            {fav ? <IconStarFilled size={14} /> : <IconStar size={14} />}
          </ActionIcon>
        </Tooltip>
      )}
    </Group>
  );
}

/** Kunde → bygg → anlegg med søk. Klikk velger utvalg (og åpner siden når du står i en kontroll, et avvik o.l.); ↗ åpner siden. */
export function ClientTree({ onNavigate }: { onNavigate?: () => void }) {
  const nav = useNavigate();
  const { pathname } = useLocation();
  const { scope, setScope } = useScope();
  const customers = useCustomers();
  const buildings = useAllBuildings();
  const installations = useInstallationsWithPlace();
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const { userId } = useMe();
  // «Mine kunder»: der jeg er kundeansvarlig (på kunden eller et av byggene)
  const [mine, setMineState] = useState<boolean>(() => { try { return localStorage.getItem(`ik.tree.mine.${userId}`) === '1'; } catch { return false; } });
  const setMine = (v: boolean) => { setMineState(v); try { localStorage.setItem(`ik.tree.mine.${userId}`, v ? '1' : '0'); } catch { /* privat modus */ } };
  const s = search.trim().toLowerCase();
  const tree = useMemo(() => {
    const bByC: Record<string, Building[]> = {};
    for (const b of buildings.data ?? []) (bByC[b.customer_id] ??= []).push(b);
    const iByB: Record<string, NonNullable<typeof installations.data>> = {};
    for (const i of installations.data ?? []) (iByB[i.building_id] ??= []).push(i);
    const hit = (...xs: (string | null | undefined)[]) => !s || xs.some((x) => x?.toLowerCase().includes(s));
    const mineIds = new Set<string>();
    for (const c of customers.data ?? []) if (c.account_manager_id === userId) mineIds.add(c.id);
    for (const b of buildings.data ?? []) if (b.account_manager_id === userId) mineIds.add(b.customer_id);
    return (customers.data ?? []).filter((c) => !mine || mineIds.has(c.id)).map((c) => {
      const bs = (bByC[c.id] ?? []).filter((b) => !mine || c.account_manager_id === userId || b.account_manager_id === userId).map((b) => {
        const is = (iByB[b.id] ?? []).filter((i) => hit(c.name, b.name, b.address, i.name, i.manufacturer, i.model, disciplineLabel(i.discipline)));
        return { b, is, match: hit(c.name, b.name, b.address, b.city) || is.length > 0 };
      }).filter((x) => x.match);
      return { c, bs, match: hit(c.name, c.org_no, c.contact_name) || bs.length > 0 };
    }).filter((x) => x.match);
  }, [customers.data, buildings.data, installations.data, s, mine, userId]);
  // Favoritter og nylig valgte (per bruker, i nettleseren)
  const [favs, setFavs] = useState<Scope[]>(() => readList(`ik.tree.fav.${userId}`));
  const [recent, setRecent] = useState<Scope[]>(() => readList(`ik.tree.recent.${userId}`));
  const keyOf = (sc: Scope) => (sc.kind === 'all' ? 'all' : `${sc.kind}:${sc.id}`);
  const isFav = (sc: Scope) => favs.some((f) => keyOf(f) === keyOf(sc));
  const toggleFav = (sc: Scope) => {
    const next = isFav(sc) ? favs.filter((f) => keyOf(f) !== keyOf(sc)) : [...favs, sc];
    setFavs(next); writeList(`ik.tree.fav.${userId}`, next);
  };
  const select = (sc: Scope) => {
    setScope(sc); onNavigate?.();
    // På lister (oversikt, kontroller, avvik …) filtrerer klikket lista. Ellers (inne i en kontroll, et avvik,
    // på en kundeside o.l.) går vi ut og åpner kunden/bygget/anlegget som ble valgt.
    if (!SCOPED_PATHS.includes(pathname)) nav(scopeLink(sc));
    if (sc.kind !== 'all') {
      const next = [sc, ...recent.filter((r) => keyOf(r) !== keyOf(sc))].slice(0, 5);
      setRecent(next); writeList(`ik.tree.recent.${userId}`, next);
    }
  };
  // Valgt bygg/anlegg skal synes: åpne kunden (og bygget) det ligger under, med mindre brukeren har lukket dem
  const ancestors = useMemo(() => {
    const out = new Set<string>();
    if (scope.kind === 'building') {
      const b = buildings.data?.find((x) => x.id === scope.id);
      if (b) out.add(b.customer_id);
    } else if (scope.kind === 'installation') {
      const i = installations.data?.find((x) => x.id === scope.id);
      if (i) { out.add(i.building_id); if (i.buildings?.customer_id) out.add(i.buildings.customer_id); }
    }
    return out;
  }, [scope, buildings.data, installations.data]);
  const isOpen = (id: string) => (s ? true : open[id] ?? (id.startsWith('f:') ? false : ancestors.has(id)));
  const toggle = (id: string) => setOpen((o) => ({ ...o, [id]: !isOpen(id) }));
  type TB = (typeof tree)[number]['bs'][number];
  const buildingRows = (c: Customer, { b, is }: TB, pre: string, depth: number, favLabel?: string) => (
    <>
      <Row depth={depth} label={b.name} sub={(favLabel ? favLabel.split(' › ').slice(0, -1).join(' › ') : null) || (b.address ?? undefined)}
        selected={scope.kind === 'building' && scope.id === b.id}
        hasChildren={is.length > 0} expanded={isOpen(pre + b.id)} onToggle={() => toggle(pre + b.id)}
        fav={isFav({ kind: 'building', id: b.id, label: `${c.name} › ${b.name}` })} onFav={() => toggleFav({ kind: 'building', id: b.id, label: `${c.name} › ${b.name}` })}
        onSelect={() => select({ kind: 'building', id: b.id, label: `${c.name} › ${b.name}` })} />
      {isOpen(pre + b.id) && is.map((i) => (
        <Row key={i.id} depth={depth + 1} label={i.name} sub={disciplineLabel(i.discipline)}
          selected={scope.kind === 'installation' && scope.id === i.id}
          onSelect={() => select({ kind: 'installation', id: i.id, label: `${c.name} › ${b.name} › ${i.name}` })} />
      ))}
    </>
  );
  const customerRows = ({ c, bs }: (typeof tree)[number], pre: string) => (
    <>
      <Row depth={0} label={c.name} selected={scope.kind === 'customer' && scope.id === c.id}
        hasChildren={bs.length > 0} expanded={isOpen(pre + c.id)} onToggle={() => toggle(pre + c.id)}
        fav={isFav({ kind: 'customer', id: c.id, label: c.name })} onFav={() => toggleFav({ kind: 'customer', id: c.id, label: c.name })}
        onSelect={() => select({ kind: 'customer', id: c.id, label: c.name })} />
      {isOpen(pre + c.id) && bs.map((x) => <Box key={x.b.id}>{buildingRows(c, x, pre, 1)}</Box>)}
    </>
  );

  return (
    <Stack gap="xs" h="100%">
      <TextInput size="sm" placeholder="Søk kunde, bygg, adresse, anlegg" leftSection={<IconSearch size={16} />}
        value={search} onChange={(e) => setSearch(e.currentTarget.value)}
        rightSection={search ? <ActionIcon variant="subtle" size="sm" onClick={() => setSearch('')} aria-label="Tøm søk"><IconX size={14} /></ActionIcon> : null} />
      <SegmentedControl size="xs" value={mine ? 'mine' : 'alle'} onChange={(v) => setMine(v === 'mine')}
        data={[{ value: 'alle', label: 'Alle kunder' }, { value: 'mine', label: 'Mine kunder' }]} />
      <ScrollArea style={{ flex: 1 }} type="auto" scrollbars="y" offsetScrollbars>
        {!s && favs.length > 0 && <>
          <Text size="xs" fw={700} c="dimmed" px={6} pt={2}>Favoritter</Text>
          {favs.map((f) => {
            if (f.kind === 'all') return null;
            const tc = f.kind === 'customer' ? tree.find((x) => x.c.id === f.id) : undefined;
            if (tc) return <Box key={`f-${keyOf(f)}`}>{customerRows(tc, 'f:')}</Box>;
            const tb = f.kind === 'building' ? tree.flatMap((x) => x.bs.map((y) => ({ c: x.c, y }))).find((x) => x.y.b.id === f.id) : undefined;
            if (tb) return <Box key={`f-${keyOf(f)}`}>{buildingRows(tb.c, tb.y, 'f:', 0, f.label)}</Box>;
            return (
              <Row key={`f-${keyOf(f)}`} depth={0} label={f.label.split(' › ').pop()} sub={f.label.includes(' › ') ? f.label.split(' › ').slice(0, -1).join(' › ') : undefined}
                selected={keyOf(scope) === keyOf(f)} onSelect={() => select(f)} fav onFav={() => toggleFav(f)} />
            );
          })}
        </>}
        {!s && recent.filter((r) => !isFav(r)).length > 0 && <>
          <Text size="xs" fw={700} c="dimmed" px={6} pt={6}>Nylig</Text>
          {recent.filter((r) => !isFav(r)).slice(0, 3).map((f) => f.kind !== 'all' && (
            <Row key={`r-${keyOf(f)}`} depth={0} label={f.label.split(' › ').pop()} sub={f.label.includes(' › ') ? f.label.split(' › ').slice(0, -1).join(' › ') : undefined}
              selected={keyOf(scope) === keyOf(f)} onSelect={() => select(f)} />
          ))}
        </>}
        {!s && (favs.length > 0 || recent.length > 0) && <Text size="xs" fw={700} c="dimmed" px={6} pt={6}>Alle</Text>}
        <Row depth={0} label="(Alle kunder)" selected={scope.kind === 'all'} onSelect={() => select({ kind: 'all' })} />
        {tree.map((t) => <Box key={t.c.id}>{customerRows(t, '')}</Box>)}
        {customers.isSuccess && tree.length === 0 && <Text size="sm" c="dimmed" p="xs">Ingen treff</Text>}
      </ScrollArea>
      <Text size="xs" c="dimmed" ta="center">{tree.length} av {customers.data?.length ?? 0} kunder</Text>
    </Stack>
  );
}

