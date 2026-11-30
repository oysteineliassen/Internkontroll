import { ActionIcon, Alert, AppShell, Burger, Button, Center, Group, Loader, ScrollArea, Title, UnstyledButton } from '@mantine/core';
import { spotlight } from '@mantine/spotlight';
import { NewMenu, QuickSearch, SearchButton, UserMenu } from './components/TopBar';
import { useUi } from './lib/theme';
import { useDisclosure } from '@mantine/hooks';
import {
  IconAlertTriangle, IconTool, IconBuilding, IconClipboardCheck, IconBuildingFactory2, IconCalendarRepeat, IconChecklist, IconHome, IconSearch, IconUsers,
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
import { OrderDetailPage, OrdersPage } from './pages/Orders';

const NAV = [
  { to: '/', label: 'Oversikt', icon: IconHome, exact: true },
  { to: '/kontroller', label: 'Kontroller', icon: IconClipboardCheck },
  { to: '/avvik', label: 'Avvik', icon: IconAlertTriangle },
  { to: '/ordre', label: 'Ordre', icon: IconTool },
  { to: '/kunder', label: 'Kunder', icon: IconBuildingFactory2 },
  { to: '/arshjul', label: 'Årshjul', icon: IconCalendarRepeat },
  { to: '/maler', label: 'Maler', icon: IconChecklist },
  { to: '/brukere', label: 'Brukere', icon: IconUsers, adminOnly: true },
  { to: '/firma', label: 'Firma', icon: IconBuilding, adminOnly: true },
];

export function App() {
  const { session, profile, loading, isAdmin } = useAuth();
  const { style } = useUi();
  const [opened, { toggle, close }] = useDisclosure();
  const location = useLocation();

  if (loading) return <Center h="100vh"><Loader /></Center>;
  if (!session) return <LoginPage />;

  if (!profile || !profile.org_id || !['admin', 'tekniker'].includes(profile.role) || !profile.active) {
    return (
      <Center h="100vh" p="md">
        <Alert color="orange" title="Ingen tilgang" maw={480}>
          {profile?.role === 'utbedrer' ? 'Som utbedrer bruker du appen på telefonen: der ser du ordrene dine og kan lukke avvik. ' : null}
          Brukeren din er ikke knyttet til en organisasjon, er deaktivert, eller har ikke tilgang til nettsiden.
          Be admin om tilgang.
          <Group mt="md"><Button variant="default" onClick={() => supabase.auth.signOut()}>Logg ut</Button></Group>
        </Alert>
      </Center>
    );
  }

  const isActive = (to: string, exact?: boolean) => (exact ? location.pathname === to : location.pathname.startsWith(to));
  const tabs = NAV.filter((n) => !n.adminOnly || isAdmin);
  const dark = style === 'kompakt';
  const headerBg = dark ? 'var(--mantine-color-dark-8)' : 'var(--mantine-color-body)';

  return (
    <AppShell header={{ height: 56 }} navbar={{ width: dark ? 270 : 290, breakpoint: 'sm', collapsed: { mobile: !opened } }} padding={dark ? 'sm' : 'lg'}
      styles={{
        main: { background: dark ? 'var(--mantine-color-body)' : 'var(--mantine-color-gray-0)' },
        header: { background: headerBg, borderBottom: dark ? 'none' : undefined },
        navbar: { background: dark ? 'var(--mantine-color-gray-0)' : 'var(--mantine-color-body)' },
      }}>
      <AppShell.Header>
        <Group h="100%" px="md" gap="md" wrap="nowrap">
          <Burger opened={opened} onClick={toggle} hiddenFrom="sm" size="sm" color={dark ? 'white' : undefined} aria-label="Vis kundeliste" />
          <Title order={4} c={dark ? 'white' : 'brand.8'} style={{ whiteSpace: 'nowrap', letterSpacing: -0.3 }}>Internkontroll</Title>
          <ScrollArea type="never" style={{ flex: 1 }}>
            <Group gap={dark ? 0 : 2} wrap="nowrap" h={56}>
              {tabs.map((n) => {
                const active = isActive(n.to, n.exact);
                return (
                  <UnstyledButton key={n.to} component={Link} to={n.to} px={dark ? 'sm' : 12}
                    style={dark ? {
                      height: 56, display: 'flex', alignItems: 'center', gap: 6, whiteSpace: 'nowrap', fontSize: 14,
                      color: active ? 'white' : 'rgba(255,255,255,.7)', fontWeight: active ? 600 : 500,
                      borderBottom: `3px solid ${active ? 'var(--mantine-primary-color-4)' : 'transparent'}`,
                    } : {
                      height: 36, display: 'flex', alignItems: 'center', gap: 6, whiteSpace: 'nowrap', fontSize: 14, borderRadius: 999,
                      background: active ? 'var(--mantine-primary-color-light)' : 'transparent',
                      color: active ? 'var(--mantine-primary-color-light-color)' : 'var(--mantine-color-dimmed)', fontWeight: active ? 600 : 500,
                    }}>
                    <n.icon size={17} />{n.label}
                  </UnstyledButton>
                );
              })}
            </Group>
          </ScrollArea>
          <Group gap="sm" wrap="nowrap">
            <SearchButton dark={dark} />
            <ActionIcon variant={dark ? 'subtle' : 'default'} color={dark ? 'gray' : undefined} hiddenFrom="sm" onClick={() => spotlight.open()} aria-label="Søk">
              <IconSearch size={18} color={dark ? 'white' : undefined} />
            </ActionIcon>
            <NewMenu />
            <UserMenu dark={dark} />
          </Group>
        </Group>
      </AppShell.Header>
      <QuickSearch />
      <AppShell.Navbar p="sm">
        <ClientTree onNavigate={close} />
      </AppShell.Navbar>
      <AppShell.Main>
        <Routes>
          <Route path="/" element={<DashboardPage />} />
          <Route path="/avvik" element={<DeviationsPage />} />
          <Route path="/avvik/:id" element={<DeviationDetailPage />} />
          <Route path="/ordre" element={<OrdersPage />} />
          <Route path="/ordre/:id" element={<OrderDetailPage />} />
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
