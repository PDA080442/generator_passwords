import { test as base, expect } from '@playwright/test';

/**
 * Э9: `page.goto` на свой origin ждёт гидратации (`html[data-hydrated]`). До неё у пререндеренного
 * HTML нет обработчиков, и ранние клики/ввод теряются — в нагруженном прогоне трёх движков это
 * давало плавающие падения. Без JS (`javaScriptEnabled: false`) и для чужих URL — без ожидания.
 * Тест, которому нужно состояние до гидратации, передаёт `{ waitUntil: 'commit' }`.
 */
export const test = base.extend({
  page: async ({ page, baseURL, javaScriptEnabled }, use) => {
    const origin = new URL(baseURL ?? 'http://localhost').origin;
    const goto = page.goto.bind(page);
    page.goto = async (url, options) => {
      const res = await goto(url, options);
      const target = new URL(url, origin);
      if (
        javaScriptEnabled !== false &&
        target.origin === origin &&
        options?.waitUntil !== 'commit'
      )
        await page
          .locator('html[data-hydrated="1"]')
          .waitFor({ state: 'attached', timeout: 20_000 });
      return res;
    };
    await use(page);
  },
});

export { expect };
