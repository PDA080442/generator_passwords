import { test as base, expect, type Request } from '@playwright/test';

/**
 * Фикстура «сетевого инварианта» (ТСТ-05, ИНВ-01/02/06/09).
 * Перехватывает все запросы страницы. Тест регистрирует секреты (`secrets.add(value)`),
 * после теста проверяется, что ни один секрет не встретился в URL, заголовках или теле запроса,
 * а внешние хосты ограничены allowlist (свой origin + Pwned Passwords по явному действию).
 */
export const ALLOWED_EXTERNAL_HOSTS = new Set(['api.pwnedpasswords.com']);

export interface NetworkLog {
  requests: Request[];
  secrets: Set<string>;
}

export const test = base.extend<{ network: NetworkLog }>({
  network: async ({ page, baseURL }, use) => {
    const log: NetworkLog = { requests: [], secrets: new Set() };
    page.on('request', (req) => log.requests.push(req));
    await use(log);

    const origin = new URL(baseURL ?? 'http://localhost').origin;
    for (const req of log.requests) {
      const url = new URL(req.url());
      if (url.protocol === 'data:' || url.protocol === 'blob:') continue;
      if (url.origin !== origin) {
        expect(ALLOWED_EXTERNAL_HOSTS.has(url.hostname), `external host ${url.hostname}`).toBe(
          true,
        );
      }
      const headers = await req.allHeaders();
      const haystack = [req.url(), JSON.stringify(headers), req.postData() ?? ''].join('\n');
      for (const secret of log.secrets) {
        expect(haystack.includes(secret), 'secret leaked into a network request').toBe(false);
      }
    }
  },
});

export { expect };
