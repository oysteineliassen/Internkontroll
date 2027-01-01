import { ActionIcon, Button, Group, Menu, Text, UnstyledButton } from '@mantine/core';
import {
  IconArrowRight, IconBuilding, IconTool, IconBuildingFactory2, IconReportAnalytics, IconCertificate, IconCalendarRepeat, IconBulb, IconDatabase, IconChecklist, IconLayoutGrid, IconPaperclip, IconFileImport, IconSettings, IconUsers, IconX,
} from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { q } from '../lib/queries';
import { inScope, scopeLink, useScope, type Scope } from '../lib/scope';
import { supabase } from '../lib/supabase';
import type { Building, WorkOrder } from '../lib/types';
import { useDeviations } from '../pages/Deviations';
import { useInspections } from '../pages/Inspections';
import { useOrders } from '../pages/Orders';

/** Farger fra logoen (som i rapporten og mobilappen). */
export const BRAND = { navy: '#2B2D42', red: '#EB1846', dim: '#8D99AE', line: '#3F4260' };

export const useBuildingsAll = () =>
  useQuery({ queryKey: ['buildings', 'all'], queryFn: () => q<Building[]>(supabase.from('buildings').select('*').is('deleted_at', null).order('name')) });

/** Ordre hører til et bygg (building_id). Ordre uten bygg vises bare under «Alle kunder». */
export function useOrderInScope() {
  const { scope } = useScope();
  const buildings = useBuildingsAll();
  return useMemo(() => {
    const byId = new Map((buildings.data ?? []).map((b) => [b.id, b]));
    return (o: WorkOrder, s: Scope = scope) => {
      if (s.kind === 'all') return true;
      const b = o.building_id ? byId.get(o.building_id) : undefined;
      if (!b) return false;
      return s.kind === 'building' ? b.id === s.id : s.kind === 'customer' ? b.customer_id === s.id : false;
    };
  }, [buildings.data, scope]);
}

/** Tall i fanene: aktive kontroller, åpne avvik og åpne ordre i valgt utvalg. */
export function useNavCounts() {
  const { scope } = useScope();
  const deviations = useDeviations();
  const inspections = useInspections();
  const orders = useOrders();
  const orderIn = useOrderInScope();
  return useMemo(() => ({
    kontroller: inspections.data?.filter((k) => k.status !== 'fullfort' && inScope(scope, k.installations)).length,
    avvik: deviations.data?.filter((d) => d.status === 'apen' && inScope(scope, d.installations)).length,
    ordre: orders.data?.filter((o) => o.status === 'apen' && orderIn(o)).length,
  }), [inspections.data, deviations.data, orders.data, scope, orderIn]);
}

/** Det man bruker sjelden: samlet i én meny (⊞) øverst til høyre. */
export function AdminMenu({ isAdmin }: { isAdmin: boolean }) {
  const nav = useNavigate();
  const items = [
    { label: 'Kunder og bygg', icon: IconBuildingFactory2, to: '/kunder' },
    { label: 'Årshjul', icon: IconCalendarRepeat, to: '/arshjul' },
    { label: 'Sjekklistemaler', icon: IconChecklist, to: '/maler' },
    { label: 'Vedleggsmaler', icon: IconPaperclip, to: '/maler?fane=vedlegg' },
    { label: 'Sjekkpunktbank', icon: IconDatabase, to: '/bank' },
    { label: 'Armaturregister', icon: IconBulb, to: '/armaturer' },
    ...(isAdmin ? [
      { label: 'Brukere', icon: IconUsers, to: '/brukere' },
      { label: 'Sertifikater', icon: IconCertificate, to: '/sertifikater' },
      { label: 'Årsrapport', icon: IconReportAnalytics, to: '/arsrapport' },
      { label: 'Firma og innstillinger', icon: IconSettings, to: '/firma' },
      { label: 'Importer', icon: IconFileImport, to: '/import' },
    ] : []),
  ];
  return (
    <Menu position="bottom-end" width={240} withinPortal>
      <Menu.Target>
        <ActionIcon variant="subtle" color="gray" size="lg" aria-label="Administrasjon"><IconLayoutGrid size={20} color="white" /></ActionIcon>
      </Menu.Target>
      <Menu.Dropdown>
        <Menu.Label>Administrasjon</Menu.Label>
        {items.map((i) => <Menu.Item key={i.to} leftSection={<i.icon size={16} />} onClick={() => nav(i.to)}>{i.label}</Menu.Item>)}
      </Menu.Dropdown>
    </Menu>
  );
}

/** Fane i toppmenyen med antall. */
export function NavTab({ to, label, count, active, h = 56 }: { to: string; label: string; count?: number; active: boolean; h?: number }) {
  return (
    <UnstyledButton component={Link} to={to} px={12}
      style={{
        height: h, display: 'flex', alignItems: 'center', gap: 7, whiteSpace: 'nowrap', fontSize: 14,
        color: active ? 'white' : BRAND.dim, fontWeight: active ? 600 : 500, borderBottom: `3px solid ${active ? 'white' : 'transparent'}`, boxSizing: 'border-box',
      }}>
      {label}
      {count != null && (
        <Text span fz={11} fw={600} px={7} style={{ borderRadius: 9, background: active ? 'white' : BRAND.line, color: active ? BRAND.navy : 'white', lineHeight: '17px' }}>{count}</Text>
      )}
    </UnstyledButton>
  );
}

/** «Viser: Kunde › Bygg  ✕ Alle kunder» – hva tallene og listene gjelder. */
const KIND_WORD = { customer: 'kundesiden', building: 'byggsiden', installation: 'anleggssiden' } as const;
const KIND_ICON = { customer: IconUsers, building: IconBuilding, installation: IconTool } as const;

/** Tydelig linje over listene når de er filtrert på en kunde/et bygg/et anlegg, med vei til siden. */
export function ScopeBar() {
  const { scope, setScope } = useScope();
  if (scope.kind === 'all') return null;
  const parts = scope.label.split(' › ');
  const name = parts.pop();
  const Icon = KIND_ICON[scope.kind];
  return (
    <Group gap="sm" mb="md" px="md" py={10} wrap="nowrap"
      style={{ background: 'var(--mantine-color-brand-0)', border: '1px solid var(--mantine-color-brand-1)', borderRadius: 'var(--mantine-radius-md)' }}>
      <Icon size={20} color="var(--mantine-color-brand-7)" style={{ flexShrink: 0 }} />
      <div style={{ minWidth: 0 }}>
        <Text fw={600} truncate>{name}</Text>
        {parts.length > 0 && <Text size="xs" c="dimmed" truncate>{parts.join(' › ')}</Text>}
      </div>
      <Button component={Link} to={scopeLink(scope)} size="sm" variant="filled" rightSection={<IconArrowRight size={16} />} style={{ flexShrink: 0 }}>
        Åpne {KIND_WORD[scope.kind]}
      </Button>
      <div style={{ flex: 1 }} />
      <Button size="xs" variant="subtle" color="gray" leftSection={<IconX size={14} />} onClick={() => setScope({ kind: 'all' })} style={{ flexShrink: 0 }}>
        Vis alle
      </Button>
    </Group>
  );
}
