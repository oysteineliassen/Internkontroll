import { Alert, Badge, Button, Card, Checkbox, Code, Group, Table, Text } from '@mantine/core';
import { modals } from '@mantine/modals';
import { IconMail, IconPlus } from '@tabler/icons-react';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { FormModal, type Field } from '../components/FormModal';
import { PageHeader, notifyError, notifyOk, Loading } from '../components/Ui';
import { useAuth } from '../lib/auth';
import { blanksToNull, updateRow } from '../lib/db';
import { ROLES, USER_TYPES, roleLabel } from '../lib/labels';
import { AccessModal, RolesHelp, accessSummary, useUserAccess } from '../components/UserAccess';
import { sendPasswordEmail } from '../lib/passwordEmail';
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

/** Send info-e-post til flere; returnerer antall sendt og feil per e-post. */
export async function sendInfoEmails(emails: string[]): Promise<{ sent: number; failed: { email: string; error: string }[] }> {
  let sent = 0;
  const failed: { email: string; error: string }[] = [];
  for (const email of emails) {
    try { await sendPasswordEmail(email); sent++; } catch (e) { failed.push({ email, error: e instanceof Error ? e.message : String(e) }); }
  }
  return { sent, failed };
}

const createFields: Field[] = [
  { key: 'full_name', label: 'Navn', type: 'text', required: true },
  { key: 'email', label: 'E-post', type: 'text', required: true },
  { key: 'role', label: 'Rolle', type: 'select', options: ROLES, required: true },
  { key: 'user_type', label: 'Intern eller ekstern', type: 'select', options: USER_TYPES, required: true, description: 'Kun til oversikt' },
  { key: 'send_info', label: 'Send info-e-post nå (brukeren velger passord selv)', type: 'checkbox' },
  { key: 'password', label: 'Startpassord (valgfritt)', type: 'text', description: 'Kun hvis du ikke sender info-e-post. Minst 8 tegn.' },
];
const editFields: Field[] = [
  { key: 'full_name', label: 'Navn', type: 'text', required: true },
  { key: 'phone', label: 'Telefon', type: 'text' },
  { key: 'certificate_no', label: 'Sertifikat / godkjenning', type: 'text', placeholder: 'F.eks. NEMKO-sertifikat nr 804.15-6564', description: 'Vises i kontrollrapporten' },
  { key: 'role', label: 'Rolle', type: 'select', options: ROLES, required: true },
  { key: 'user_type', label: 'Intern eller ekstern', type: 'select', options: USER_TYPES, required: true, description: 'Kun til oversikt' },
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
  const [accessFor, setAccessFor] = useState<Profile | null>(null);
  const access = useUserAccess();
  const [selected, setSelected] = useState<string[]>([]);
  const [sending, setSending] = useState(false);
  const refresh = () => qc.invalidateQueries({ queryKey: ['profiles'] });

  const list = profiles.data ?? [];
  const allSelected = list.length > 0 && selected.length === list.length;
  const toggle = (id: string) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  function confirmSend() {
    const targets = list.filter((p) => selected.includes(p.id) && p.email);
    modals.openConfirmModal({
      title: 'Bekreft utsending av e-post',
      children: (
        <Text size="sm">
          Brukerne får en e-post med lenke til å velge passord, og informasjon om hvordan de logger inn på nettsiden og i appen.
          <br /><br />Sende info-e-post til {targets.length === 1 ? targets[0].email : `${targets.length} brukere`}?
        </Text>
      ),
      labels: { confirm: 'Send', cancel: 'Avbryt' },
      onConfirm: async () => {
        setSending(true);
        const { sent, failed } = await sendInfoEmails(targets.map((p) => p.email!));
        setSending(false);
        if (sent) notifyOk(`Info-e-post sendt til ${sent} bruker${sent === 1 ? '' : 'e'}`);
        if (failed.length) notifyError(new Error(failed.map((f) => `${f.email}: ${f.error}`).join('\n')));
        setSelected([]);
      },
    });
  }

  return (
    <>
      <PageHeader title="Brukere" subtitle={`${list.length} brukere`}
        actions={<>
          <RolesHelp />
          <Button variant="default" leftSection={<IconMail size={16} />} disabled={selected.length === 0} loading={sending} onClick={confirmSend}>
            Send info-e-post{selected.length ? ` (${selected.length})` : ''}
          </Button>
          <Button leftSection={<IconPlus size={16} />} onClick={() => setCreating(true)}>Ny bruker</Button>
        </>} />
      <Alert color="gray" mb="md">
        Info-e-posten inneholder en lenke der brukeren velger passord selv. Den samme lenken brukes ved «Glemt passord?».
        Deaktiverte brukere mister tilgang til data. Nye brukere (unntatt admin) starter uten tilgang – gi tilgang under «Tilgang».
      </Alert>
      {profiles.isLoading ? <Loading what="brukere" /> : (
        <Card withBorder p={0}>
          <Table.ScrollContainer minWidth={700}>
            <Table highlightOnHover>
              <Table.Thead><Table.Tr>
                <Table.Th w={40}><Checkbox aria-label="Velg alle" checked={allSelected} indeterminate={selected.length > 0 && !allSelected}
                  onChange={() => setSelected(allSelected ? [] : list.map((p) => p.id))} /></Table.Th>
                <Table.Th>Navn</Table.Th><Table.Th>E-post</Table.Th><Table.Th>Telefon</Table.Th><Table.Th>Rolle</Table.Th><Table.Th>Tilgang</Table.Th><Table.Th>Status</Table.Th><Table.Th />
              </Table.Tr></Table.Thead>
              <Table.Tbody>
                {list.map((p) => (
                  <Table.Tr key={p.id} bg={selected.includes(p.id) ? 'var(--mantine-primary-color-light)' : undefined}>
                    <Table.Td><Checkbox aria-label={`Velg ${p.full_name ?? p.email}`} checked={selected.includes(p.id)} onChange={() => toggle(p.id)} /></Table.Td>
                    <Table.Td fw={500}>{p.full_name ?? '–'}</Table.Td><Table.Td>{p.email}</Table.Td><Table.Td>{p.phone ?? '–'}</Table.Td>
                    <Table.Td><Group gap={4} wrap="nowrap"><Badge variant="light" color={p.role === 'admin' ? 'blue' : 'gray'}>{roleLabel(p.role)}</Badge>
                      {p.user_type === 'ekstern' && <Badge variant="outline" color="gray" size="sm">Ekstern</Badge>}</Group></Table.Td>
                    <Table.Td>{(() => { const a = accessSummary(p, access.data ?? []); return <Badge variant="dot" color={a.color} style={{ cursor: 'pointer' }} onClick={() => setAccessFor(p)}>{a.label}</Badge>; })()}</Table.Td>
                    <Table.Td>{p.active ? <Badge color="green" variant="dot">Aktiv</Badge> : <Badge color="red" variant="dot">Deaktivert</Badge>}</Table.Td>
                    <Table.Td>
                      <Group gap={4} wrap="nowrap">
                        <Button size="compact-xs" variant="subtle" onClick={() => setEditing(p)}>Rediger</Button>
                        <Button size="compact-xs" variant="subtle" onClick={() => setAccessFor(p)}>Tilgang</Button>
                        <Button size="compact-xs" variant="subtle" onClick={() => setPw(p)}>Sett passord</Button>
                      </Group>
                    </Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
        </Card>
      )}
      <Text size="xs" c="dimmed" mt="md">«Ny bruker» og «Sett passord» krever Edge Function <Code>admin-users</Code>. Info-e-post krever at e-post er satt opp i Supabase (se README).</Text>

      <FormModal opened={creating} onClose={() => setCreating(false)} title="Ny bruker" fields={createFields}
        initial={{ full_name: '', email: '', password: '', role: 'tekniker', user_type: 'intern', send_info: true }} submitLabel="Opprett"
        onSubmit={async (v) => {
          const password = String(v.password ?? '').trim();
          if (!v.send_info && password.length < 8) throw new Error('Velg «Send info-e-post» eller oppgi et startpassord på minst 8 tegn');
          if (password && password.length < 8) throw new Error('Passordet må ha minst 8 tegn');
          await adminUsers({ action: 'create', full_name: v.full_name, email: v.email, role: v.role, user_type: v.user_type, password: password || undefined });
          refresh();
          if (v.send_info) {
            try { await sendPasswordEmail(String(v.email)); notifyOk('Brukeren er opprettet, og info-e-post er sendt'); }
            catch (e) { notifyError(new Error(`Brukeren er opprettet, men e-posten feilet: ${e instanceof Error ? e.message : e}`)); }
          } else {
            notifyOk('Brukeren er opprettet');
          }
        }} />
      <FormModal opened={editing != null} onClose={() => setEditing(null)} title="Rediger bruker" fields={editFields}
        initial={{ full_name: editing?.full_name ?? '', phone: editing?.phone ?? '', certificate_no: editing?.certificate_no ?? '', role: editing?.role, user_type: editing?.user_type ?? 'intern', active: editing?.active }}
        onSubmit={async (v) => {
          if (editing?.id === me?.id && (v.role !== 'admin' || !v.active)) throw new Error('Du kan ikke fjerne din egen admin-tilgang.');
          await updateRow('profiles', editing!.id, blanksToNull(v));
          refresh();
        }} />
      <AccessModal user={accessFor} onClose={() => setAccessFor(null)} />
      <FormModal opened={pw != null} onClose={() => setPw(null)} title={`Sett passord for ${pw?.full_name ?? pw?.email}`} fields={passwordFields}
        initial={{ password: '' }}
        onSubmit={async (v) => {
          if (String(v.password).length < 8) throw new Error('Passordet må ha minst 8 tegn');
          await adminUsers({ action: 'set_password', user_id: pw!.id, password: v.password });
          notifyOk('Passordet er endret');
        }} />
    </>
  );
}
