import { Alert, Button, Center, Loader, Paper, PasswordInput, Stack, Text, Title } from '@mantine/core';
import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';

/** Vises når brukeren åpner lenken i info-e-posten / «Glemt passord»-e-posten. */
export function SetPasswordPage({ initialError }: { initialError?: string | null }) {
  const [ready, setReady] = useState(false);
  const [email, setEmail] = useState<string | null>(null);
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(initialError ?? null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    // supabase-js leser token fra adressen; getSession venter til det er gjort.
    supabase.auth.getSession().then(({ data }) => {
      setEmail(data.session?.user.email ?? null);
      if (!data.session && !initialError) setError('Lenken er ugyldig eller utløpt. Be om en ny e-post med «Glemt passord?».');
      setReady(true);
    });
  }, [initialError]);

  async function save() {
    if (pw.length < 8) { setError('Passordet må ha minst 8 tegn'); return; }
    if (pw !== pw2) { setError('Passordene er ikke like'); return; }
    setBusy(true);
    setError(null);
    const { error } = await supabase.auth.updateUser({ password: pw });
    setBusy(false);
    if (error) setError(error.message); else setDone(true);
  }

  const toApp = () => { window.location.replace(window.location.pathname + '#/'); window.location.reload(); };

  return (
    <Center mih="100vh" p="md">
      <Paper withBorder shadow="sm" p="xl" w={420}>
        <Stack>
          <div>
            <Title order={2}>Velg passord</Title>
            <Text c="dimmed" size="sm">{email ? `For ${email}` : 'Internkontroll'}</Text>
          </div>
          {!ready ? <Loader /> : done ? (
            <>
              <Alert color="green">Passordet er lagret. Bruk det til å logge inn på nettsiden og i appen.</Alert>
              <Button onClick={toApp}>Gå til Internkontroll</Button>
            </>
          ) : error && !email ? (
            <>
              <Alert color="red">{error}</Alert>
              <Button variant="default" onClick={toApp}>Til innlogging</Button>
            </>
          ) : (
            <>
              <PasswordInput label="Nytt passord" description="Minst 8 tegn" value={pw} onChange={(e) => setPw(e.currentTarget.value)} autoComplete="new-password" />
              <PasswordInput label="Gjenta passord" value={pw2} onChange={(e) => setPw2(e.currentTarget.value)} autoComplete="new-password" />
              {error && <Alert color="red">{error}</Alert>}
              <Button loading={busy} onClick={save}>Lagre passord</Button>
            </>
          )}
        </Stack>
      </Paper>
    </Center>
  );
}
