import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

// base: GitHub Pages serverer siden under /<repo>/. Lokalt brukes "/".
export default defineConfig({
  plugins: [
    react(),
    // Mobilappen (PWA): installerbar, virker uten nett. Ny versjon lastes ned i bakgrunnen,
    // og brukeren får «Oppdater» i appen (registerType: prompt).
    VitePWA({
      registerType: 'prompt',
      injectRegister: false,
      includeAssets: ['favicon.png', 'apple-touch-icon.png'],
      manifest: {
        name: 'Internkontroll',
        short_name: 'Internkontroll',
        description: 'Kontroller og avvik – virker uten nett',
        lang: 'nb',
        start_url: './#/m',
        scope: './',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#2B2D42',
        theme_color: '#2B2D42',
        icons: [
          { src: 'pwa-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'pwa-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // Hele appen (inkl. PDF-rapportens fonter) caches, så den starter uten nett.
        globPatterns: ['**/*.{js,css,html,png,svg,woff2,ttf}'],
        maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
        navigateFallback: 'index.html',
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  base: process.env.WEB_BASE ?? '/',
});
