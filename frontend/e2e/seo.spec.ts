import { expect, test } from './fixtures/network-invariant';

/**
 * Э7: пререндер и SEO на уровне HTTP (ПР-25.1–25.5). Сервер E2E (`scripts/serve-dist.mjs`)
 * повторяет правила прод-конфига: явный список маршрутов, 404 со статусом, оболочка `/s/:id`.
 */
const PAGES = ['/', '/passphrase', '/check', '/how-it-works', '/en/', '/en/privacy'];

for (const path of PAGES) {
  test(`ПР-25.1: ${path} is complete HTML without JS`, async ({ request }) => {
    const res = await request.get(path);
    expect(res.status()).toBe(200);
    const html = await res.text();
    expect(html.match(/<h1[\s>]/g)).toHaveLength(1);
    expect(html).toContain('rel="canonical"');
    expect(html).toContain('hreflang="x-default"');
    expect(html).toContain('property="og:image"');
    expect(html).not.toContain('noindex');
    // ИНВ-16: в статике нет сгенерированного значения и ключей.
    expect(html).not.toContain('data-testid="result"');
    expect(html).not.toContain('#k=');
    // Без inline-скриптов: только внешние файлы своего origin и данные JSON-LD.
    for (const tag of html.match(/<script[^>]*>/g) ?? []) {
      expect(tag).toMatch(/\ssrc="\/[^/]|type="application\/ld\+json"/);
    }
  });
}

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });
  test('ПР-25.1: landing text and navigation are readable', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Проверка' }).first()).toBeVisible();
    expect(((await page.locator('main').textContent()) ?? '').length).toBeGreaterThan(400);
  });
});

test('ПР-25.4: unknown routes answer HTTP 404 with a noindex page', async ({ request }) => {
  for (const [path, lang] of [
    ['/definitely-not-a-page', 'ru'],
    ['/en/nope', 'en'],
    ['/passphrase/extra', 'ru'],
  ] as const) {
    const res = await request.get(path);
    expect(res.status(), path).toBe(404);
    const html = await res.text();
    expect(html).toContain(`lang="${lang}"`);
    expect(html).toContain('noindex');
    expect(html).not.toContain('rel="canonical"');
  }
});

test('ПР-25.3: one-time link routes are an empty noindex shell', async ({ request }) => {
  for (const path of ['/s/abc', '/en/s/abc']) {
    const res = await request.get(path);
    expect(res.status()).toBe(200);
    expect(res.headers()['x-robots-tag']).toContain('noindex');
    const html = await res.text();
    expect(html).toMatch(/<div id="root"><\/div>/);
    expect(html).not.toContain('rel="canonical"');
  }
});

test('ПР-25.2: robots.txt and sitemap.xml', async ({ request }) => {
  const robots = await (await request.get('/robots.txt')).text();
  expect(robots).toContain('Disallow: /s/');
  expect(robots).toContain('Disallow: /en/s/');
  expect(robots).toMatch(/Sitemap: \S+\/sitemap\.xml/);
  const sitemap = await (await request.get('/sitemap.xml')).text();
  expect(sitemap.match(/<loc>/g)).toHaveLength(24);
  expect(sitemap).not.toContain('/s/');
  expect(sitemap).toContain('hreflang="en"');
});

test('hydration of prerendered pages does not fall back to client render', async ({
  page,
  network,
  request,
}) => {
  await page.route('**/api/v1/site-rules/', (r) => r.fulfill({ json: [] }));
  const problems: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error') problems.push(m.text());
  });
  for (const path of ['/', '/passphrase', '/pin', '/template', '/check', '/wifi', '/en/']) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    const result = page.getByTestId('result');
    if (await result.count()) {
      await expect(result).not.toBeEmpty();
      network.secrets.add((await result.textContent()) ?? '');
    }
    expect(await page.locator('html').getAttribute('data-hydration-recovered'), path).toBeNull();
    // Заголовок из пререндера и из клиента совпадает (одна функция pageTitle).
    const staticTitle = /<title>([^<]*)<\/title>/.exec(await (await request.get(path)).text())?.[1];
    expect(await page.title()).toBe(staticTitle?.replace(/&amp;/g, '&'));
  }
  expect(problems).toEqual([]);
});

test('Э9: a slow page chunk does not blank the prerendered page (CLS, НФТ-ПР-02)', async ({
  page,
}) => {
  await page.route('**/api/v1/site-rules/', (r) => r.fulfill({ json: [] }));
  // Чанк страницы приходит с задержкой, а пользователь уже видит пререндер.
  await page.route(/\/assets\/(PasswordPage|PassphrasePage)-[^/]+\.js$/, async (route) => {
    await new Promise((r) => setTimeout(r, 1200));
    await route.continue();
  });
  // Регрессия Э9: граница Suspense получала обновление до гидратации, и React заменял HTML
  // пустым fallback — карточки исчезали и появлялись снова (CLS ≈ 0,6 в Lighthouse).
  await page.addInitScript(() => {
    const w = window as unknown as { __removed: number };
    w.__removed = 0;
    document.addEventListener('DOMContentLoaded', () => {
      const root = document.getElementById('root');
      if (!root) return;
      new MutationObserver((records) => {
        for (const r of records)
          for (const n of r.removedNodes)
            if (
              n instanceof Element &&
              (n.matches('.card.result') || n.querySelector('.card.result'))
            )
              w.__removed++;
      }).observe(root, { subtree: true, childList: true });
    });
  });
  for (const path of ['/', '/passphrase']) {
    await page.goto(path);
    await expect(page.getByTestId('page-guide')).toBeVisible();
    await expect(page.getByTestId('result')).not.toBeEmpty({ timeout: 10_000 });
    const removed = await page.evaluate(
      () => (window as unknown as { __removed: number }).__removed,
    );
    expect(removed, path).toBe(0);
    expect(await page.locator('html').getAttribute('data-hydration-recovered'), path).toBeNull();
  }
});
