import { Alert, Anchor, Button, Center, Group, Modal, Paper, PasswordInput, Stack, Text, TextInput, Title } from '@mantine/core';
import { BRAND } from '../components/Nav';
import { QMark } from '../components/QMark';
import { sendPasswordEmail } from '../lib/passwordEmail';
import { useState } from 'react';
import { isConfigured, supabase } from '../lib/supabase';

export function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [forgot, setForgot] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    setBusy(false);
    if (error) setError(error.message.includes('Invalid login') ? 'Feil e-post eller passord' : error.message);
  }

  return (
    <Center mih="100vh" p="md" bg={BRAND.navy} style={{ position: 'relative', overflow: 'hidden' }}>
      <QMark className="ik-login-q" />
      <Paper style={{ position: 'relative' }} shadow="md" radius="lg" p={32} w={400} component="form" onSubmit={submit}>
        <Stack>
          <Group gap="sm">
            <img src={`${import.meta.env.BASE_URL}logo-q.png`} alt="" width={44} height={44} style={{ borderRadius: 6, display: 'block' }} />
            <div>
              <Title order={3}>Internkontroll</Title>
              <Text c="dimmed" size="sm">Logg inn med samme bruker som i appen</Text>
            </div>
          </Group>
          {!isConfigured && <Alert color="red">Supabase-adresse/nøkkel mangler i byggekonfigurasjonen.</Alert>}
          <TextInput label="E-post" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.currentTarget.value)} required />
          <PasswordInput label="Passord" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.currentTarget.value)} required />
          {error && <Alert color="red">{error}</Alert>}
          <Button type="submit" loading={busy}>Logg inn</Button>
          <Anchor size="sm" ta="center" component="button" type="button" onClick={() => setForgot(true)}>Glemt passord?</Anchor>
        </Stack>
      </Paper>
      <ForgotModal opened={forgot} onClose={() => setForgot(false)} initialEmail={email} />
    </Center>
  );
}

function ForgotModal({ opened, onClose, initialEmail }: { opened: boolean; onClose: () => void; initialEmail: string }) {
  const [email, setEmail] = useState(initialEmail);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  return (
    <Modal opened={opened} onClose={() => { setMsg(null); onClose(); }} title="Glemt passord">
      <Stack>
        <Text size="sm">Skriv inn e-posten din, så får du en lenke for å velge nytt passord.</Text>
        <TextInput label="E-post" type="email" value={email} onChange={(e) => setEmail(e.currentTarget.value)} />
        {msg && <Alert color={msg.ok ? 'green' : 'red'}>{msg.text}</Alert>}
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>Lukk</Button>
          <Button loading={busy} disabled={!email.includes('@')} onClick={async () => {
            setBusy(true);
            try {
              await sendPasswordEmail(email);
              // Samme melding uansett om e-posten finnes (avslører ikke hvem som er bruker)
              setMsg({ ok: true, text: 'Hvis e-posten er registrert, er det sendt en lenke. Sjekk også søppelpost.' });
            } catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : String(e) }); }
            setBusy(false);
          }}>Send lenke</Button>
        </Group>
      </Stack>
    </Modal>
  );
}
