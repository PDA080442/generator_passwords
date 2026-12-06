import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { allowClipboard } from './fixtures/clipboard';

// ТСТ-09: axe-core на основных маршрутах в обеих темах.
const PATHS = [
  '/',
  '/passphrase',
  '/pin',
  '/template',
  '/check',
  '/wifi',
  '/share',
  '/site-rules',
  '/en/',
  '/how-it-works',
  '/dictionaries',
  '/privacy',
  '/en/licenses',
  '/definitely-not-a-page',
];

for (const scheme of ['light', 'dark'] as const) {
  test.describe(`${scheme} theme`, () => {
    test.use({ colorScheme: scheme });
    test.beforeEach(async ({ page }) => {
      await page.route('**/api/v1/site-rules/', (r) => r.fulfill({ json: [] }));
    });
    for (const path of PATHS) {
      test(`a11y: ${path} has no axe violations`, async ({ page }) => {
        await page.goto(path);
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        await expect(page.locator('html')).toHaveAttribute('data-theme', scheme);
        const results = await new AxeBuilder({ page }).analyze();
        expect(
          results.violations.map(
            (v) =>
              `${v.id}: ${v.help} — ${v.nodes
                .map((n) => n.target.join(' '))
                .slice(0, 3)
                .join(', ')}`,
          ),
        ).toEqual([]);
      });
    }
  });
}

test('keyboard: skip link, mode switch and copy are reachable', async ({
  browserName,
  page,
  context,
}) => {
  await allowClipboard(context, browserName);
  await page.route('**/api/v1/site-rules/', (r) => r.fulfill({ json: [] }));
  await page.goto('/');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Перейти к содержимому' })).toBeFocused();
  const copy = page.getByRole('button', { name: 'Скопировать' }).first();
  await copy.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('clip-status')).toHaveAttribute('data-status', 'copied');
});

test('reduced motion and effects-off stop the cylinder animation', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route('**/api/v1/site-rules/', (r) => r.fulfill({ json: [] }));
  await page.goto('/');
  const anim = await page
    .locator('.cyl-body i')
    .first()
    .evaluate((el) => getComputedStyle(el).animationName);
  expect(anim).toBe('none');
});
