import { ActionIcon, Alert, AppShell, Box, Burger, Button, Center, Group, Loader, ScrollArea, Title, Tooltip } from '@mantine/core';
import { spotlight } from '@mantine/spotlight';
import { NewMenu, QuickSearch, SearchButton, UserMenu } from './components/TopBar';
import { useDisclosure } from '@mantine/hooks';
import { IconLayoutSidebarLeftCollapse, IconLayoutSidebarLeftExpand, IconSearch } from '@tabler/icons-react';
import { useState } from 'react';
import { DesktopUpdateBanner } from './mobile/Update';
import { AdminMenu, BRAND, NavTab, ScopeBar, useNavCounts } from './components/Nav';
import { Link, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { ClientTree } from './components/ClientTree';
import { useAuth } from './lib/auth';
import { SCOPED_PATHS } from './lib/scope';
import { supabase } from './lib/supabase';
import { DashboardPage } from './pages/Dashboard';
import { DeviationDetailPage } from './pages/DeviationDetail';
import { CertificatesPage } from './pages/Certificates';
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
import { PageErrorBoundary } from './components/ErrorBoundary';
import { OrderDetailPage, OrdersPage } from './pages/Orders';
import { BankPage } from './pages/Bank';
import { LuminairesPage } from './pages/Luminaires';
import { DocumentsPage } from './pages/Documents';
import { ImportPage } from './pages/Import';
import { YearReportPage } from './pages/YearReport';

const NAV = [
  { to: '/', label: 'Oversikt', exact: true, count: null },
  { to: '/kontroller', label: 'Kontroller', count: 'kontroller' },
  { to: '/avvik', label: 'Avvik', count: 'avvik' },
  { to: '/ordre', label: 'Ordre', count: 'ordre' },
  { to: '/dokumenter', label: 'Dokumenter', count: null },
] as const;

export function App() {
  const { session, profile, loading, isAdmin } = useAuth();

  if (loading) return <Center h="100vh"><Loader /></Center>;
  if (!session) return <LoginPage />;

  if (!profile || !profile.org_id || !['admin', 'tekniker', 'forvalter'].includes(profile.role) || !profile.active) {
    return (
      <Center h="100vh" p="md">
        <Alert color="orange" title="Ingen tilgang" maw={480}>
          {profile?.role === 'utbedrer' ? 'Som utbedrer bruker du appen på telefonen: der ser du ordrene dine og kan lukke avvik. ' : null}
          Brukeren din er ikke knyttet til en organisasjon, er deaktivert, eller har ikke tilgang til nettsiden.
          Be admin om tilgang.
          <Group mt="md"><Button variant="default" onClick={() => supabase.auth.signOut({ scope: 'local' })}>Logg ut</Button></Group>
        </Alert>
      </Center>
    );
  }

  return <Shell isAdmin={isAdmin} />;
}

/** Innlogget: toppmeny, kundetre og sider. (Egen komponent så spørringene først kjøres etter innlogging.) */
function Shell({ isAdmin }: { isAdmin: boolean }) {
  const forvalter = useAuth().profile?.role === 'forvalter';
  const [opened, { toggle, close }] = useDisclosure();
  // Kundetreet kan skjules på PC for mer plass (huskes i nettleseren)
  const [treeHidden, setTreeHidden] = useState(() => { try { return localStorage.getItem('ik.tree.hidden') === '1'; } catch { return false; } });
  const toggleTree = () => setTreeHidden((h) => { try { localStorage.setItem('ik.tree.hidden', h ? '0' : '1'); } catch { /* privat modus */ } return !h; });
  const location = useLocation();
  const counts = useNavCounts();
  const isActive = (to: string, exact?: boolean) => (exact ? location.pathname === to : location.pathname.startsWith(to));

  return (
    <AppShell header={{ height: { base: 100, sm: 56 } }} navbar={{ width: 270, breakpoint: 'sm', collapsed: { mobile: !opened, desktop: treeHidden } }} padding="lg"
      styles={{
        main: { background: 'var(--ik-page)' },
        header: { background: BRAND.navy, borderBottom: 'none' },
        navbar: { background: 'var(--mantine-color-body)' },
      }}>
      <AppShell.Header>
        <Group h={56} px={{ base: 'xs', sm: 'md' }} gap="sm" wrap="nowrap">
          <Burger opened={opened} onClick={toggle} hiddenFrom="sm" size="sm" color="white" aria-label="Vis kundeliste" />
          <Tooltip label={treeHidden ? 'Vis kundetreet' : 'Skjul kundetreet'}>
            <ActionIcon variant="subtle" color="gray" size="lg" visibleFrom="sm" onClick={toggleTree} aria-label={treeHidden ? 'Vis kundetreet' : 'Skjul kundetreet'}>
              {treeHidden ? <IconLayoutSidebarLeftExpand size={20} color="white" /> : <IconLayoutSidebarLeftCollapse size={20} color="white" />}
            </ActionIcon>
          </Tooltip>
          <Link to="/" style={{ textDecoration: 'none', display: 'flex', alignItems: 'center', gap: 8 }}>
            <img src={`${import.meta.env.BASE_URL}logo-q.png`} alt="" width={26} height={26} style={{ borderRadius: 4, display: 'block' }} />
            <Title order={4} c="white" fz={{ base: 16, sm: 18 }} style={{ whiteSpace: 'nowrap', letterSpacing: -0.3 }}>Internkontroll</Title>
          </Link>
          <ScrollArea type="never" style={{ flex: 1 }} visibleFrom="sm">
            <Group gap={2} wrap="nowrap" h={56}>
              {NAV.map((n) => (
                <NavTab key={n.to} to={n.to} label={n.label} active={isActive(n.to, 'exact' in n ? n.exact : false)}
                  count={n.count ? counts[n.count] : undefined} />
              ))}
            </Group>
          </ScrollArea>
          <Box hiddenFrom="sm" style={{ flex: 1 }} />
          <Group gap={6} wrap="nowrap">
            <SearchButton />
            <ActionIcon variant="subtle" color="gray" hiddenFrom="sm" onClick={() => spotlight.open()} aria-label="Søk">
              <IconSearch size={18} color="white" />
            </ActionIcon>
            <NewMenu />
            <AdminMenu isAdmin={isAdmin} />
            <UserMenu />
          </Group>
        </Group>
        <ScrollArea type="never" hiddenFrom="sm" style={{ borderTop: '1px solid rgba(255,255,255,0.08)' }}>
          <Group gap={0} wrap="nowrap" h={44} px="xs">
              {NAV.map((n) => (
                <NavTab key={n.to} to={n.to} label={n.label} active={isActive(n.to, 'exact' in n ? n.exact : false)}
                  count={n.count ? counts[n.count] : undefined} h={44} />
              ))}
          </Group>
        </ScrollArea>
      </AppShell.Header>
      <QuickSearch />
      <DesktopUpdateBanner />
      <AppShell.Navbar p="sm">
        <ClientTree onNavigate={close} />
      </AppShell.Navbar>
      <AppShell.Main>
        {SCOPED_PATHS.includes(location.pathname) && location.pathname !== '/' && <ScopeBar />}
        <PageErrorBoundary key={location.pathname}>
        <Routes>
          <Route path="/" element={<DashboardPage />} />
          <Route path="/avvik" element={<DeviationsPage />} />
          <Route path="/avvik/:id" element={<DeviationDetailPage />} />
          <Route path="/ordre" element={<OrdersPage />} />
          <Route path="/dokumenter" element={<DocumentsPage />} />
          <Route path="/ordre/:id" element={<OrderDetailPage />} />
          <Route path="/kunder" element={<CustomersPage />} />
          <Route path="/kunder/:id" element={<CustomerPage />} />
          <Route path="/bygg/:id" element={<BuildingPage />} />
          <Route path="/anlegg/:id" element={<InstallationPage />} />
          <Route path="/kontroller" element={<InspectionsPage />} />
          <Route path="/kontroller/:id" element={<InspectionPage />} />
          <Route path="/arshjul" element={<SchedulePage />} />
          <Route path="/maler" element={<TemplatesPage />} />
          <Route path="/bank" element={<BankPage />} />
          <Route path="/armaturer" element={<LuminairesPage />} />
          <Route path="/maler/vedlegg/:id" element={<FormTemplateDetailPage />} />
          <Route path="/maler/:id" element={<TemplateDetailPage />} />
          <Route path="/sertifikater" element={forvalter ? <Navigate to="/" /> : <CertificatesPage />} />
          <Route path="/arsrapport" element={forvalter ? <Navigate to="/" /> : <YearReportPage />} />
          <Route path="/brukere" element={isAdmin ? <UsersPage /> : <Navigate to="/" />} />
          <Route path="/firma" element={isAdmin ? <CompanyPage /> : <Navigate to="/" />} />
          <Route path="/import" element={isAdmin ? <ImportPage /> : <Navigate to="/" />} />
          <Route path="*" element={<Navigate to="/" />} />
        </Routes>
        </PageErrorBoundary>
      </AppShell.Main>
    </AppShell>
  );
}
