import { mkdirSync, writeFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';

/**
 * Э9.5, ПР-16.5: память после циклов навигации (headless Chrome, CDP). Снимки DOM трассировки
 * Playwright удерживают узлы и дают ложную «утечку» — поэтому файл без трассировки.
 */
test.use({ trace: 'off' });
test.skip(({ browserName }) => browserName !== 'chromium', 'CDP HeapProfiler — только Chromium');

test.beforeEach(async ({ page }) => {
  await page.route('**/api/v1/site-rules/', (r) => r.fulfill({ json: [] }));
});

function save(name: string, data: unknown) {
  mkdirSync('test-results', { recursive: true });
  writeFileSync(`test-results/perf-${name}.json`, JSON.stringify(data, null, 2));
}

test('ПР-16.5: after 20 warm-up cycles, 20 more cycles / → /check → / grow the JS heap < 10 %', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const cdp = await page.context().newCDPSession(page);
  const heap = async () => {
    await cdp.send('HeapProfiler.collectGarbage');
    const { usedSize } = (await cdp.send('Runtime.getHeapUsage')) as { usedSize: number };
    return usedSize;
  };
  await page.goto('/');
  const live = { timeout: 20_000 };
  await expect(page.getByTestId('lock-scene')).toHaveAttribute('data-scene-state', 'live', live);
  const cycle = async () => {
    await page.locator('a[href="/check"]').first().click();
    await expect(page.getByLabel('Пароль для проверки')).toBeVisible();
    await page.locator('a[href="/"]').first().click();
    await expect(page.getByTestId('lock-scene')).toHaveAttribute('data-scene-state', 'live', live);
  };
  // Прогрев 20 циклов: ленивые чанки, кэши и ограниченные буферы Performance (resource/event
  // timing) растут первые ~20 циклов и выходят на плато — затем 20 замеряемых циклов.
  // Ожидания — только через локаторы: ElementHandle удерживает узлы и даёт ложную «утечку».
  for (let i = 0; i < 20; i++) await cycle();
  const first = await heap();
  for (let i = 0; i < 20; i++) await cycle();
  const last = await heap();
  const canvases = await page.locator('canvas').count();
  const growth = (last - first) / first;
  save('memory', {
    heapAfterWarmupMB: Math.round(first / 1e5) / 10,
    heapAfter20MoreMB: Math.round(last / 1e5) / 10,
    growthPct: Math.round(growth * 1000) / 10,
    canvases,
  });
  expect(growth).toBeLessThan(0.1);
  expect(canvases).toBeLessThanOrEqual(2);
});
