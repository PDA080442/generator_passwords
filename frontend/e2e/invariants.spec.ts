import { expect, test } from './fixtures/network-invariant';
import { allowClipboard } from './fixtures/clipboard';

/**
 * Э9.4: повторная проверка ИНВ (docs/qa/invariants.md).
 * ИНВ-04 — секреты не попадают в хранилища, cookie, URL, заголовок вкладки, консоль.
 * ИНВ-09/14, ПР-15.6 — CSP блокирует любой внешний хост, кроме Pwned Passwords.
 */
test.beforeEach(async ({ page }) => {
  await page.route('**/api/v1/site-rules/', (r) => r.fulfill({ json: [] }));
});

test('ИНВ-04: secrets never land in storage, cookies, URL, title or console', async ({
  page,
  context,
  browserName,
  network,
}) => {
  await allowClipboard(context, browserName);
  const consoleText: string[] = [];
  page.on('console', (m) => consoleText.push(m.text()));
  const secrets: string[] = [];
  const keep = (s: string) => {
    if (s) {
      secrets.push(s);
      network.secrets.add(s);
    }
  };
  await page.route('**/api/v1/secure-links/', (r) =>
    r.fulfill({ status: 201, json: { id: 'inv-1', expires_at: '2030-01-01T00:00:00Z' } }),
  );
  await page.route('https://api.pwnedpasswords.com/range/*', (r) =>
    r.fulfill({ body: '0000000000000000000000000000000000A:0\r\n', contentType: 'text/plain' }),
  );

  const scan = async (where: string) => {
    const state = await page.evaluate(async () => {
      const dump = (s: Storage) => Object.keys(s).map((k) => `${k}=${s.getItem(k)}`);
      const dbs = (await indexedDB.databases?.())?.map((d) => d.name ?? '') ?? [];
      return {
        local: dump(localStorage).join('\n'),
        session: dump(sessionStorage).join('\n'),
        cookie: document.cookie,
        title: document.title,
        href: location.href,
        dbs: dbs.join(','),
      };
    });
    const cookies = (await context.cookies()).map((c) => `${c.name}=${c.value}`).join(';');
    for (const s of secrets) {
      for (const [k, v] of Object.entries({ ...state, cookies, console: consoleText.join('\n') }))
        expect(v.includes(s), `${where}: secret in ${k}`).toBe(false);
    }
  };

  for (const route of ['/', '/passphrase', '/pin', '/template']) {
    await page.goto(route);
    await expect(page.locator('html')).toHaveAttribute('data-hydrated', '1');
    const result = page.getByTestId('result');
    await expect(result).not.toBeEmpty();
    keep((await result.textContent()) ?? '');
    await page.getByRole('button', { name: 'Скопировать' }).first().click();
    await scan(route);
  }

  await page.goto('/check');
  await expect(page.locator('html')).toHaveAttribute('data-hydrated', '1');
  keep('Inv04-check-Secret!');
  await page.getByLabel('Пароль для проверки').fill('Inv04-check-Secret!');
  await page.getByRole('button', { name: 'Проверить в утечках' }).click();
  await expect(page.getByTestId('hibp-status')).toBeVisible();
  await scan('/check');

  await page.goto('/share');
  await expect(page.locator('html')).toHaveAttribute('data-hydrated', '1');
  keep('Inv04-share-Secret');
  await page.getByLabel('Секрет').fill('Inv04-share-Secret');
  await page.getByRole('button', { name: 'Зашифровать и создать' }).click();
  const link = await page.getByTestId('share-link').inputValue();
  keep(/#k=([A-Za-z0-9_-]{43})/.exec(link)?.[1] ?? '');
  await scan('/share');

  await page.goto('/wifi');
  await expect(page.locator('html')).toHaveAttribute('data-hydrated', '1');
  await page.getByLabel('Имя сети (SSID)').fill('Inv04Net');
  await page.getByRole('button', { name: 'Сгенерировать' }).click();
  keep(await page.getByLabel('Пароль', { exact: true }).inputValue());
  await scan('/wifi');
  expect(secrets.length).toBeGreaterThanOrEqual(8);
});

test('ПР-15.6: CSP blocks other external hosts for fetch, script, image, font, frame', async ({
  page,
}) => {
  // Chromium отдаёт событие `request` и для заблокированных CSP запросов, поэтому считаем
  // фактически отправленные: дошедшие до перехвата сети и завершённые без ошибки.
  const external: string[] = [];
  page.on('requestfinished', (r) => {
    if (new URL(r.url()).hostname.endsWith('example.org')) external.push(r.url());
  });
  const routed: string[] = [];
  await page.route('https://*.example.org/**', (r) => {
    routed.push(r.request().url());
    return r.fulfill({ body: 'x' });
  });
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-hydrated', '1');
  const outcome = await page.evaluate(async () => {
    const violations: string[] = [];
    document.addEventListener('securitypolicyviolation', (e) =>
      violations.push(e.effectiveDirective),
    );
    let fetchBlocked = false;
    try {
      await fetch('https://api.example.org/x');
    } catch {
      fetchBlocked = true;
    }
    const s = document.createElement('script');
    s.src = 'https://cdn.example.org/x.js';
    document.head.append(s);
    const img = new Image();
    img.src = 'https://img.example.org/p.gif';
    document.body.append(img);
    const f = document.createElement('iframe');
    f.src = 'https://frame.example.org/';
    document.body.append(f);
    const font = new FontFace('X', 'url(https://font.example.org/x.woff2)');
    await font.load().catch(() => undefined);
    await new Promise((r) => setTimeout(r, 500));
    return { fetchBlocked, violations: [...new Set(violations)].sort() };
  });
  expect(outcome.fetchBlocked).toBe(true);
  for (const d of ['connect-src', 'script-src-elem', 'img-src', 'font-src'])
    expect(outcome.violations).toContain(d);
  expect(
    outcome.violations.some((d) => d === 'frame-src' || d === 'child-src' || d === 'default-src'),
  ).toBe(true);
  expect(external).toEqual([]);
  expect(routed).toEqual([]);
});
