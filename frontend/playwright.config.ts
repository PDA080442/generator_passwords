import { defineConfig, devices } from '@playwright/test';

/**
 * E2E против собранного фронта: `npm run build:e2e` (аналитика включена на тестовый приёмник),
 * затем `scripts/serve-dist.mjs` — те же правила маршрутов, 404 и CSP, что в прод-конфиге Caddy.
 * Матрица браузеров — ДТ-14 (расширяется в Э9).
 *
 * Прогон против развёрнутого стенда (runbook «Выкатка», шаг smoke): PLAYWRIGHT_BASE_URL=https://<стенд>,
 * для basic auth стенда — PW_HTTP_USER / PW_HTTP_PASSWORD. Локальный сервер тогда не поднимается,
 * тесты приёмника аналитики пропускаются (на стенде аналитика выключена до О-04).
 */
const remote = process.env.PLAYWRIGHT_BASE_URL;
const httpCredentials =
  process.env.PW_HTTP_USER && process.env.PW_HTTP_PASSWORD
    ? { username: process.env.PW_HTTP_USER, password: process.env.PW_HTTP_PASSWORD }
    : undefined;

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: {
    baseURL: remote ?? 'http://localhost:4173',
    trace: 'retain-on-failure',
    ...(httpCredentials ? { httpCredentials } : {}),
  },
  projects: [
    {
      name: 'chromium',
      // PW_CHANNEL=chrome — использовать установленный Google Chrome вместо скачанного Chromium.
      use: {
        ...devices['Desktop Chrome'],
        ...(process.env.PW_CHANNEL ? { channel: process.env.PW_CHANNEL } : {}),
        // WebGL в headless без GPU — программный SwiftShader (сцена Three.js, ФТ-16).
        launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] },
      },
    },
    // Матрица ДТ-14 (Э9): Firefox и WebKit (движок Safari) — по PW_BROWSERS=chromium,firefox,webkit.
    // Это не замена настоящим Safari/iOS и Firefox на устройствах (docs/qa/browsers.md).
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
  ].filter((p) => (process.env.PW_BROWSERS ?? 'chromium').split(',').includes(p.name)),
  ...(remote
    ? {}
    : {
        webServer: {
          command: 'npm run preview',
          url: 'http://localhost:4173',
          reuseExistingServer: !process.env.CI,
          timeout: 60_000,
        },
      }),
});
