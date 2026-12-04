import { ActionIcon, Badge, Box, Group, ScrollArea, Stack, Text, TextInput, Tooltip, UnstyledButton } from '@mantine/core';
import { IconChevronDown, IconChevronRight, IconExternalLink, IconSearch, IconStar, IconStarFilled, IconX } from '@tabler/icons-react';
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
import type { Building } from '../lib/types';
import { useDeviations } from '../pages/Deviations';

const useAllBuildings = () =>
  useQuery({
    queryKey: ['buildings', 'all'],
    queryFn: () => q<Building[]>(supabase.from('buildings').select('*').is('deleted_at', null).order('name')),
  });

function Row({ depth, label, sub, selected, expanded, hasChildren, count, onToggle, onSelect, onOpen, fav, onFav }: {
  depth: number; label: ReactNode; sub?: string; selected: boolean; expanded?: boolean; hasChildren?: boolean; count?: number;
  onToggle?: () => void; onSelect: () => void; onOpen?: () => void; fav?: boolean; onFav?: () => void;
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
        <Text size="sm" truncate fw={selected ? 600 : 400}>{label}</Text>
        {sub && <Text size="xs" c={selected ? 'gray.4' : 'dimmed'} truncate>{sub}</Text>}
      </UnstyledButton>
      {count != null && count > 0 && (
        <Tooltip label={`${count} åpne avvik`}><Badge size="xs" variant={selected ? 'filled' : 'light'} color="red">{count}</Badge></Tooltip>
      )}
      {onFav && (
        <Tooltip label={fav ? 'Fjern fra favoritter' : 'Legg til i favoritter'}>
          <ActionIcon variant="subtle" size="sm" color={fav ? 'yellow' : selected ? 'gray.3' : 'gray'} className={fav ? undefined : 'ik-tree-open'} onClick={onFav}
            aria-label={fav ? 'Fjern fra favoritter' : 'Legg til i favoritter'}>
            {fav ? <IconStarFilled size={14} /> : <IconStar size={14} />}
          </ActionIcon>
        </Tooltip>
      )}
      {onOpen && (
        <Tooltip label="Gå til siden"><ActionIcon variant="subtle" size="sm" color={selected ? 'gray.3' : undefined} className="ik-tree-open" onClick={onOpen} aria-label="Gå til siden"><IconExternalLink size={14} /></ActionIcon></Tooltip>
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
  const deviations = useDeviations();
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState<Record<string, boolean>>({});

  const openCount = useMemo(() => {
    const m: Record<string, number> = {};
    for (const d of deviations.data ?? []) {
      if (d.status === 'lukket' || !d.installations) continue;
      const i = d.installations;
      for (const k of [i.id, i.buildings?.id, i.buildings?.customer_id]) if (k) m[k] = (m[k] ?? 0) + 1;
    }
    return m;
  }, [deviations.data]);

  const s = search.trim().toLowerCase();
  const tree = useMemo(() => {
    const bByC: Record<string, Building[]> = {};
    for (const b of buildings.data ?? []) (bByC[b.customer_id] ??= []).push(b);
    const iByB: Record<string, NonNullable<typeof installations.data>> = {};
    for (const i of installations.data ?? []) (iByB[i.building_id] ??= []).push(i);
    const hit = (...xs: (string | null | undefined)[]) => !s || xs.some((x) => x?.toLowerCase().includes(s));
    return (customers.data ?? []).map((c) => {
      const bs = (bByC[c.id] ?? []).map((b) => {
        const is = (iByB[b.id] ?? []).filter((i) => hit(c.name, b.name, b.address, i.name, i.manufacturer, i.model, disciplineLabel(i.discipline)));
        return { b, is, match: hit(c.name, b.name, b.address, b.city) || is.length > 0 };
      }).filter((x) => x.match);
      return { c, bs, match: hit(c.name, c.org_no, c.contact_name) || bs.length > 0 };
    }).filter((x) => x.match);
  }, [customers.data, buildings.data, installations.data, s]);

  // Favoritter og nylig valgte (per bruker, i nettleseren)
  const { userId } = useMe();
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
  const go = (to: string) => { nav(to); onNavigate?.(); };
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
  const isOpen = (id: string) => (s ? true : open[id] ?? ancestors.has(id));
  const toggle = (id: string) => setOpen((o) => ({ ...o, [id]: !isOpen(id) }));

  return (
    <Stack gap="xs" h="100%">
      <TextInput size="sm" placeholder="Søk kunde, bygg, adresse, anlegg" leftSection={<IconSearch size={16} />}
        value={search} onChange={(e) => setSearch(e.currentTarget.value)}
        rightSection={search ? <ActionIcon variant="subtle" size="sm" onClick={() => setSearch('')} aria-label="Tøm søk"><IconX size={14} /></ActionIcon> : null} />
      <ScrollArea style={{ flex: 1 }} type="auto" offsetScrollbars>
        {!s && favs.length > 0 && <>
          <Text size="xs" fw={700} c="dimmed" px={6} pt={2}>Favoritter</Text>
          {favs.map((f) => f.kind !== 'all' && (
            <Row key={`f-${keyOf(f)}`} depth={0} label={f.label.split(' › ').pop()} sub={f.label.includes(' › ') ? f.label.split(' › ').slice(0, -1).join(' › ') : undefined}
              selected={keyOf(scope) === keyOf(f)} onSelect={() => select(f)} fav onFav={() => toggleFav(f)} />
          ))}
        </>}
        {!s && recent.filter((r) => !isFav(r)).length > 0 && <>
          <Text size="xs" fw={700} c="dimmed" px={6} pt={6}>Nylig</Text>
          {recent.filter((r) => !isFav(r)).slice(0, 3).map((f) => f.kind !== 'all' && (
            <Row key={`r-${keyOf(f)}`} depth={0} label={f.label.split(' › ').pop()} sub={f.label.includes(' › ') ? f.label.split(' › ').slice(0, -1).join(' › ') : undefined}
              selected={keyOf(scope) === keyOf(f)} onSelect={() => select(f)} />
          ))}
        </>}
        {!s && (favs.length > 0 || recent.length > 0) && <Text size="xs" fw={700} c="dimmed" px={6} pt={6}>Alle</Text>}
        <Row depth={0} label="(Alle kunder)" selected={scope.kind === 'all'} onSelect={() => select({ kind: 'all' })}
          count={undefined} />
        {tree.map(({ c, bs }) => (
          <Box key={c.id}>
            <Row depth={0} label={c.name} selected={scope.kind === 'customer' && scope.id === c.id}
              hasChildren={bs.length > 0} expanded={isOpen(c.id)} onToggle={() => toggle(c.id)} count={openCount[c.id]}
              fav={isFav({ kind: 'customer', id: c.id, label: c.name })} onFav={() => toggleFav({ kind: 'customer', id: c.id, label: c.name })}
              onSelect={() => select({ kind: 'customer', id: c.id, label: c.name })} onOpen={() => go(`/kunder/${c.id}`)} />
            {isOpen(c.id) && bs.map(({ b, is }) => (
              <Box key={b.id}>
                <Row depth={1} label={b.name} sub={b.address ?? undefined} selected={scope.kind === 'building' && scope.id === b.id}
                  hasChildren={is.length > 0} expanded={isOpen(b.id)} onToggle={() => toggle(b.id)} count={openCount[b.id]}
                  fav={isFav({ kind: 'building', id: b.id, label: `${c.name} › ${b.name}` })} onFav={() => toggleFav({ kind: 'building', id: b.id, label: `${c.name} › ${b.name}` })}
                  onSelect={() => select({ kind: 'building', id: b.id, label: `${c.name} › ${b.name}` })} onOpen={() => go(`/bygg/${b.id}`)} />
                {isOpen(b.id) && is.map((i) => (
                  <Row key={i.id} depth={2} label={i.name} sub={disciplineLabel(i.discipline)}
                    selected={scope.kind === 'installation' && scope.id === i.id} count={openCount[i.id]}
                    onSelect={() => select({ kind: 'installation', id: i.id, label: `${c.name} › ${b.name} › ${i.name}` })}
                    onOpen={() => go(`/anlegg/${i.id}`)} />
                ))}
              </Box>
            ))}
          </Box>
        ))}
        {customers.isSuccess && tree.length === 0 && <Text size="sm" c="dimmed" p="xs">Ingen treff</Text>}
      </ScrollArea>
      <Text size="xs" c="dimmed" ta="center">{tree.length} av {customers.data?.length ?? 0} kunder</Text>
    </Stack>
  );
}

