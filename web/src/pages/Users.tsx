import { Alert, Badge, Box, Button, Card, Checkbox, Code, Group, Modal, PasswordInput, SegmentedControl, Stack, Table, Text, Textarea } from '@mantine/core';
import { modals } from '@mantine/modals';
import { IconCopy, IconMail, IconMailForward, IconPlus } from '@tabler/icons-react';
import { useState } from 'react';
import { FormModal, type Field } from '../components/FormModal';
import { PageHeader, notifyError, notifyOk, Loading } from '../components/Ui';
import { useAuth } from '../lib/auth';
import { blanksToNull, updateRow } from '../lib/db';
import { ROLES, USER_TYPES, roleLabel } from '../lib/labels';
import { AccessModal, RolesHelp, accessSummary, useUserAccess } from '../components/UserAccess';
import { sendPasswordEmail, siteUrl } from '../lib/passwordEmail';
import { infoMailEml, infoMailHtml, logoBase64 } from '../lib/infoMail';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useProfiles } from '../lib/queries';
import { supabase } from '../lib/supabase';
import type { Profile } from '../lib/types';

/** Kaller Edge Function "admin-users" (krever service role på server). */
async function adminUsers(body: Record<string, unknown>) {
  const { data, error } = await supabase.functions.invoke('admin-users', { body });
  if (error) {
    let msg = error.message;
    try { const ctx = await (error as { context?: Response }).context?.json(); if (ctx?.error) msg = ctx.error; } catch { /* ignorer */ }
    if (/session missing|session_not_found/i.test(msg)) msg = 'Innloggingen din er utløpt på serveren. Logg ut og inn igjen, og prøv på nytt.';
    else if (/Failed to send|not found|404/i.test(msg)) msg = 'Edge Function «admin-users» er ikke installert. Se README (Brukere på nettsiden).';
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


/** Info-tekst til brukeren – til å kopiere og sende selv (SMS, Teams, e-post) mens e-post ikke er satt opp. */
export function infoText(p: { full_name?: string | null; email?: string | null }, how: { link?: string; password?: string }): string {
  const site = siteUrl();
  const first = (p.full_name ?? '').trim().split(/\s+/)[0];
  return [
    `Hei${first ? ' ' + first : ''}!`,
    '',
    'Du har fått tilgang til Internkontroll.',
    '',
    `Nettside (PC): ${site}`,
    `App (mobil): ${site}#/m`,
    'Åpne app-lenken i Chrome (Android) eller Safari (iPhone) og velg «Installer app» / «Legg til på Hjem-skjerm».',
    '',
    `Brukernavn: ${p.email ?? ''}`,
    ...(how.link
      ? ['', 'Velg ditt eget passord her (lenken virker én gang og utløper etter 24 timer):', how.link,
         '', 'Etterpå logger du inn med e-postadressen og passordet du valgte.']
      : ['Midlertidig passord: ' + (how.password ?? ''), '', 'Logg inn med e-postadressen og passordet over.']),
    '',
    'Har lenken gått ut eller du trenger hjelp, så si fra – da får du en ny.',
  ].join('\n');
}

function InfoTextModal({ user, onClose }: { user: Profile | null; onClose: () => void }) {
  const [mode, setMode] = useState<'lenke' | 'passord'>('lenke');
  const [password, setPassword] = useState('');
  const [text, setText] = useState('');
  const [html, setHtml] = useState('');
  const [format, setFormat] = useState<'epost' | 'tekst'>('epost');
  const [busy, setBusy] = useState(false);
  const org = useQuery({ queryKey: ['org-name'], queryFn: async () => (await supabase.from('organizations').select('name').limit(1).single()).data?.name as string | undefined });
  const close = () => { setText(''); setHtml(''); setPassword(''); setMode('lenke'); onClose(); };
  async function make() {
    setBusy(true);
    try {
      const how: { link?: string; password?: string } = {};
      if (mode === 'lenke') {
        const r = await adminUsers({ action: 'link', user_id: user!.id, redirect_to: siteUrl() }) as { link: string };
        how.link = r.link;
      } else {
        if (password.length < 8) throw new Error('Passordet må ha minst 8 tegn');
        await adminUsers({ action: 'set_password', user_id: user!.id, password });
        how.password = password;
      }
      setText(infoText(user!, how));
      setHtml(infoMailHtml({ email: user!.email ?? '', name: user!.full_name, firm: org.data ?? 'oss', site: siteUrl(), ...how }));
    } catch (e) { notifyError(e); } finally { setBusy(false); }
  }
  async function copy() {
    try {
      if (format === 'epost' && typeof ClipboardItem !== 'undefined') {
        await navigator.clipboard.write([new ClipboardItem({
          'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([text], { type: 'text/plain' }) })]);
        notifyOk('Kopiert med formatering og logo – lim inn i en ny e-post i Outlook');
      } else {
        await navigator.clipboard.writeText(text);
        notifyOk('Teksten er kopiert – lim den inn i SMS, Teams eller e-post');
      }
    } catch { notifyError(new Error('Kunne ikke kopiere automatisk – merk innholdet og kopier med Ctrl+C')); }
  }
  async function openAsMail() {
    const blob = infoMailEml({ to: user?.email ?? '', subject: 'Internkontroll – velg passord', html, text, logo: await logoBase64(siteUrl()) });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'Internkontroll-velg-passord.eml';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    notifyOk('E-posten er lastet ned – åpne fila, så åpnes den i Outlook klar til å sendes');
  }
  return (
    <Modal opened={user != null} onClose={close} size={text ? 720 : 'lg'} title={`Info-tekst til ${user?.full_name ?? user?.email ?? ''}`}>
      <Stack>
        {!text ? (<>
          <Text size="sm">Lag en tekst med innloggingsinformasjon som du kopierer og sender selv.</Text>
          <SegmentedControl value={mode} onChange={(v) => setMode(v as 'lenke' | 'passord')} data={[
            { value: 'lenke', label: 'Lenke for å velge passord (anbefalt)' }, { value: 'passord', label: 'Midlertidig passord' }]} />
          {mode === 'lenke'
            ? <Text size="xs" c="dimmed">Lenken virker én gang og utløper etter 24 timer. Ingen e-post sendes.</Text>
            : <PasswordInput label="Midlertidig passord" description="Minst 8 tegn. Erstatter brukerens nåværende passord." value={password} onChange={(e) => setPassword(e.currentTarget.value)} />}
          <Group justify="flex-end"><Button variant="default" onClick={close}>Avbryt</Button><Button loading={busy} onClick={make}>Lag tekst</Button></Group>
        </>) : (<>
          <SegmentedControl value={format} onChange={(v) => setFormat(v as 'epost' | 'tekst')} data={[
            { value: 'epost', label: 'E-post med logo (Outlook)' }, { value: 'tekst', label: 'Ren tekst (SMS/Teams)' }]} />
          {format === 'epost'
            ? <Box style={{ border: '1px solid var(--mantine-color-gray-3)', borderRadius: 8, maxHeight: '60vh', overflow: 'auto', background: '#fff' }}
                dangerouslySetInnerHTML={{ __html: html }} />
            : <Textarea value={text} onChange={(e) => setText(e.currentTarget.value)} autosize minRows={12} styles={{ input: { fontSize: 13 } }} />}
          <Group justify="space-between">
            <Text size="xs" c="dimmed">{format === 'epost' ? 'Best i Outlook: «Åpne som e-post» (mottaker og emne fylles ut). «Kopier» kan miste noe formatering.' : 'Teksten kan rettes før du kopierer.'}</Text>
            <Group gap="xs"><Button variant="default" onClick={close}>Lukk</Button>
              {format === 'epost' && <Button variant="default" leftSection={<IconMailForward size={16} />} onClick={openAsMail}>Åpne som e-post</Button>}
              <Button leftSection={<IconCopy size={16} />} onClick={copy}>Kopier</Button></Group>
          </Group>
        </>)}
      </Stack>
    </Modal>
  );
}

const createFields: Field[] = [
  { key: 'full_name', label: 'Navn', type: 'text', required: true },
  { key: 'email', label: 'E-post', type: 'text', required: true },
  { key: 'role', label: 'Rolle', type: 'select', options: ROLES, required: true, help: <RolesHelp small /> },
  { key: 'user_type', label: 'Intern eller ekstern', type: 'select', options: USER_TYPES, required: true, description: 'Forvaltere ser bare interne brukere' },
  { key: 'send_info', label: 'Send info-e-post nå (brukeren velger passord selv)', type: 'checkbox' },
  { key: 'password', label: 'Startpassord (valgfritt)', type: 'text', description: 'Kun hvis du ikke sender info-e-post. Minst 8 tegn.' },
];
const editFields: Field[] = [
  { key: 'full_name', label: 'Navn', type: 'text', required: true },
  { key: 'job_title', label: 'Stilling', type: 'text', placeholder: 'F.eks. Servicetekniker', description: 'Vises i e-postsignaturen' },
  { key: 'phone', label: 'Telefon', type: 'text', description: 'Vises i e-postsignaturen' },
  { key: 'certificate_no', label: 'Sertifikat / godkjenning', type: 'text', placeholder: 'F.eks. NEMKO-sertifikat nr 804.15-6564', description: 'Vises i kontrollrapporten' },
  { key: 'role', label: 'Rolle', type: 'select', options: ROLES, required: true, help: <RolesHelp small /> },
  { key: 'user_type', label: 'Intern eller ekstern', type: 'select', options: USER_TYPES, required: true, description: 'Forvaltere ser bare interne brukere' },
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
  const [infoFor, setInfoFor] = useState<Profile | null>(null);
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
        Info-e-posten inneholder en lenke der brukeren velger passord selv. Er e-post ikke satt opp ennå, bruker du «Info-tekst» og sender teksten selv.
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
                        <Button size="compact-xs" variant="subtle" leftSection={<IconCopy size={12} />} onClick={() => setInfoFor(p)}>Info-tekst</Button>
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
        initial={{ full_name: editing?.full_name ?? '', job_title: editing?.job_title ?? '', phone: editing?.phone ?? '', certificate_no: editing?.certificate_no ?? '', role: editing?.role, user_type: editing?.user_type ?? 'intern', active: editing?.active }}
        onSubmit={async (v) => {
          if (editing?.id === me?.id && (v.role !== 'admin' || !v.active)) throw new Error('Du kan ikke fjerne din egen admin-tilgang.');
          await updateRow('profiles', editing!.id, blanksToNull(v));
          refresh();
        }} />
      <InfoTextModal user={infoFor} onClose={() => setInfoFor(null)} />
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
