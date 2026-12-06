import { expect, test } from './fixtures/network-invariant';

const PATHS = [
  '/',
  '/passphrase',
  '/pin',
  '/template',
  '/check',
  '/wifi',
  '/share',
  '/site-rules',
  '/how-it-works',
  '/dictionaries',
  '/privacy',
  '/licenses',
  '/en/',
  '/en/share',
  '/s/test-id',
];

test.beforeEach(async ({ page }) => {
  // Детерминированный API без бэкенда: пустой каталог, ссылка не найдена.
  await page.route('**/api/v1/site-rules/', (r) => r.fulfill({ json: [] }));
  await page.route('**/api/v1/secure-links/**', (r) =>
    r.fulfill({ status: 404, json: { code: 'not_found_or_expired' } }),
  );
});

for (const path of PATHS) {
  test(`page ${path} renders and respects the network invariant`, async ({ page, network }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    page.on('console', (m) => {
      if (m.type() === 'error' && /Content Security Policy/i.test(m.text())) errors.push(m.text());
    });
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    const result = page.getByTestId('result');
    if (await result.count()) {
      await expect(result).not.toBeEmpty();
      network.secrets.add((await result.textContent()) ?? '');
    }
    expect(errors).toEqual([]);
  });
}

test('unknown route shows 404 page', async ({ page, network }) => {
  void network;
  await page.goto('/definitely-not-a-page');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/не найдена/);
});

test('one-time link page is noindex and strips the key fragment', async ({ page, network }) => {
  const key = 'A'.repeat(43);
  network.secrets.add(key);
  await page.goto(`/s/test-id#k=${key}`);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex');
  expect(page.url()).not.toContain('#');
  await expect(page.getByText('Ссылка не найдена или срок истёк.')).toBeVisible();
});
