import { TenantsPage } from './Tenants';
import { startAutoPush } from '../offline/sync';
import { Alert, Button, Center, Group, Loader, Paper, PasswordInput, Stack, Text, TextInput, Title } from '@mantine/core';
import { QMark } from '../components/QMark';
import { useEffect, useState } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { AddCheckpointPage } from './AddCheckpoint';
import { ConflictsPage } from './Conflicts';
import { isConfigured, storedUserId, supabase } from '../lib/supabase';
import { onAutoStart, setCurrentUser } from '../offline/repo';
import { claimDevice, clearDevice, type Leftover } from '../offline/sync';
import { C } from './ui';
import { HomePage } from './Home';
import { PreviousDeviationsPage } from './PreviousDeviations';
import { InspectionPage } from './Inspection';
import { CheckpointPage } from './Checkpoint';
import { MeasurementPage } from './Measurement';
import { DetailsPage } from './Details';
import { DeviationPage } from './Deviation';
import { OrderPage } from './Order';
import { FormPage } from './Form';
import { BuildingPage, CustomerPage, CustomersPage, InstallationPage } from './Customers';
import { SyncPage } from './Sync';
import { notifyOk } from './util';
import { useTrail } from './trail';
import { UpdateBanner } from './Update';
import { SyncConfirm } from './useSync';

/**
 * Mobilappen (PWA) på /#/m. Virker uten nett: innloggingen leses fra nettleserens lagring
 * (ingen nettverkskall), og alle data ligger i IndexedDB til brukeren synkroniserer.
 */
export function MobileApp() {
  const [userId, setUserId] = useState<string | null | undefined>(() => {
    // Åpne med en gang som sist innloggede bruker. Innloggingen må fornyes hver time, og uten nett går ikke det.
    const id = storedUserId();
    if (id) setCurrentUser(id);
    return id ?? undefined;
  });
  useTrail();

  useEffect(() => {
    // getSession gir ingen sesjon når tokenet er utløpt og ikke kan fornyes (uten nett). Da er brukeren
    // fortsatt innlogget på telefonen. Er innloggingen avvist av serveren, er den også fjernet fra lagringen.
    void supabase.auth.getSession().catch(() => null).then((r) => {
      const id = r?.data.session?.user.id ?? storedUserId();
      setCurrentUser(id);
      setUserId(id);
    });
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT') { setCurrentUser(null); setUserId(null); }
      else if (session?.user) { setCurrentUser(session.user.id); setUserId(session.user.id); }
    });
    return () => data.subscription.unsubscribe();
  }, []);

  // Send lokale endringer automatisk (etter lagring, ved åpning og når nettet kommer tilbake)
  // Dataene på telefonen må tilhøre brukeren før noe vises eller sendes (innlogging kan også skje på nettsiden)
  const [device, setDevice] = useState<{ user: string; left: Leftover | null } | null>(null);
  useEffect(() => {
    if (!userId) { setDevice(null); return; }
    let on = true;
    void claimDevice(userId).catch(() => null).then((left) => { if (on) setDevice({ user: userId, left }); });
    return () => { on = false; };
  }, [userId]);
  const ready = !!userId && device?.user === userId && !device.left;
  useEffect(() => { if (ready) startAutoPush(); }, [ready]);
  useEffect(() => { onAutoStart(() => notifyOk('Kontrollen er startet')); return () => onAutoStart(null); }, []);

  if (userId === undefined) return <Center h="100dvh"><Loader /></Center>;
  // Oppdateringsbanneret vises også på innloggingen, så en ny versjon kan tas i bruk før man logger inn
  if (!userId) return <><UpdateBanner /><MobileLogin /></>;
  if (device?.user !== userId) return <Center h="100dvh"><Loader /></Center>;
  if (device.left) return <OtherUser left={device.left} onClear={async () => { await clearDevice(userId); setDevice({ user: userId, left: null }); }} />;

  return (
    <>
      <UpdateBanner />
      <SyncConfirm />
      <Routes>
        <Route path="/m" element={<HomePage userId={userId} />} />
        <Route path="/m/kontroll/:id" element={<InspectionPage />} />
        <Route path="/m/fra-for/:id" element={<PreviousDeviationsPage />} />
        <Route path="/m/punkt/:id" element={<CheckpointPage />} />
        <Route path="/m/legg-til/:id" element={<AddCheckpointPage />} />
        <Route path="/m/maling" element={<MeasurementPage />} />
        <Route path="/m/detaljer/:id" element={<DetailsPage />} />
        <Route path="/m/avvik/:id" element={<DeviationPage userId={userId} />} />
        <Route path="/m/ordre/:id" element={<OrderPage />} />
        <Route path="/m/vedlegg/:id" element={<FormPage />} />
        <Route path="/m/kunder" element={<CustomersPage />} />
        <Route path="/m/kunde/:id" element={<CustomerPage />} />
        <Route path="/m/bygg/:id" element={<BuildingPage />} />
        <Route path="/m/anlegg/:id" element={<InstallationPage />} />
        <Route path="/m/leietakere/:buildingId" element={<TenantsPage />} />
        <Route path="/m/synk" element={<SyncPage />} />
        <Route path="/m/konflikter" element={<ConflictsPage />} />
        <Route path="*" element={<Navigate to="/m" replace />} />
      </Routes>
    </>
  );
}

const count = (n: number, one: string, many: string) => (n ? `${n} ${n === 1 ? one : many}` : null);

/** En annen bruker har data på telefonen som ikke er sendt. Ingenting slettes uten at det er bekreftet. */
function OtherUser({ left, onClear }: { left: Leftover; onClear: () => Promise<void> }) {
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const who = left.name ?? 'forrige bruker';
  const what = [count(left.changes, 'endring', 'endringer'), count(left.uploads, 'bilde', 'bilder'), count(left.drafts, 'påbegynt avvik', 'påbegynte avvik')].filter(Boolean).join(', ');
  return (
    <Center h="100dvh" p="md" style={{ background: C.header }}>
      <Paper shadow="md" radius="lg" p={24} w="100%" maw={400}>
        <Stack>
          <Title order={3}>Ikke sendt fra {who}</Title>
          <Text size="sm">Telefonen har data fra {who} som ikke er sendt til serveren: <b>{what}</b>.</Text>
          {!sure ? <>
            <Text size="sm">Logg inn som {who} for å sende det. Etterpå kan du logge inn som deg selv igjen.</Text>
            <Button size="md" color="dark" onClick={() => void supabase.auth.signOut({ scope: 'local' })}>Logg inn som {who}</Button>
            <Button variant="subtle" color="red" onClick={() => setSure(true)}>Slett det som ikke er sendt</Button>
          </> : <>
            <Alert color="red">Dette kan ikke angres. {what} blir borte for alltid.</Alert>
            <Group grow>
              <Button variant="default" onClick={() => setSure(false)}>Avbryt</Button>
              <Button color="red" loading={busy} onClick={async () => { setBusy(true); try { await onClear(); } finally { setBusy(false); } }}>Slett</Button>
            </Group>
          </>}
        </Stack>
      </Paper>
    </Center>
  );
}

function MobileLogin() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function login() {
    setBusy(true); setError(null);
    try {
      if (!navigator.onLine) throw new Error('Ingen nettforbindelse. Første innlogging krever nett.');
      const { error: e } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (e) throw new Error(e.status === 400 ? 'Feil e-post eller passord' : e.message);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally { setBusy(false); }
  }

  return (
    <Center h="100dvh" p="md" style={{ background: C.header, position: 'relative', overflow: 'hidden' }}>
      <QMark className="ik-login-q" />
      <Paper shadow="md" radius="lg" p={24} w="100%" maw={400} style={{ position: 'relative' }}>
        <Stack>
          <Group gap="sm" wrap="nowrap">
            <img src={`${import.meta.env.BASE_URL}logo-q.png`} alt="" width={44} height={44} style={{ borderRadius: 6, display: 'block' }} />
            <div>
              <Title order={3}>Internkontroll</Title>
              <Text c="dimmed" size="sm">Logg inn med firmakontoen din</Text>
            </div>
          </Group>
          {!isConfigured && <Alert color="red">Supabase er ikke konfigurert for nettsiden.</Alert>}
          <TextInput label="E-post" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.currentTarget.value)} />
          <PasswordInput label="Passord" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.currentTarget.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') void login(); }} />
          {error && <Text c="red" size="sm">{error}</Text>}
          <Button loading={busy} onClick={login} size="md">Logg inn</Button>
          <Text size="xs" c="dimmed" ta="center">Tips: legg appen på hjemskjermen (Del → «Legg til på Hjem-skjerm» på iPhone, menyen → «Installer app» på Android).</Text>
        </Stack>
      </Paper>
    </Center>
  );
}
