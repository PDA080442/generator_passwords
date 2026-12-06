import { expect, test } from './fixtures/network-invariant';
import { allowClipboard } from './fixtures/clipboard';

// Приёмник аналитики есть только у локальной сборки build:e2e; на стенде аналитика выключена (О-04).
test.skip(
  !!process.env.PLAYWRIGHT_BASE_URL,
  'analytics receiver exists only in the local e2e build',
);

/**
 * ФТ-26 / ПР-26.1–26.2: аналитика в E2E-сборке включена (`build:e2e`, приёмник `/stats/api/event`).
 * Фикстура проверяет каждый запрос к приёмнику по allowlist; здесь — что события вообще идут
 * по сценариям и не содержат значений (пароль, ключ ссылки, путь `/s/<id>`).
 */
test.beforeEach(async ({ page }) => {
  await page.route('**/api/v1/site-rules/', (r) => r.fulfill({ json: [] }));
  await page.route('**/api/v1/secure-links/**', (r) =>
    r.fulfill({ status: 404, json: { code: 'not_found_or_expired' } }),
  );
});

test('ПР-26.1: generator flow sends only allowlisted events without values', async ({
  browserName,
  page,
  context,
  network,
}) => {
  await allowClipboard(context, browserName);
  await page.goto('/');
  const result = page.getByTestId('result');
  await expect(result).toBeVisible();
  const first = (await result.textContent()) ?? '';
  network.secrets.add(first);
  await page.getByRole('button', { name: 'Ещё' }).click();
  await expect(result).not.toHaveText(first);
  const second = (await result.textContent()) ?? '';
  network.secrets.add(second);
  await page.getByRole('button', { name: 'Скопировать' }).first().click();
  await expect(page.getByTestId('clip-status')).toHaveAttribute('data-status', 'copied');
  await page.getByLabel('Тема').selectOption('dark');
  await page.getByRole('link', { name: 'English' }).click();
  await expect(page).toHaveURL(/\/en\/?$/);
  await expect
    .poll(() => network.analytics().map((h) => h.name))
    .toEqual(
      expect.arrayContaining(['pageview', 'generate', 'copy', 'theme_changed', 'language_changed']),
    );
  await expect.poll(() => network.analytics().filter((h) => h.name === 'pageview').length).toBe(2);
  const hits = network.analytics();
  expect(hits.find((h) => h.name === 'generate')?.props).toEqual({ mode: 'password' });
  expect(hits.find((h) => h.name === 'theme_changed')?.props).toEqual({ value: 'dark' });
  const views = hits.filter((h) => h.name === 'pageview');
  expect(views.map((h) => new URL(h.url).pathname)).toEqual(['/', '/en/']);
  expect(views.map((h) => h.props.lang)).toEqual(['ru', 'en']);
  for (const h of hits) expect(h.domain).toBe('e2e.invalid');
});

test('ПР-26.2: link page reports the route pattern, never the id or key', async ({
  page,
  network,
}) => {
  const id = 'Zx9-secret-link-id';
  const key = 'B'.repeat(43);
  // id легитимно уходит в навигацию и API ссылки — но не в аналитику; ключ — никуда.
  network.secrets.add(key);
  await page.goto(`/s/${id}?utm=1#k=${key}`);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect.poll(() => network.analytics().length).toBeGreaterThan(0);
  expect(network.analytics().map((h) => new URL(h.url).pathname)).toContain('/s/:id');
  expect(JSON.stringify(network.analytics())).not.toContain(id);
  expect(JSON.stringify(network.analytics())).not.toContain('utm');
});

test('ФТ-26.4: Global Privacy Control / Do Not Track disable analytics', async ({
  page,
  network,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, 'globalPrivacyControl', { get: () => true });
  });
  await page.goto('/');
  await expect(page.getByTestId('result')).toBeVisible();
  await page.getByRole('button', { name: 'Ещё' }).click();
  await page.goto('/check');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page.waitForTimeout(300);
  expect(network.analytics()).toEqual([]);
});

test('ФТ-26.4: Do Not Track disables analytics', async ({ page, network }) => {
  await page.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, 'doNotTrack', { get: () => '1' });
  });
  await page.goto('/');
  await expect(page.getByTestId('result')).toBeVisible();
  await page.waitForTimeout(300);
  expect(network.analytics()).toEqual([]);
});
