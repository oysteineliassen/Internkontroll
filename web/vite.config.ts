import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// base: GitHub Pages serverer siden under /<repo>/. Lokalt brukes "/".
export default defineConfig({
  plugins: [react()],
  base: process.env.WEB_BASE ?? '/',
});
