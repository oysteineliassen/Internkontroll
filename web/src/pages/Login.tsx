import { Alert, Button, Center, Paper, PasswordInput, Stack, Text, TextInput, Title } from '@mantine/core';
import { useState } from 'react';
import { isConfigured, supabase } from '../lib/supabase';

export function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    setBusy(false);
    if (error) setError(error.message.includes('Invalid login') ? 'Feil e-post eller passord' : error.message);
  }

  return (
    <Center mih="100vh" p="md">
      <Paper withBorder shadow="sm" p="xl" w={380} component="form" onSubmit={submit}>
        <Stack>
          <div>
            <Title order={2}>Internkontroll</Title>
            <Text c="dimmed" size="sm">Logg inn med samme bruker som i appen</Text>
          </div>
          {!isConfigured && <Alert color="red">Supabase-adresse/nøkkel mangler i byggekonfigurasjonen.</Alert>}
          <TextInput label="E-post" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.currentTarget.value)} required />
          <PasswordInput label="Passord" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.currentTarget.value)} required />
          {error && <Alert color="red">{error}</Alert>}
          <Button type="submit" loading={busy}>Logg inn</Button>
        </Stack>
      </Paper>
    </Center>
  );
}
