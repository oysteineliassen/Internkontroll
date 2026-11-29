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
            {passwordMode ? <SetPasswordPage initialError={linkError} /> : <AuthProvider>
              <ScopeProvider>
                {/* HashRouter: fungerer på GitHub Pages uten serveroppsett */}
                <HashRouter>
                  <App />
                </HashRouter>
              </ScopeProvider>
            </AuthProvider>}
          </QueryClientProvider>
        </ModalsProvider>
      </DatesProvider>
    </MantineProvider>
    )} />
  </StrictMode>,
);
