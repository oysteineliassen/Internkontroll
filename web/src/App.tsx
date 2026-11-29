import { Alert, AppShell, Burger, Button, Center, Group, Loader, ScrollArea, Text, Title, UnstyledButton } from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import {
  IconAlertTriangle, IconBuilding, IconClipboardCheck, IconBuildingFactory2, IconCalendarRepeat, IconChecklist, IconHome, IconLogout, IconUsers,
} from '@tabler/icons-react';
import { Link, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { ClientTree } from './components/ClientTree';
import { useAuth } from './lib/auth';
import { supabase } from './lib/supabase';
import { DashboardPage } from './pages/Dashboard';
import { DeviationDetailPage } from './pages/DeviationDetail';
import { DeviationsPage } from './pages/Deviations';
import { BuildingPage, CustomerPage, CustomersPage, InstallationPage } from './pages/Customers';
import { InspectionPage } from './pages/Inspection';
import { InspectionsPage } from './pages/Inspections';
import { LoginPage } from './pages/Login';
import { SchedulePage } from './pages/Schedule';
import { TemplateDetailPage, TemplatesPage } from './pages/Templates';
import { FormTemplateDetailPage } from './pages/FormTemplates';
import { UsersPage } from './pages/Users';
import { CompanyPage } from './pages/Company';

const NAV = [
  { to: '/', label: 'Oversikt', icon: IconHome, exact: true },
  { to: '/kontroller', label: 'Kontroller', icon: IconClipboardCheck },
  { to: '/avvik', label: 'Avvik', icon: IconAlertTriangle },
  { to: '/kunder', label: 'Kunder', icon: IconBuildingFactory2 },
  { to: '/arshjul', label: 'Årshjul', icon: IconCalendarRepeat },
  { to: '/maler', label: 'Maler', icon: IconChecklist },
  { to: '/brukere', label: 'Brukere', icon: IconUsers, adminOnly: true },
  { to: '/firma', label: 'Firma', icon: IconBuilding, adminOnly: true },
];

export function App() {
  const { session, profile, loading, isAdmin } = useAuth();
  const [opened, { toggle, close }] = useDisclosure();
  const location = useLocation();

  if (loading) return <Center h="100vh"><Loader /></Center>;
  if (!session) return <LoginPage />;

  if (!profile || !profile.org_id || !['admin', 'tekniker'].includes(profile.role) || !profile.active) {
    return (
      <Center h="100vh" p="md">
        <Alert color="orange" title="Ingen tilgang" maw={480}>
          Brukeren din er ikke knyttet til en organisasjon, er deaktivert, eller har ikke tilgang til nettsiden.
          Be admin om tilgang.
          <Group mt="md"><Button variant="default" onClick={() => supabase.auth.signOut()}>Logg ut</Button></Group>
        </Alert>
      </Center>
    );
  }

  const isActive = (to: string, exact?: boolean) => (exact ? location.pathname === to : location.pathname.startsWith(to));
  const tabs = NAV.filter((n) => !n.adminOnly || isAdmin);

  return (
    <AppShell header={{ height: 100 }} navbar={{ width: 300, breakpoint: 'sm', collapsed: { mobile: !opened } }} padding="md">
      <AppShell.Header>
        <Group h={52} px="md" justify="space-between" wrap="nowrap">
          <Group wrap="nowrap">
            <Burger opened={opened} onClick={toggle} hiddenFrom="sm" size="sm" aria-label="Vis kundeliste" />
            <Title order={4}>Internkontroll</Title>
          </Group>
          <Group gap="xs" wrap="nowrap">
            <Text size="sm" c="dimmed" visibleFrom="xs">{profile.full_name || profile.email} · {profile.role}</Text>
            <Button variant="subtle" size="xs" leftSection={<IconLogout size={16} />} onClick={() => supabase.auth.signOut()}>Logg ut</Button>
          </Group>
        </Group>
        <ScrollArea type="never">
          <Group gap={0} px="sm" h={48} wrap="nowrap">
            {tabs.map((n) => {
              const active = isActive(n.to, n.exact);
              return (
                <UnstyledButton key={n.to} component={Link} to={n.to} px="md" h={48}
                  style={{ display: 'flex', alignItems: 'center', gap: 6, whiteSpace: 'nowrap',
                    borderBottom: `3px solid ${active ? 'var(--mantine-primary-color-filled)' : 'transparent'}`,
                    fontWeight: active ? 600 : 400 }}>
                  <n.icon size={18} />{n.label}
                </UnstyledButton>
              );
            })}
          </Group>
        </ScrollArea>
      </AppShell.Header>
      <AppShell.Navbar p="sm">
        <ClientTree onNavigate={close} />
      </AppShell.Navbar>
      <AppShell.Main>
        <Routes>
          <Route path="/" element={<DashboardPage />} />
          <Route path="/avvik" element={<DeviationsPage />} />
          <Route path="/avvik/:id" element={<DeviationDetailPage />} />
          <Route path="/kunder" element={<CustomersPage />} />
          <Route path="/kunder/:id" element={<CustomerPage />} />
          <Route path="/bygg/:id" element={<BuildingPage />} />
          <Route path="/anlegg/:id" element={<InstallationPage />} />
          <Route path="/kontroller" element={<InspectionsPage />} />
          <Route path="/kontroller/:id" element={<InspectionPage />} />
          <Route path="/arshjul" element={<SchedulePage />} />
          <Route path="/maler" element={<TemplatesPage />} />
          <Route path="/maler/vedlegg/:id" element={<FormTemplateDetailPage />} />
          <Route path="/maler/:id" element={<TemplateDetailPage />} />
          <Route path="/brukere" element={isAdmin ? <UsersPage /> : <Navigate to="/" />} />
          <Route path="/firma" element={isAdmin ? <CompanyPage /> : <Navigate to="/" />} />
          <Route path="*" element={<Navigate to="/" />} />
        </Routes>
      </AppShell.Main>
    </AppShell>
  );
}
