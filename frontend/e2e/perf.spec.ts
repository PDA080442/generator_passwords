import { writeFileSync, mkdirSync } from 'node:fs';
import { expect, test } from '@playwright/test';

/**
 * Э9.5 (ПР-12.5, ТСТ-10, НФТ-ПР): массовая генерация 1000 при активной сцене, длинные задачи и
 * задержка ввода (Event Timing — прокси INP), FPS и память сцены. На box это headless Chrome с
 * программным WebGL (SwiftShader) — числа для сравнения между сборками, не замена замеру на
 * «среднем устройстве» (docs/qa/performance.md). Пороги здесь защитные (см. LIMIT), 1000 значений
 * готовы за 10 с. Результаты пишутся в
 * test-results/perf-*.json.
 */
test.skip(({ browserName }) => browserName !== 'chromium', 'метрики Chrome (longtask, memory)');

/**
 * В общем параллельном прогоне соседние воркеры (SwiftShader) шумят — защитный порог 500 мс
 * («замёрз»). Бюджет НФТ-ПР-05 (200 мс) — в одиночном прогоне:
 *   GP_PERF_STRICT=1 PW_CHANNEL=chrome npx playwright test e2e/perf.spec.ts --workers=1
 */
const LIMIT = process.env.GP_PERF_STRICT ? 200 : 500;

function save(name: string, data: unknown) {
  mkdirSync('test-results', { recursive: true });
  writeFileSync(`test-results/perf-${name}.json`, JSON.stringify(data, null, 2));
}

test.beforeEach(async ({ page }) => {
  await page.route('**/api/v1/site-rules/', (r) => r.fulfill({ json: [] }));
  await page.addInitScript(() => {
    const w = window as unknown as { __long: number[]; __events: number[] };
    w.__long = [];
    w.__events = [];
    new PerformanceObserver((l) => {
      for (const e of l.getEntries()) w.__long.push(e.duration);
    }).observe({ type: 'longtask', buffered: true });
    new PerformanceObserver((l) => {
      for (const e of l.getEntries()) w.__events.push(e.duration);
    }).observe({ type: 'event', buffered: true, durationThreshold: 16 } as PerformanceObserverInit);
  });
});

for (const [route, label] of [
  ['/', 'password'],
  ['/passphrase', 'passphrase'],
] as const) {
  test(`ПР-12.5: 1000 × ${label} with the live scene, UI stays responsive`, async ({ page }) => {
    test.setTimeout(60_000);
    await page.goto(route);
    await expect(page.getByTestId('lock-scene')).toHaveAttribute('data-scene-state', 'live', {
      timeout: 20_000,
    });
    await page.getByLabel('Количество').fill('1000');
    await page.evaluate(() => {
      const w = window as unknown as { __long: number[]; __events: number[] };
      w.__long.length = 0;
      w.__events.length = 0;
    });
    // FPS сцены во время генерации (ПР-16.9): кадры requestAnimationFrame до появления результата.
    await page.evaluate(() => {
      const w = window as unknown as { __frames: number[]; __stop?: boolean };
      w.__frames = [];
      const tick = (t: number) => {
        w.__frames.push(t);
        if (!w.__stop) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    const t0 = Date.now();
    await page.getByRole('button', { name: 'Сгенерировать' }).click();
    // Во время генерации интерфейс отвечает: ввод в поле количества обрабатывается.
    await page.getByLabel('Количество').press('End');
    await expect(page.getByTestId('bulk-preview')).toBeVisible({ timeout: 15_000 });
    const ms = Date.now() - t0;
    const fps = await page.evaluate(() => {
      const w = window as unknown as { __frames: number[]; __stop?: boolean };
      w.__stop = true;
      const f = w.__frames;
      return f.length > 1 ? Math.round(((f.length - 1) / (f[f.length - 1]! - f[0]!)) * 1000) : 0;
    });
    await page.waitForTimeout(300);
    const m = await page.evaluate(() => {
      const w = window as unknown as { __long: number[]; __events: number[] };
      return {
        longMax: Math.max(0, ...w.__long),
        longCount: w.__long.length,
        eventMax: Math.max(0, ...w.__events),
      };
    });
    save(label, { totalMs: ms, sceneFpsDuringBulk: fps, ...m });
    expect(ms).toBeLessThan(10_000);
    expect(m.longMax, 'longest main-thread task during bulk').toBeLessThan(LIMIT);
    expect(m.eventMax, 'Event Timing (INP proxy)').toBeLessThan(LIMIT);
  });
}

test('scene FPS and JS heap over 5 s (record only)', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('lock-scene')).toHaveAttribute('data-scene-state', 'live', {
    timeout: 20_000,
  });
  const m = await page.evaluate(
    () =>
      new Promise<{ fps: number; worstFrameMs: number; heapMB: number | null }>((done) => {
        const frames: number[] = [];
        const start = performance.now();
        const tick = (t: number) => {
          frames.push(t);
          if (t - start < 5000) requestAnimationFrame(tick);
          else {
            const gaps = frames.slice(1).map((f, i) => f - frames[i]!);
            const mem = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory;
            done({
              fps: Math.round((frames.length / (t - start)) * 1000),
              worstFrameMs: Math.round(Math.max(...gaps)),
              heapMB: mem ? Math.round(mem.usedJSHeapSize / 1e5) / 10 : null,
            });
          }
        };
        requestAnimationFrame(tick);
      }),
  );
  save('scene', m);
  expect(m.fps).toBeGreaterThan(0);
});
