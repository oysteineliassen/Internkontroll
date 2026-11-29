import { Alert, Badge, Button, Card, Code, Loader, Table, Text } from '@mantine/core';
import { IconPlus } from '@tabler/icons-react';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { FormModal, type Field } from '../components/FormModal';
import { PageHeader, notifyOk } from '../components/Ui';
import { useAuth } from '../lib/auth';
import { blanksToNull, updateRow } from '../lib/db';
import { ROLES, roleLabel } from '../lib/labels';
import { useProfiles } from '../lib/queries';
import { supabase } from '../lib/supabase';
import type { Profile } from '../lib/types';

/** Kaller Edge Function "admin-users" (krever service role på server). */
async function adminUsers(body: Record<string, unknown>) {
  const { data, error } = await supabase.functions.invoke('admin-users', { body });
  if (error) {
    let msg = error.message;
    try { const ctx = await (error as { context?: Response }).context?.json(); if (ctx?.error) msg = ctx.error; } catch { /* ignorer */ }
    if (/Failed to send|not found|404/i.test(msg)) msg = 'Edge Function «admin-users» er ikke installert. Se README (Brukere på nettsiden).';
    throw new Error(msg);
  }
  return data;
}

const createFields: Field[] = [
  { key: 'full_name', label: 'Navn', type: 'text', required: true },
  { key: 'email', label: 'E-post', type: 'text', required: true },
  { key: 'password', label: 'Startpassord', type: 'text', required: true, description: 'Minst 8 tegn. Gi det til brukeren.' },
  { key: 'role', label: 'Rolle', type: 'select', options: ROLES, required: true },
];
const editFields: Field[] = [
  { key: 'full_name', label: 'Navn', type: 'text', required: true },
  { key: 'phone', label: 'Telefon', type: 'text' },
  { key: 'role', label: 'Rolle', type: 'select', options: ROLES, required: true },
  { key: 'active', label: 'Aktiv (kan logge inn og se data)', type: 'checkbox' },
];
const passwordFields: Field[] = [{ key: 'password', label: 'Nytt passord', type: 'text', required: true, description: 'Minst 8 tegn' }];

export function UsersPage() {
  const { profile: me } = useAuth();
  const profiles = useProfiles();
  const qc = useQueryClient();
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<Profile | null>(null);
  const [pw, setPw] = useState<Profile | null>(null);
  const refresh = () => qc.invalidateQueries({ queryKey: ['profiles'] });

  return (
    <>
      <PageHeader title="Brukere" subtitle="Admin og teknikere i firmaet"
        actions={<Button leftSection={<IconPlus size={16} />} onClick={() => setCreating(true)}>Ny bruker</Button>} />
      <Alert color="gray" mb="md">
        Nye brukere logger inn med e-post og startpassord i appen og på nettsiden. Deaktiverte brukere mister tilgang til data.
      </Alert>
      {profiles.isLoading ? <Loader /> : (
        <Card withBorder p={0}>
          <Table>
            <Table.Thead><Table.Tr><Table.Th>Navn</Table.Th><Table.Th>E-post</Table.Th><Table.Th>Telefon</Table.Th><Table.Th>Rolle</Table.Th><Table.Th>Status</Table.Th><Table.Th /></Table.Tr></Table.Thead>
            <Table.Tbody>
              {(profiles.data ?? []).map((p) => (
                <Table.Tr key={p.id}>
                  <Table.Td fw={500}>{p.full_name ?? '–'}</Table.Td><Table.Td>{p.email}</Table.Td><Table.Td>{p.phone ?? '–'}</Table.Td>
                  <Table.Td><Badge variant="light" color={p.role === 'admin' ? 'blue' : 'gray'}>{roleLabel(p.role)}</Badge></Table.Td>
                  <Table.Td>{p.active ? <Badge color="green" variant="dot">Aktiv</Badge> : <Badge color="red" variant="dot">Deaktivert</Badge>}</Table.Td>
                  <Table.Td>
                    <Button size="compact-xs" variant="subtle" onClick={() => setEditing(p)}>Rediger</Button>
                    <Button size="compact-xs" variant="subtle" onClick={() => setPw(p)}>Nytt passord</Button>
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Card>
      )}
      <Text size="xs" c="dimmed" mt="md">Krever Edge Function <Code>admin-users</Code> for å opprette brukere og sette passord.</Text>

      <FormModal opened={creating} onClose={() => setCreating(false)} title="Ny bruker" fields={createFields}
        initial={{ full_name: '', email: '', password: '', role: 'tekniker' }} submitLabel="Opprett"
        onSubmit={async (v) => {
          if (String(v.password).length < 8) throw new Error('Passordet må ha minst 8 tegn');
          await adminUsers({ action: 'create', ...v });
          notifyOk('Brukeren er opprettet');
          refresh();
        }} />
      <FormModal opened={editing != null} onClose={() => setEditing(null)} title="Rediger bruker" fields={editFields}
        initial={{ full_name: editing?.full_name ?? '', phone: editing?.phone ?? '', role: editing?.role, active: editing?.active }}
        onSubmit={async (v) => {
          if (editing?.id === me?.id && (v.role !== 'admin' || !v.active)) throw new Error('Du kan ikke fjerne din egen admin-tilgang.');
          await updateRow('profiles', editing!.id, blanksToNull(v));
          refresh();
        }} />
      <FormModal opened={pw != null} onClose={() => setPw(null)} title={`Nytt passord for ${pw?.full_name ?? pw?.email}`} fields={passwordFields}
        initial={{ password: '' }}
        onSubmit={async (v) => {
          if (String(v.password).length < 8) throw new Error('Passordet må ha minst 8 tegn');
          await adminUsers({ action: 'set_password', user_id: pw!.id, password: v.password });
          notifyOk('Passordet er endret');
        }} />
    </>
  );
}
