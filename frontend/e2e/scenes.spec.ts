import { ANALYTICS_PATH, expect, test } from './fixtures/network-invariant';
import type { Page } from '@playwright/test';

/** Э5: сцены Three.js/Pixi.js (ФТ-16) и ритуал (ФТ-20). */

function watchConsole(page: Page) {
  const problems: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error' || /Content Security Policy/i.test(m.text())) problems.push(m.text());
  });
  page.on('pageerror', (e) => problems.push(String(e)));
  return problems;
}

/** Программный WebGL (SwiftShader) в CI медленный — щедрый таймаут на загрузку сцены. */
const LIVE = { timeout: 20_000 };
const lock = (page: Page) => page.getByTestId('lock-scene');

test.beforeEach(async ({ page }) => {
  await page.route('**/api/v1/site-rules/', (r) => r.fulfill({ json: [] }));
});

test('ПР-16.4: lock scene runs in WebGL and shows the same numbers as the panel', async ({
  page,
  network,
}) => {
  const problems = watchConsole(page);
  await page.goto('/');
  await expect(lock(page)).toHaveAttribute('data-scene-state', 'live', LIVE);
  const value = (await page.getByTestId('result').textContent()) ?? '';
  network.secrets.add(value);
  await expect(lock(page)).toHaveAttribute('data-discs', '16');
  const bits = await lock(page).getAttribute('data-bits');
  expect(Number(bits)).toBeGreaterThan(90);
  await expect(page.getByTestId('lock-bits')).toContainText(bits!.replace('.', ','));
  await page.getByRole('spinbutton', { name: 'Длина' }).fill('24');
  await expect(lock(page)).toHaveAttribute('data-discs', '24');
  const bits24 = Number(await lock(page).getAttribute('data-bits'));
  expect(bits24).toBeCloseTo((Number(bits) / 16) * 24, 0);
  network.secrets.add((await page.getByTestId('result').textContent()) ?? '');

  // Сценарии: Pixi на Canvas 2D, числа те же, что в таблице (одна функция ядра).
  const scen = page.getByTestId('scen-scene');
  await expect(scen).toHaveAttribute('data-scene-state', 'live', LIVE);
  expect(((await scen.getAttribute('data-log10')) ?? '').split(',')).toHaveLength(4);

  // ФТ-16.4: ровно один WebGL-контекст; Pixi-канвасы — 2D.
  const kinds = await page.evaluate(() =>
    [...document.querySelectorAll('canvas')].map((c) =>
      c.dataset.sceneCanvas === 'lock' ? 'webgl' : c.getContext('2d') ? '2d' : 'other',
    ),
  );
  expect(kinds.filter((k) => k === 'webgl')).toHaveLength(1);
  expect(kinds.filter((k) => k === 'other')).toHaveLength(0);

  // ФТ-16.3: пароль не попадает в разметку сцен.
  const sceneDom = await page.evaluate(() =>
    [...document.querySelectorAll('.scene3d, .scen')].map((e) => e.outerHTML).join('\n'),
  );
  for (const s of network.secrets) expect(sceneDom.includes(s)).toBe(false);
  expect(problems).toEqual([]);
});

test('ПР-16.3: reduced motion → static scene by default, effects only on explicit request', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await expect(lock(page)).toHaveAttribute('data-scene-state', 'static');
  await expect(page.locator('[data-scene-canvas="lock"]')).toHaveCount(0);
  await expect(lock(page)).toHaveAttribute('data-discs', '16');
  await page.getByTestId('effects-toggle').click();
  await expect(lock(page)).toHaveAttribute('data-scene-state', 'live', LIVE);
  // Явно включённые эффекты при reduced motion остаются без движения.
  await expect(lock(page)).toHaveAttribute('data-animate', 'off');
  await expect(page.getByTestId('scene-status').first()).toContainText('уменьшение движения');
  // ПР-20.5: ритуал необязателен и не стартует сам.
  await expect(page.getByTestId('ritual-start')).toBeVisible();
  await expect(page.getByTestId('ritual-pad')).toHaveCount(0);
  await expect(page.getByText('Оценка стойкости от жеста не меняется').first()).toBeVisible();
});

test('effects switch is persisted and stops WebGL', async ({ page }) => {
  await page.goto('/');
  await expect(lock(page)).toHaveAttribute('data-scene-state', 'live', LIVE);
  await page.getByTestId('effects-toggle').click();
  await expect(lock(page)).toHaveAttribute('data-scene-state', 'static');
  await expect(page.locator('canvas')).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('pg.settings.v1'))).toContain(
    '"effects":"off"',
  );
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-effects', 'off');
  await expect(lock(page)).toHaveAttribute('data-scene-state', 'static');
  await expect(page.getByTestId('effects-switch')).not.toBeChecked();
});

test('ПР-16.6: WEBGL_lose_context → static fallback with the same numbers, then retry', async ({
  page,
}) => {
  await page.goto('/');
  await expect(lock(page)).toHaveAttribute('data-scene-state', 'live', LIVE);
  const bits = await lock(page).getAttribute('data-bits');
  await page.evaluate(() => {
    const c = document.querySelector<HTMLCanvasElement>('[data-scene-canvas="lock"]')!;
    const gl = (c.getContext('webgl2') ?? c.getContext('webgl')) as WebGLRenderingContext;
    gl.getExtension('WEBGL_lose_context')!.loseContext();
  });
  await expect(lock(page)).toHaveAttribute('data-scene-state', 'fallback');
  await expect(lock(page)).toHaveAttribute('data-scene-reason', 'context-lost');
  await expect(page.locator('.cyl-body i').first()).toBeVisible();
  await expect(lock(page)).toHaveAttribute('data-bits', bits!);
  await page.getByRole('button', { name: 'Повторить' }).click();
  await expect(lock(page)).toHaveAttribute('data-scene-state', 'live', LIVE);
});

test('ФТ-16.6: no WebGL at all → fallback, generator still works', async ({ page }) => {
  await page.addInitScript(() => {
    const orig = HTMLCanvasElement.prototype.getContext;
    // @ts-expect-error — тестовая подмена
    HTMLCanvasElement.prototype.getContext = function (type: string, ...rest: unknown[]) {
      if (/webgl/.test(type)) return null;
      // @ts-expect-error — тестовая подмена
      return orig.call(this, type, ...rest);
    };
  });
  await page.goto('/');
  await expect(lock(page)).toHaveAttribute('data-scene-state', 'fallback');
  await expect(lock(page)).toHaveAttribute('data-scene-reason', 'no-webgl');
  await expect(page.getByTestId('scene-status').first()).toContainText('WebGL недоступен');
  const before = (await page.getByTestId('result').textContent()) ?? '';
  await page.getByRole('button', { name: 'Ещё' }).click();
  await expect(page.getByTestId('result')).not.toHaveText(before);
});

test('ФТ-16.6/16.8: weak device → static, manual graphics preset wins', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'deviceMemory', { get: () => 1 });
  });
  await page.goto('/');
  await expect(lock(page)).toHaveAttribute('data-scene-reason', 'weak-device');
  await page.getByTestId('graphics').selectOption('low');
  await expect(lock(page)).toHaveAttribute('data-scene-state', 'live', LIVE);
  await expect(lock(page)).toHaveAttribute('data-quality', 'low');
});

test('ПР-16.8: keyboard focus never lands on a canvas and is not trapped', async ({ page }) => {
  await page.goto('/');
  await expect(lock(page)).toHaveAttribute('data-scene-state', 'live', LIVE);
  const seen = new Set<string>();
  for (let i = 0; i < 80; i++) {
    await page.keyboard.press('Tab');
    const tag = await page.evaluate(() => {
      const el = document.activeElement;
      return `${el?.tagName}|${el?.textContent?.slice(0, 20) ?? ''}|${el?.getAttribute('href') ?? ''}`;
    });
    expect(tag.startsWith('CANVAS')).toBe(false);
    seen.add(tag);
  }
  // Фокус прошёл дальше сцен — к карточкам ниже (нет ловушки).
  expect([...seen].some((s) => s.includes('Перемешать жестом'))).toBe(true);
  expect(seen.size).toBeGreaterThan(30);
});

test('ПР-20.4: ritual gesture stays in memory: no requests, no storage, same estimate', async ({
  page,
  network,
}) => {
  const problems = watchConsole(page);
  await page.goto('/');
  const result = page.getByTestId('result');
  const before = (await result.textContent()) ?? '';
  network.secrets.add(before);
  const bitsBefore = await lock(page).getAttribute('data-bits');
  const storageBefore = await page.evaluate(() => JSON.stringify({ ...localStorage }));
  await page.getByTestId('ritual-start').click();
  await expect(page.getByTestId('ritual-status')).toContainText('Площадка открыта');
  const apply = page.getByRole('button', { name: 'Сгенерировать с перемешиванием' });
  await expect(apply).toBeDisabled();
  const mark = network.requests.length;
  const box = (await page.getByTestId('ritual-pad').boundingBox())!;
  for (let i = 0; i < 120; i++) {
    await page.mouse.move(
      box.x + 5 + ((i * 37) % (box.width - 10)),
      box.y + 5 + ((i * 13) % (box.height - 10)),
    );
  }
  await expect(apply).toBeEnabled();
  await apply.click();
  await expect(page.getByTestId('ritual-status')).toContainText('Оценка стойкости та же');
  await expect(result).not.toHaveText(before);
  const after = (await result.textContent()) ?? '';
  network.secrets.add(after);
  expect([...after]).toHaveLength(16);
  // ИНВ-10: оценка энтропии та же.
  await expect(lock(page)).toHaveAttribute('data-bits', bitsBefore!);
  // Во время ритуала — только загрузка собственных JS-чанков (без тел запросов).
  // Единственное исключение — событие `generate` из allowlist (проверяется фикстурой, ПР-26.1).
  for (const r of network.requests.slice(mark)) {
    if (new URL(r.url()).pathname === ANALYTICS_PATH) {
      expect(JSON.parse(r.postData() ?? '{}')).toMatchObject({
        name: 'generate',
        props: { mode: 'password' },
      });
      continue;
    }
    expect(r.method()).toBe('GET');
    expect(new URL(r.url()).pathname).toMatch(/^\/assets\/.+\.js$/);
  }
  expect(await page.evaluate(() => JSON.stringify({ ...localStorage }))).toBe(storageBefore);
  await expect(page.getByTestId('ritual-pad')).toHaveCount(0);
  expect(problems).toEqual([]);
});

test('ritual can be skipped and announces it', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('ritual-start').click();
  await page.getByRole('button', { name: 'Пропустить' }).click();
  await expect(page.getByTestId('ritual-status')).toContainText('Перемешивание пропущено');
  await expect(page.getByTestId('ritual-pad')).toHaveCount(0);
});
