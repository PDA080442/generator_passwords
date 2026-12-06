import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

// ТСТ-09: axe-core на основных маршрутах (обе темы проверяются в Э4, когда появится переключатель).
for (const path of ['/', '/check', '/en/', '/definitely-not-a-page']) {
  test(`a11y: ${path} has no axe violations`, async ({ page }) => {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    const results = await new AxeBuilder({ page }).analyze();
    expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  });
}
