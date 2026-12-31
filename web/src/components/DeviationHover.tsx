import { Box, Divider, Group, Paper, Portal, Text } from '@mantine/core';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type MutableRefObject, type PointerEvent } from 'react';
import { isStillOpen } from '../lib/previousDeviations';
import { deviationDetails } from '../lib/deviationDetails';
import { categoryInfo, controlNumber, devNumber, fmtDate, fmtMoney, isOverdue, orderNumber, statusLabel } from '../lib/labels';
import { placeLabel, profileName, q, useProfiles } from '../lib/queries';
import { supabase } from '../lib/supabase';
import { deviationTenantText } from '../lib/tenants';
import type { Deviation, DeviationAction, DeviationWithPlace, Inspection, InspectionResult, WorkOrder } from '../lib/types';
import { useTenants } from './BuildingTenants';

type Dev = Deviation & { installations?: DeviationWithPlace['installations'] };
type Handle = { show: (d: Dev, x: number, y: number) => void; hide: () => void };

/** Hvor lenge pekeren må hvile på avviket, og hvor lenge vi venter på tilleggsopplysningene før vinduet vises uten dem. */
const REST_MS = 350, WAIT_MS = 500, GAP = 14;

/**
 * Infovindu med alt om avviket når musepekeren hviler på det (som i Norik).
 * `bind(d)` settes på kortet eller raden, og `layer` ett sted i siden. Vinduet tar ikke imot klikk, så kortet under virker som før.
 * Bare for mus: på berøringsskjerm finnes det ingen peker som hviler.
 */
export function useDeviationHover(hint?: string) {
  const handle = useRef<Handle | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const stop = useCallback(() => { window.clearTimeout(timer.current); timer.current = undefined; handle.current?.hide(); }, []);
  const open = useRef(false);
  useEffect(() => {
    window.addEventListener('scroll', stop, true); window.addEventListener('keydown', stop);
    return () => { window.clearTimeout(timer.current); window.removeEventListener('scroll', stop, true); window.removeEventListener('keydown', stop); };
  }, [stop]);
  const bind = useCallback((d: Dev) => {
    const rest = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' || open.current || e.buttons) return;
      const { clientX: x, clientY: y } = e;
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => { open.current = true; handle.current?.show(d, x, y); }, REST_MS);
    };
    const end = () => { open.current = false; stop(); };
    // Etter et klikk vises vinduet først igjen når pekeren har vært et annet sted
    return { onPointerEnter: rest, onPointerMove: rest, onPointerLeave: end, onPointerDown: () => { stop(); open.current = true; } };
  }, [stop]);
  return { bind, layer: <Layer handle={handle} hint={hint} /> };
}

/** Tilleggsopplysninger som ikke ligger i avvikslisten: kontrollen, sjekkpunktet, siste utbedring og ordren. */
const infoQuery = (d: Dev) => ({
  queryKey: ['avvik-info', d.id, d.updated_at],
  staleTime: 60_000,
  queryFn: async () => {
    const one = async <T,>(table: string, id: string | null) => (id ? (await q<T[]>(supabase.from(table).select('*').eq('id', id)))[0] ?? null : null);
    const [inspection, result, order, actions] = await Promise.all([
      one<Inspection>('inspections', d.inspection_id), one<InspectionResult>('inspection_results', d.inspection_result_id), one<WorkOrder>('work_orders', d.work_order_id),
      q<DeviationAction[]>(supabase.from('deviation_actions').select('*').eq('deviation_id', d.id).is('deleted_at', null).order('performed_at', { ascending: false }).limit(1)),
    ]);
    return { inspection, result, order, action: actions[0] ?? null };
  },
});

function Layer({ handle, hint }: { handle: MutableRefObject<Handle | null>; hint?: string }) {
  const qc = useQueryClient();
  const [at, setAt] = useState<{ d: Dev; x: number; y: number } | null>(null);
  const turn = useRef(0);
  useEffect(() => {
    handle.current = {
      show: (d, x, y) => {
        const mine = ++turn.current;
        Promise.race([qc.fetchQuery(infoQuery(d)).catch(() => null), new Promise((r) => setTimeout(r, WAIT_MS))])
          .then(() => { if (turn.current === mine) setAt({ d, x, y }); });
      },
      hide: () => { turn.current++; setAt(null); },
    };
    return () => { turn.current++; handle.current = null; };
  }, [handle, qc]);
  return at ? <Portal><Popup key={at.d.id} {...at} hint={hint} /></Portal> : null;
}

function Popup({ d, x, y, hint }: { d: Dev; x: number; y: number; hint?: string }) {
  const profiles = useProfiles();
  const tenants = useTenants(null);
  const info = useQuery({ ...infoQuery(d), retry: false }).data;
  const box = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  // Ved siden av pekeren, men alltid helt inne i vinduet
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const w = el.offsetWidth, h = el.offsetHeight, vw = window.innerWidth, vh = window.innerHeight;
    const left = x + GAP + w <= vw - 8 ? x + GAP : Math.max(8, x - GAP - w);
    const top = Math.max(8, Math.min(y + GAP, vh - h - 8));
    setPos((p) => (p && p.left === left && p.top === top ? p : { left, top }));
  });

  const c = categoryInfo(d);
  const { rows, text } = deviationDetails({ ...d, fromCheckpoint: info?.result?.item_text });
  const tenant = deviationTenantText(d, tenants.data);
  const a = info?.action;
  const who = d.responsible_profile_id ? profileName(profiles.data, d.responsible_profile_id) : d.responsible_text;
  const facts: Fact[] = [['Plassering', d.location], ['Leietaker', tenant], ...rows];
  const plan: Fact[] = [
    ['Status', statusLabel(d.status) + (d.closed_at ? ` ${fmtDate(d.closed_at)}` : '')],
    ['Frist', d.due_date ? `${fmtDate(d.due_date)}${isOverdue(d) ? ' – passert' : ''}` : null, isOverdue(d)],
    ['Ansvarlig', who],
    ['Ordre', info?.order ? `${orderNumber(info.order)} ${info.order.title ?? ''}`.trim() : null],
    ['Prisoverslag', d.cost_estimate != null ? fmtMoney(d.cost_estimate) : null],
    [a && isStillOpen(a) ? 'Kontrollert igjen' : 'Siste utbedring', a ? `${fmtDate(a.performed_at)} (${profileName(profiles.data, a.performed_by)})${a.comment ? `: ${a.comment}` : ''}` : null],
  ];
  const k = info?.inspection;
  return (
    <Paper ref={box} withBorder shadow="lg" radius="md" role="tooltip" data-avvik-info p="md" w={430} maw="calc(100vw - 16px)"
      style={{ position: 'fixed', zIndex: 150, pointerEvents: 'none', maxHeight: 'calc(100vh - 16px)', overflow: 'hidden', borderLeft: `5px solid var(--mantine-color-${c.color}-6)`,
        left: pos?.left ?? 0, top: pos?.top ?? 0, visibility: pos ? 'visible' : 'hidden' }}>
      <Group gap={8}><Text size="xs" fw={700} c={`${c.color}.8`}>{c.label}</Text><Text size="xs" c="dimmed">{d.kind === 'observasjon' || d.kind === 'anbefaling' ? '' : 'Avvik '}{devNumber(d)}</Text></Group>
      <Text fw={700} lh={1.3} mb={6}>{d.title}</Text>
      <Facts list={facts} />
      {text && <Text size="sm" mt={4} lineClamp={12} style={{ whiteSpace: 'pre-wrap' }}>{text}</Text>}
      {d.action_text && <Box mt={8}><Text size="sm" fw={700}>Tiltak</Text><Text size="sm" lineClamp={8} style={{ whiteSpace: 'pre-wrap' }}>{d.action_text}</Text></Box>}
      <Box mt={8}><Facts list={plan} /></Box>
      <Divider my={8} />
      {d.installations && <Text size="xs" c="dimmed">{placeLabel(d.installations)}</Text>}
      {k && <Text size="xs" c="dimmed">Kontroll {controlNumber(k)} {k.title}{info?.result ? ` · «${info.result.item_text}»` : ''}</Text>}
      <Text size="xs" c="dimmed">Registrert {fmtDate(d.created_at)}{d.created_by ? ` av ${profileName(profiles.data, d.created_by)}` : ''}</Text>
      {hint && <Text size="xs" c="dimmed" mt={4}>{hint}</Text>}
    </Paper>
  );
}

type Fact = [string, string | null | undefined, boolean?];
/** Etikett og verdi i to kolonner. Tomme felt utelates. */
function Facts({ list }: { list: Fact[] }) {
  return (
    <Box style={{ display: 'grid', gridTemplateColumns: '118px 1fr', columnGap: 8, rowGap: 1 }}>
      {list.filter(([, v]) => v).map(([k, v, warn], i) => [
        <Text key={`k${i}`} size="sm" c="dimmed">{k}</Text>,
        <Text key={`v${i}`} size="sm" c={warn ? 'red.7' : undefined} fw={k === 'Plassering' || warn ? 600 : undefined} style={{ overflowWrap: 'anywhere' }}>{v}</Text>,
      ])}
    </Box>
  );
}
