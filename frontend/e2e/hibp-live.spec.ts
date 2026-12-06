import { createHash } from 'node:crypto';
import { expect, test } from './fixtures/network-invariant';

/**
 * Э9: живой CORS-запрос к Pwned Passwords из движков Chromium/Firefox/WebKit (Playwright).
 * Только по флагу `GP_LIVE_HIBP=1` — CI и обычный прогон сеть наружу не трогают. Уходит лишь
 * 5-символьный префикс SHA-1 заведомо скомпрометированного пароля; сетевой инвариант проверяет,
 * что сам пароль и остаток хэша не покинули страницу. Это движки, не настоящие Safari/Firefox на
 * устройствах — см. docs/qa/browsers.md.
 */
test.skip(!process.env.GP_LIVE_HIBP, 'live HIBP only with GP_LIVE_HIBP=1');

test('HIBP live: CORS response is readable and the count is shown', async ({ page, network }) => {
  const pw = 'password';
  const sha = createHash('sha1').update(pw).digest('hex').toUpperCase();
  network.secrets.add(sha.slice(5));
  const statuses: number[] = [];
  page.on('response', (r) => {
    if (r.url().startsWith('https://api.pwnedpasswords.com/')) statuses.push(r.status());
  });
  await page.goto('/check');
  await page.getByLabel('Пароль для проверки').fill(pw);
  await page.getByRole('button', { name: 'Проверить в утечках' }).click();
  await expect(page.getByTestId('hibp-status')).toContainText(/\d[\d\s ]{3,}/, {
    timeout: 20_000,
  });
  expect(statuses).toEqual([200]);
});
