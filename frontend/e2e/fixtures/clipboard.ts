import type { BrowserContext, Page } from '@playwright/test';

/**
 * Буфер обмена в матрице браузеров (Э9). Chromium: разрешения Playwright и настоящий readText.
 * Firefox/WebKit: Playwright не умеет выдавать clipboard-разрешения, а readText там вызывает
 * системное меню «Вставить» — поэтому тест запоминает последнее writeText в памяти страницы.
 * Это проверяет поведение приложения, но не системный буфер — тот проверяется вручную (ПР-10.3,
 * docs/qa/clipboard.md).
 */
export async function allowClipboard(context: BrowserContext, browserName: string): Promise<void> {
  if (browserName === 'chromium') {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    return;
  }
  await context.addInitScript(() => {
    const w = window as unknown as { __clip?: string };
    const cb = navigator.clipboard;
    if (!cb) return;
    const original = cb.writeText.bind(cb);
    cb.writeText = async (text: string) => {
      w.__clip = text;
      try {
        await original(text);
      } catch {
        // без пользовательской активации запись может быть отклонена — значение уже запомнено
      }
    };
  });
}

export async function readClipboard(page: Page, browserName: string): Promise<string> {
  if (browserName === 'chromium') return page.evaluate(() => navigator.clipboard.readText());
  return page.evaluate(() => (window as unknown as { __clip?: string }).__clip ?? '');
}
