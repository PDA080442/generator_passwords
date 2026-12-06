/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  build: {
    target: 'es2022',
    sourcemap: false,
    // Ни одного inline-скрипта: совместимо со строгой CSP (НФТ-БЕЗ-03).
    modulePreload: { polyfill: false },
    assetsInlineLimit: 0,
    // Сцена Three.js (~135 КБ gzip) — отдельный ленивый чанк после интерактивности (ФТ-16.5).
    chunkSizeWarningLimit: 600,
  },
  server: {
    port: 5173,
    strictPort: true,
    allowedHosts: process.env.VITE_ALLOWED_HOSTS?.split(',') ?? [],
    // Dev: /api проксируется на Django — тот же origin, CORS не нужен (ДТ-16).
    proxy: { '/api': { target: process.env.VITE_API_PROXY ?? 'http://127.0.0.1:8000' } },
  },
  // E2E проверяет сборку под той же строгой CSP, что и прод (НФТ-БЕЗ-03, deploy/Caddyfile.prod.template).
  preview: {
    headers: {
      'Content-Security-Policy':
        "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self' https://api.pwnedpasswords.com; worker-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'",
      'Referrer-Policy': 'no-referrer',
    },
  },
  test: {
    environment: 'jsdom',
    include: ['test/**/*.test.{ts,tsx}'],
    setupFiles: ['test/setup.ts'],
  },
});
