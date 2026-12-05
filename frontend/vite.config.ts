/// <reference types="vitest/config" />
import { defineConfig, loadEnv } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  // Where the FastAPI backend runs during local development. The dev server
  // proxies /ws (and /healthz) there, so the browser always talks same-origin.
  const backend = env.VITE_BACKEND_ORIGIN || 'http://localhost:8000';

  return {
    plugins: [tailwindcss(), svelte()],
    server: {
      host: true, // expose on the LAN so phones can join during dev
      port: 5173,
      proxy: {
        '/ws': { target: backend, ws: true, changeOrigin: true },
        '/healthz': { target: backend, changeOrigin: true },
      },
    },
    test: {
      environment: 'node',
      include: ['src/**/*.test.ts'],
    },
  };
});
