import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures/base';
import { ROUTE_PATHS } from '../src/routePaths';

/**
 * Э9.3 (ТСТ-09, НФТ-ДС-08): axe на всех пререндеренных маршрутах RU и EN, на оболочке /s/:id и в
 * интерактивных состояниях (результат проверки, созданная ссылка, Wi-Fi QR, массовая генерация) —
 * в обеих темах. Ручная часть (NVDA/VoiceOver) — docs/qa/a11y-manual.md.
 */
async function axe(page: Page): Promise<string[]> {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
    .analyze();
  return results.violations.map(
    (v) =>
      `${v.id}: ${v.help} — ${v.nodes
        .map((n) => n.target.join(' '))
        .slice(0, 3)
        .join(', ')}`,
  );
}

const pages = ROUTE_PATHS.filter((p) => p !== '/s/:id').flatMap((p) => [
  p,
  p === '/' ? '/en/' : `/en${p}`,
]);

for (const scheme of ['light', 'dark'] as const) {
  test.describe(`${scheme}`, () => {
    test.use({ colorScheme: scheme });
    test.beforeEach(async ({ page }) => {
      await page.route('**/api/v1/site-rules/', (r) => r.fulfill({ json: [] }));
    });

    test(`axe: all ${pages.length} prerendered routes`, async ({ page }) => {
      test.setTimeout(120_000);
      const failures: string[] = [];
      for (const path of pages) {
        await page.goto(path);
        await expect(page.locator('html')).toHaveAttribute('data-hydrated', '1');
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        for (const v of await axe(page)) failures.push(`${path} ${v}`);
      }
      expect(failures).toEqual([]);
    });

    test('axe: /s/:id shell (active link, separate-key form) RU and EN', async ({
      page,
      browserName,
    }) => {
      test.skip(browserName === 'firefox', 'Playwright Firefox crashes under axe here (see below)');
      await page.route('**/api/v1/secure-links/a11y/meta/', (r) =>
        r.fulfill({
          json: { status: 'active', expires_at: '2030-01-01T00:00:00Z', burn_after_read: true },
        }),
      );
      for (const path of ['/s/a11y', '/en/s/a11y']) {
        await page.goto(path);
        await expect(page.locator('html')).toHaveAttribute('data-hydrated', '1');
        await expect(
          page.getByRole('button', { name: /Открыть секрет|Open secret/ }),
        ).toBeVisible();
        expect(await axe(page), path).toEqual([]);
      }
    });

    test('axe: interactive states (check + HIBP, created link, Wi-Fi QR, bulk)', async ({
      page,
      browserName,
    }) => {
      // Playwright Firefox 159: вкладка падает, когда axe обходит карточку /check с заполненным
      // полем пароля (минимальный HTML с паролем не падает; без axe тесты Firefox зелёные).
      // Сбой инструмента, а не приложения — но проверить вручную в настоящем Firefox (docs/qa/a11y-manual.md).
      test.skip(browserName === 'firefox', 'Playwright Firefox crashes under axe on filled /check');
      await page.route('https://api.pwnedpasswords.com/range/*', (r) =>
        r.fulfill({ body: '0000000000000000000000000000000000A:0\r\n', contentType: 'text/plain' }),
      );
      await page.route('**/api/v1/secure-links/', (r) =>
        r.fulfill({ status: 201, json: { id: 'a11y-1', expires_at: '2030-01-01T00:00:00Z' } }),
      );
      const failures: string[] = [];
      const run = async (label: string) => {
        for (const v of await axe(page)) failures.push(`${label} ${v}`);
      };

      await page.goto('/check');
      await expect(page.locator('html')).toHaveAttribute('data-hydrated', '1');
      await page.getByLabel('Пароль для проверки').fill('Tr0ub4dor&3-e9-a11y');
      await page.getByRole('button', { name: 'Проверить в утечках' }).click();
      await expect(page.getByTestId('hibp-status')).toBeVisible();
      await run('check');

      await page.goto('/share');
      await expect(page.locator('html')).toHaveAttribute('data-hydrated', '1');
      await page.getByLabel('Секрет').fill('a11y-secret');
      await page.getByRole('button', { name: 'Зашифровать и создать' }).click();
      await expect(page.getByTestId('share-created')).toBeVisible();
      await run('share-created');

      await page.goto('/wifi');
      await expect(page.locator('html')).toHaveAttribute('data-hydrated', '1');
      await page.getByLabel('Имя сети (SSID)').fill('A11y');
      await page.getByRole('button', { name: 'Сгенерировать' }).click();
      await expect(page.getByRole('img', { name: 'QR-код для подключения к сети' })).toBeVisible();
      await run('wifi-qr');

      await page.goto('/');
      await expect(page.locator('html')).toHaveAttribute('data-hydrated', '1');
      await page.getByRole('button', { name: 'Сгенерировать' }).click();
      await expect(page.getByTestId('bulk-preview')).toBeVisible();
      await run('bulk');

      expect(failures).toEqual([]);
    });
  });
}

test('keyboard: every focus stop on / is visible and has a focus indicator', async ({ page }) => {
  await page.route('**/api/v1/site-rules/', (r) => r.fulfill({ json: [] }));
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-hydrated', '1');
  const seen = new Set<string>();
  const problems: string[] = [];
  for (let i = 0; i < 80; i++) {
    await page.keyboard.press('Tab');
    const info = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      if (!el || el === document.body) return null;
      const r = el.getBoundingClientRect();
      const s = getComputedStyle(el);
      const indicator =
        (s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0) || s.boxShadow !== 'none';
      const labelledBy = el
        .getAttribute('aria-labelledby')
        ?.split(/\s+/)
        .map((id) => document.getElementById(id)?.textContent ?? '')
        .join(' ')
        .trim();
      const labels = (el as HTMLInputElement).labels;
      const name =
        el.getAttribute('aria-label') ||
        labelledBy ||
        (labels && labels.length ? labels[0]!.textContent?.trim() : '') ||
        el.getAttribute('title') ||
        el.textContent?.trim().slice(0, 30) ||
        el.getAttribute('name') ||
        el.id;
      return {
        key: `${el.tagName}#${el.id}.${el.className}|${name}`,
        visible: r.width > 0 && r.height > 0,
        indicator,
        name,
      };
    });
    if (!info) break;
    if (seen.has(info.key)) break; // круг замкнулся
    seen.add(info.key);
    if (!info.visible) problems.push(`invisible focus: ${info.key}`);
    if (!info.indicator) problems.push(`no focus indicator: ${info.key}`);
    if (!info.name) problems.push(`no accessible name: ${info.key}`);
  }
  expect(seen.size).toBeGreaterThan(10);
  expect(problems).toEqual([]);
});

test('reduced motion: no running CSS animations or transitions longer than 0.01s', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route('**/api/v1/site-rules/', (r) => r.fulfill({ json: [] }));
  for (const path of ['/', '/passphrase', '/check', '/how-it-works']) {
    await page.goto(path);
    await expect(page.locator('html')).toHaveAttribute('data-hydrated', '1');
    const running = await page.evaluate(() =>
      document
        .getAnimations()
        .filter((a) => a.playState === 'running')
        .map((a) => {
          const t = a.effect?.getTiming();
          const target = (a.effect as KeyframeEffect | null)?.target as Element | null;
          return {
            d: Number(t?.duration ?? 0),
            it: t?.iterations,
            target: target?.className ?? '',
          };
        })
        .filter((a) => a.d > 10 || a.it === Infinity),
    );
    expect(running, path).toEqual([]);
  }
});
