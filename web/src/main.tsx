import '@mantine/core/styles.css';
import '@mantine/dates/styles.css';
import '@mantine/notifications/styles.css';
import '@fontsource-variable/inter';
import '@mantine/spotlight/styles.css';
import { MantineProvider } from '@mantine/core';
import { DatesProvider } from '@mantine/dates';
import { ModalsProvider } from '@mantine/modals';
import { Notifications } from '@mantine/notifications';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import dayjs from 'dayjs';
import 'dayjs/locale/nb';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { HashRouter } from 'react-router-dom';
import { App } from './App';
import { AuthProvider } from './lib/auth';
import { ScopeProvider } from './lib/scope';
import { isPasswordLink, passwordLinkError } from './lib/passwordEmail';
import { SetPasswordPage } from './pages/SetPassword';
import './index.css';
import { UiProvider } from './lib/theme';
import { useEffect, useState } from 'react';
import { registerSW } from 'virtual:pwa-register';
import { MobileApp } from './mobile/MobileApp';
import { announceUpdate } from './mobile/Update';

// Service worker (PWA): appen virker uten nett. Ny versjon → «Oppdater» i mobilappen.
const updateSW = registerSW({
  onNeedRefresh: () => announceUpdate(updateSW),
  // Se etter ny versjon hver time (nettsiden står ofte åpen hele dagen)
  onRegisteredSW: (_url, reg) => { if (reg) setInterval(() => { void reg.update(); }, 60 * 60 * 1000); },
});

const isMobileHash = () => window.location.hash.startsWith('#/m');

/** Mobilappen (#/m) virker uten nett og har egen innlogging; resten er nettsiden. */
function Root({ desktop }: { desktop: React.ReactNode }) {
  const [mobile, setMobile] = useState(isMobileHash());
  useEffect(() => {
    const on = () => setMobile(isMobileHash());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return mobile ? <HashRouter><MobileApp /></HashRouter> : <>{desktop}</>;
}

dayjs.locale('nb');

// Passordlenke fra e-post: håndteres før ruteren, som ellers ville tolket #access_token=… som en rute.
const linkError = passwordLinkError();
const passwordMode = isPasswordLink() || linkError != null;



const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 30_000, refetchOnWindowFocus: true, retry: 1 } },
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <UiProvider render={(theme) => (
    <MantineProvider theme={theme} defaultColorScheme="light">
      <DatesProvider settings={{ locale: 'nb', firstDayOfWeek: 1 }}>
        <ModalsProvider>
          <Notifications position="top-right" />
          <QueryClientProvider client={queryClient}>
            {passwordMode ? <SetPasswordPage initialError={linkError} /> : <Root desktop={<AuthProvider>
              <ScopeProvider>
                {/* HashRouter: fungerer på GitHub Pages uten serveroppsett */}
                <HashRouter>
                  <App />
                </HashRouter>
              </ScopeProvider>
            </AuthProvider>} />}
          </QueryClientProvider>
        </ModalsProvider>
      </DatesProvider>
    </MantineProvider>
    )} />
  </StrictMode>,
);
