import { ActionIcon, Badge, Button, Checkbox, Group, Modal, ScrollArea, Stack, Table, Text, TextInput, Title } from '@mantine/core';
import { IconHelpCircle, IconSearch } from '@tabler/icons-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { q } from '../lib/queries';
import { supabase } from '../lib/supabase';
import type { Building, Customer, Profile, UserAccess } from '../lib/types';
import { notifyError, notifyOk } from './Ui';

export const useUserAccess = () =>
  useQuery({ queryKey: ['user_access'], queryFn: () => q<UserAccess[]>(supabase.from('user_access').select('*')) });

/** Kort tekst for tabellen: «Alt», «Alle kunder», «3 kunder», «Ingen». */
export function accessSummary(p: Profile, rows: UserAccess[]) {
  if (p.role === 'admin') return { label: 'Alt (admin)', color: 'blue' };
  if (p.all_customers) return { label: 'Alle kunder', color: 'green' };
  const n = new Set(rows.filter((r) => r.user_id === p.id).map((r) => r.customer_id)).size;
  if (p.role === 'utbedrer' && n === 0) return { label: 'Egne ordre', color: 'gray' };
  return n === 0 ? { label: 'Ingen kunder', color: 'red' } : { label: `${n} kunde${n === 1 ? '' : 'r'}${p.role === 'utbedrer' ? ' + egne ordre' : ''}`, color: 'gray' };
}

type Sel = Record<string, 'all' | string[]>; // kunde → alle bygg eller utvalgte bygg

/** Tilgang for én bruker: alle kunder, eller kunder → alle bygg / utvalgte bygg. */
export function AccessModal({ user, onClose }: { user: Profile | null; onClose: () => void }) {
  const qc = useQueryClient();
  const access = useUserAccess();
  const customers = useQuery({ queryKey: ['customers'], queryFn: () => q<Customer[]>(supabase.from('customers').select('*').is('deleted_at', null).order('name')) });
  const buildings = useQuery({ queryKey: ['buildings', 'all-min'], queryFn: () => q<Building[]>(supabase.from('buildings').select('id, customer_id, name, address').is('deleted_at', null).order('name')) });
  const [all, setAll] = useState(false);
  const [sel, setSel] = useState<Sel>({});
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!user) return;
    setAll(!!user.all_customers);
    const s: Sel = {};
    for (const r of (access.data ?? []).filter((x) => x.user_id === user.id)) {
      if (r.building_id == null) s[r.customer_id] = 'all';
      else if (s[r.customer_id] !== 'all') s[r.customer_id] = [...((s[r.customer_id] as string[]) ?? []), r.building_id];
    }
    setSel(s);
    setSearch('');
  }, [user, access.data]);

  const byCustomer = useMemo(() => {
    const m = new Map<string, Building[]>();
    for (const b of buildings.data ?? []) m.set(b.customer_id, [...(m.get(b.customer_id) ?? []), b]);
    return m;
  }, [buildings.data]);
  const needle = search.trim().toLowerCase();
  const list = (customers.data ?? []).filter((c) => !needle || c.name.toLowerCase().includes(needle)
    || (byCustomer.get(c.id) ?? []).some((b) => `${b.name} ${b.address ?? ''}`.toLowerCase().includes(needle)));

  async function save() {
    if (!user) return;
    setBusy(true);
    try {
      const { error: e1 } = await supabase.from('profiles').update({ all_customers: all, client_updated_at: new Date().toISOString() }).eq('id', user.id);
      if (e1) throw e1;
      const { error: e2 } = await supabase.from('user_access').delete().eq('user_id', user.id);
      if (e2) throw e2;
      const rows = Object.entries(sel).flatMap(([customer_id, v]) =>
        v === 'all' ? [{ org_id: user.org_id, user_id: user.id, customer_id, building_id: null }]
          : v.map((building_id): { org_id: string | null; user_id: string; customer_id: string; building_id: string | null } => ({ org_id: user.org_id, user_id: user.id, customer_id, building_id })));
      if (rows.length) { const { error } = await supabase.from('user_access').insert(rows); if (error) throw error; }
      await qc.invalidateQueries({ queryKey: ['user_access'] });
      await qc.invalidateQueries({ queryKey: ['profiles'] });
      notifyOk('Tilgangen er lagret');
      onClose();
    } catch (e) { notifyError(e); } finally { setBusy(false); }
  }

  const count = Object.keys(sel).length;
  return (
    <Modal opened={user != null} onClose={onClose} size="lg" title={<Text fw={600}>Tilgang for {user?.full_name ?? user?.email}</Text>}>
      <Stack>
        {user?.role === 'admin' ? <Text size="sm">Admin har alltid tilgang til alt.</Text> : <>
          <Checkbox label="Tilgang til alle kunder" description="Ser alle kunder, bygg, kontroller og avvik – også nye kunder." checked={all} onChange={(e) => setAll(e.currentTarget.checked)} />
          {user?.role === 'utbedrer' && <Text size="xs" c="dimmed">Utbedrer ser alltid egne ordre. Kunder du velger her gir i tillegg innsyn i alt på disse byggene.</Text>}
          {!all && <>
            <Group justify="space-between">
              <Text size="sm" fw={500}>Kunder ({count} valgt)</Text>
              <TextInput size="xs" w={220} placeholder="Søk kunde eller bygg" leftSection={<IconSearch size={14} />} value={search} onChange={(e) => setSearch(e.currentTarget.value)} />
            </Group>
            <ScrollArea.Autosize mah="55vh">
              <Stack gap={6}>
                {list.map((c) => {
                  const v = sel[c.id];
                  const bs = byCustomer.get(c.id) ?? [];
                  return (
                    <div key={c.id} style={{ borderBottom: '1px solid var(--mantine-color-gray-2)', paddingBottom: 6 }}>
                      <Checkbox label={c.name} checked={v != null} onChange={(e) => {
                        const on = e.currentTarget.checked;
                        setSel((s) => { const n = { ...s }; if (on) n[c.id] = 'all'; else delete n[c.id]; return n; });
                      }} />
                      {v != null && (
                        <Stack gap={4} ml={30} mt={4}>
                          <Checkbox size="xs" label={`Tilgang til alle kundens bygg (${bs.length})`} checked={v === 'all'}
                            onChange={(e) => { const on = e.currentTarget.checked; setSel((s) => ({ ...s, [c.id]: on ? 'all' : [] })); }} />
                          {v !== 'all' && bs.map((b) => (
                            <Checkbox key={b.id} size="xs" ml={20} label={b.address ? `${b.name} – ${b.address}` : b.name} checked={v.includes(b.id)}
                              onChange={(e) => { const on = e.currentTarget.checked; setSel((s) => ({ ...s, [c.id]: on ? [...(s[c.id] as string[]), b.id] : (s[c.id] as string[]).filter((x) => x !== b.id) })); }} />
                          ))}
                          {v !== 'all' && v.length === 0 && <Text size="xs" c="orange">Velg minst ett bygg, ellers gir kunden ingen tilgang.</Text>}
                        </Stack>
                      )}
                    </div>
                  );
                })}
              </Stack>
            </ScrollArea.Autosize>
          </>}
        </>}
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>Avbryt</Button>
          {user?.role !== 'admin' && <Button loading={busy} onClick={save}>Lagre tilgang</Button>}
        </Group>
      </Stack>
    </Modal>
  );
}

const LEVELS: [string, string, string[]][] = [
  ['Admin', 'Ledere og kontor', ['Ser og kan endre alt i firmaet.', 'Brukere, roller og tilgang.', 'Sjekklister, skjemamaler og sjekkpunktbank.', 'Firmainnstillinger.']],
  ['Tekniker', 'Utfører kontroller', ['Kontroller, avvik, ordre og rapporter – på nettsiden og i appen.', 'Ser bare kundene og byggene brukeren har fått tilgang til (eller alle kunder om det er krysset av).']],
  ['Utbedrer', 'Retter avvik (montør, underleverandør)', ['Ser alltid egne ordre med avvik og bilder – i appen.', 'Kan i tillegg få innsyn i alt på utvalgte kunder/bygg (f.eks. faste kunder).', 'Registrerer utbedring og lukker avvik, men kan ikke slette.']],
  ['Forvalter', 'Følger opp kunden (intern prosjektleder eller kunden selv)', ['Ser avvik, ordre og rapporter på kundene/byggene med tilgang.', 'Kan lukke avvik, kommentere og lage ordre.', 'Kan ikke opprette eller endre kontroller, endre teksten i avvik eller slette noe.']],
];

/** «?» ved brukernivåene: popup som forklarer roller og tilgang. Lukkes med kryss, klikk utenfor eller Esc. */
export function RolesHelp({ small }: { small?: boolean } = {}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <ActionIcon variant="subtle" color="gray" size={small ? 'xs' : 'lg'} aria-label="Forklaring av brukernivåer" title="Forklaring av brukernivåer" onClick={(e) => { e.preventDefault(); e.stopPropagation(); setOpen(true); }}>
        <IconHelpCircle size={small ? 16 : 22} />
      </ActionIcon>
      <Modal opened={open} onClose={() => setOpen(false)} size="lg" title={<Title order={4}>Brukernivåer og tilgang</Title>}>
        <Table.ScrollContainer minWidth={600}><Table verticalSpacing="sm">
          <Table.Tbody>
            {LEVELS.map(([name, who, can]) => (
              <Table.Tr key={name}>
                <Table.Td valign="top" w={120}><Badge variant="light">{name}</Badge><Text size="xs" c="dimmed" mt={4}>{who}</Text></Table.Td>
                <Table.Td><Stack gap={2}>{can.map((t) => <Text key={t} size="sm">• {t}</Text>)}</Stack></Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table></Table.ScrollContainer>
        <Stack gap={4} mt="sm">
          <Text size="sm" fw={600}>Tilgang</Text>
          <Text size="sm">Alle unntatt admin starter uten tilgang. Under «Tilgang» krysser du av «Tilgang til alle kunder», eller legger til kunder én og én – med alle kundens bygg eller bare utvalgte bygg.</Text>
          <Text size="sm">Intern/ekstern: forvaltere ser bare interne brukere (f.eks. hvem som er teknikere), aldri eksterne brukere eller andre forvaltere.</Text>
          <Text size="sm">Deaktiverte brukere mister tilgang til alle data.</Text>
          <Text size="sm" fw={600} mt="xs">Info-e-post</Text>
          <Text size="sm">Info-e-posten inneholder en lenke der brukeren velger passord selv. Er e-post ikke satt opp ennå, bruker du «Info-tekst» og sender teksten selv.</Text>
        </Stack>
      </Modal>
    </>
  );
}
