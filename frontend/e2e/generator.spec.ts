import { createHash } from 'node:crypto';
import { expect, test } from './fixtures/network-invariant';
import { allowClipboard, readClipboard } from './fixtures/clipboard';

test.beforeEach(async ({ page }) => {
  await page.route('**/api/v1/site-rules/', (r) => r.fulfill({ json: [] }));
});

test('generate, regenerate, copy: values never reach the network', async ({
  browserName,
  page,
  context,
  network,
}) => {
  await allowClipboard(context, browserName);
  await page.goto('/');
  const result = page.getByTestId('result');
  const first = (await result.textContent()) ?? '';
  expect([...first]).toHaveLength(16);
  network.secrets.add(first);
  await page.getByRole('button', { name: 'Ещё' }).click();
  await expect(result).not.toHaveText(first);
  const second = (await result.textContent()) ?? '';
  network.secrets.add(second);
  await page.getByRole('button', { name: 'Скопировать' }).first().click();
  await expect(page.getByTestId('clip-status')).toHaveAttribute('data-status', 'copied');
  expect(await readClipboard(page, browserName)).toBe(second);
  // Пароль не в URL и не в localStorage (ИНВ-02/04).
  expect(page.url()).not.toContain(second);
  const storage = await page.evaluate(() => JSON.stringify({ ...localStorage }));
  expect(storage).not.toContain(second);
  await page.getByRole('spinbutton', { name: 'Длина' }).fill('18');
  const third = (await result.textContent()) ?? '';
  network.secrets.add(third);
  const saved = await page.evaluate(() => localStorage.getItem('pg.settings.v1') ?? '');
  expect(saved).toContain('"length":18');
  expect(saved).not.toContain(third);
});

test('works offline after load (ФТ-01, НФТ)', async ({ page, context, network }) => {
  await page.goto('/');
  const result = page.getByTestId('result');
  // «После загрузки» = после гидратации: пререндер не содержит пароля (ИНВ-16).
  await expect(result).toBeVisible();
  await context.setOffline(true);
  const before = (await result.textContent()) ?? '';
  network.secrets.add(before);
  await page.getByRole('spinbutton', { name: 'Длина' }).fill('24');
  await expect(result).not.toHaveText(before);
  expect([...((await result.textContent()) ?? '')]).toHaveLength(24);
  await context.setOffline(false);
});

test('settings link restores options but not the password', async ({
  browserName,
  page,
  context,
  network,
}) => {
  await allowClipboard(context, browserName);
  await page.goto('/');
  await page.getByRole('spinbutton', { name: 'Длина' }).fill('31');
  const value = (await page.getByTestId('result').textContent()) ?? '';
  network.secrets.add(value);
  await page.getByRole('button', { name: 'Ссылка на настройки' }).click();
  const link = await readClipboard(page, browserName);
  expect(link).toMatch(/#s=v1\./);
  expect(link).not.toContain(value);
  await page.evaluate(() => localStorage.clear());
  await page.goto('about:blank');
  await page.goto(link);
  await expect(page.locator('html')).toHaveAttribute('data-hydrated', '1', { timeout: 15_000 });
  await expect(page.getByRole('spinbutton', { name: 'Длина' })).toHaveValue('31');
  expect(page.url()).not.toContain('#s=');
  await expect(page.getByTestId('result')).not.toHaveText(value);
  // Та же вкладка: вставка ссылки меняет только фрагмент (hashchange).
  await page.getByRole('spinbutton', { name: 'Длина' }).fill('12');
  await page.evaluate((h) => (window.location.hash = h), new URL(link).hash);
  await expect(page.getByRole('spinbutton', { name: 'Длина' })).toHaveValue('31');
  await expect.poll(() => page.url()).not.toContain('#s=');
});

test('pasted site rules are parsed locally', async ({ page, network }) => {
  const text = 'Пароль от 12 до 14 символов, обязательно цифры. Канарейка-7731.';
  network.secrets.add('Канарейка-7731');
  network.secrets.add(encodeURIComponent('Канарейка-7731'));
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-hydrated', '1');
  await page.getByLabel(/Вставьте текст требований/).fill(text);
  await page.getByRole('button', { name: 'Разобрать' }).click();
  await expect(page.getByTestId('rules-unrecognized')).toContainText('Канарейка-7731');
  await page.getByRole('button', { name: 'Применить' }).click();
  await expect(page.getByTestId('rules-applied')).toBeVisible();
  const len = Number(await page.getByRole('spinbutton', { name: 'Длина' }).inputValue());
  expect(len).toBeGreaterThanOrEqual(12);
  expect(len).toBeLessThanOrEqual(14);
  network.secrets.add((await page.getByTestId('result').textContent()) ?? '');
});

test('HIBP: only a 5-char SHA-1 prefix with Add-Padding is sent, on click', async ({
  page,
  network,
}) => {
  const pw = 'correct horse battery staple';
  const sha = createHash('sha1').update(pw).digest('hex').toUpperCase();
  network.secrets.add(pw);
  network.secrets.add(sha.slice(5));
  const seen: { url: string; padding: string | undefined }[] = [];
  await page.route('https://api.pwnedpasswords.com/range/*', async (r) => {
    seen.push({ url: r.request().url(), padding: r.request().headers()['add-padding'] });
    await r.fulfill({
      body: `${sha.slice(5)}:42\r\n0000000000000000000000000000000000A:0\r\n`,
      contentType: 'text/plain',
    });
  });
  await page.goto('/check');
  await page.getByLabel('Пароль для проверки').fill(pw);
  await expect(page.getByTestId('check-result')).toBeVisible();
  expect(seen).toHaveLength(0);
  await page.getByRole('button', { name: 'Проверить в утечках' }).click();
  await expect(page.getByTestId('hibp-status')).toContainText('42');
  expect(seen).toHaveLength(1);
  expect(seen[0]!.url).toMatch(/\/range\/[0-9A-F]{5}$/);
  expect(seen[0]!.url.endsWith(sha.slice(0, 5))).toBe(true);
  expect(seen[0]!.padding).toBe('true');
});

test('one-time link: only ciphertext goes to the API; recipient decrypts', async ({
  page,
  browser,
  network,
}) => {
  const secret = 'Секрет-для-ссылки-9931';
  network.secrets.add(secret);
  let stored: { iv: string; ciphertext: string } | null = null;
  await page.route('**/api/v1/secure-links/', async (r) => {
    const body = r.request().postDataJSON() as Record<string, unknown>;
    expect(Object.keys(body).sort()).toEqual([
      'alg',
      'burn_after_read',
      'ciphertext',
      'iv',
      'ttl_seconds',
      'v',
    ]);
    stored = { iv: String(body.iv), ciphertext: String(body.ciphertext) };
    await r.fulfill({ status: 201, json: { id: 'link-1', expires_at: '2030-01-01T00:00:00Z' } });
  });
  await page.goto('/share');
  await page.getByLabel('Секрет').fill(secret);
  await page.getByRole('button', { name: 'Зашифровать и создать' }).click();
  const link = await page.getByTestId('share-link').inputValue();
  const key = /#k=([A-Za-z0-9_-]{43})$/.exec(link)?.[1] ?? '';
  expect(key).toHaveLength(43);
  network.secrets.add(key);

  const ctx = await browser.newContext();
  const p2 = await ctx.newPage();
  const sent: string[] = [];
  p2.on('request', (r) => sent.push(r.url() + (r.postData() ?? '')));
  await p2.route('**/api/v1/secure-links/link-1/meta/', (r) =>
    r.fulfill({
      json: { status: 'active', expires_at: '2030-01-01T00:00:00Z', burn_after_read: true },
    }),
  );
  await p2.route('**/api/v1/secure-links/link-1/open', (r) =>
    r.fulfill({
      json: {
        v: 1,
        alg: 'A256GCM',
        ...stored!,
        burn_after_read: true,
        expires_at: '2030-01-01T00:00:00Z',
      },
    }),
  );
  await p2.goto(new URL(new URL(link).pathname + new URL(link).hash, page.url()).toString());
  await expect(p2.getByRole('button', { name: 'Открыть секрет' })).toBeVisible();
  expect(p2.url()).not.toContain('#k=');
  await p2.getByRole('button', { name: 'Открыть секрет' }).click();
  await p2.getByRole('button', { name: 'Показать' }).click();
  await expect(p2.getByTestId('opened')).toContainText(secret);
  for (const s of sent) {
    expect(s.includes(key)).toBe(false);
    expect(s.includes(secret)).toBe(false);
  }
  await ctx.close();
});

test('separate key mode: a typo is caught before open is requested', async ({ page, network }) => {
  void network;
  let opened = 0;
  await page.route('**/api/v1/secure-links/x1/meta/', (r) =>
    r.fulfill({
      json: { status: 'active', expires_at: '2030-01-01T00:00:00Z', burn_after_read: true },
    }),
  );
  await page.route('**/api/v1/secure-links/x1/open', (r) => {
    opened += 1;
    return r.fulfill({ status: 410, json: { code: 'already_opened' } });
  });
  await page.goto('/s/x1');
  await page.getByLabel('Ключ, переданный отдельно').fill(`${'A'.repeat(43)}.zzzz`);
  await page.getByRole('button', { name: 'Открыть секрет' }).click();
  await expect(page.getByText(/контрольная сумма/)).toBeVisible();
  expect(opened).toBe(0);
});

test('bulk CSV download has BOM and warns about secrets', async ({ page, network }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Сгенерировать' }).click();
  await expect(page.getByTestId('bulk-preview')).toBeVisible();
  await page.getByRole('radio', { name: 'CSV' }).click();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByTestId('bulk-download').click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^passwords-\d{8}\.csv$/);
  const path = await download.path();
  const { readFileSync } = await import('node:fs');
  const buf = readFileSync(path);
  expect([...buf.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
  const lines = buf.subarray(3).toString('utf8').trim().split('\r\n');
  expect(lines[0]).toBe('password');
  expect(lines).toHaveLength(21);
  for (const l of lines.slice(1)) network.secrets.add(l.replace(/^"|"$/g, ''));
  await expect(page.getByText(/Файл содержит секреты/)).toBeVisible();
});

test('Wi-Fi QR card renders an SVG locally', async ({ page, network }) => {
  await page.goto('/wifi');
  await page.getByLabel('Имя сети (SSID)').fill('Домашняя сеть');
  await page.getByRole('button', { name: 'Сгенерировать' }).click();
  const pw = await page.getByLabel('Пароль', { exact: true }).inputValue();
  expect(pw.length).toBe(20);
  network.secrets.add(pw);
  network.secrets.add('Домашняя сеть');
  await expect(page.getByRole('img', { name: 'QR-код для подключения к сети' })).toBeVisible();
});

test('theme switch persists without flashing to the default', async ({ page }) => {
  await page.goto('/');
  // До гидратации у пререндеренного HTML нет обработчиков (окно — загрузка чанка страницы).
  await expect(page.locator('html')).toHaveAttribute('data-hydrated', '1');
  await page.getByLabel('Тема').selectOption('dark');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});
