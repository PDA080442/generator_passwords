import { type Request } from '@playwright/test';
import { test as base, expect } from './base';
import { sanitizeEvent } from '../../src/app/analytics-events';
import { ROUTE_PATHS } from '../../src/routePaths';

/**
 * Фикстура «сетевого инварианта» (ТСТ-05, ИНВ-01/02/06/09).
 * Перехватывает все запросы страницы. Тест регистрирует секреты (`secrets.add(value)`),
 * после теста проверяется, что ни один секрет не встретился в URL, заголовках или теле запроса,
 * а внешние хосты ограничены allowlist (свой origin + Pwned Passwords по явному действию).
 */
export const ALLOWED_EXTERNAL_HOSTS = new Set(['api.pwnedpasswords.com']);
/** Приёмник аналитики в E2E-сборке (`npm run build:e2e`), см. ADR-032. */
export const ANALYTICS_PATH = '/stats/api/event';

export interface AnalyticsHit {
  name: string;
  url: string;
  domain: string;
  props: Record<string, string>;
}

/** ПР-26.1/26.2: тело события — только allowlist (ключи, значения, шаблон маршрута). */
export function checkAnalyticsRequest(req: Request, origin: string): AnalyticsHit {
  expect(req.method()).toBe('POST');
  const url = new URL(req.url());
  expect(url.search, 'no query in analytics endpoint').toBe('');
  const body = JSON.parse(req.postData() ?? 'null') as AnalyticsHit;
  expect(Object.keys(body).sort()).toEqual(['domain', 'name', 'props', 'url']);
  const name = body.name === 'pageview' ? 'page_view' : body.name;
  expect(sanitizeEvent(name, body.props), `allowlisted event ${body.name}`).toEqual(body.props);
  const page = new URL(body.url);
  expect(page.origin).toBe(origin);
  expect(page.search + page.hash, 'no query/fragment in analytics url').toBe('');
  const bare = [...ROUTE_PATHS, '/404'] as string[];
  const known = [...bare, ...bare.map((p) => (p === '/' ? '/en/' : `/en${p}`))];
  expect(known, 'route pattern, not a concrete path').toContain(page.pathname);
  return body;
}

export interface NetworkLog {
  requests: Request[];
  secrets: Set<string>;
  /** Отправленные события аналитики (заполняется по ходу теста). */
  analytics: () => AnalyticsHit[];
}

export const test = base.extend<{ network: NetworkLog }>({
  network: async ({ page, baseURL }, use) => {
    const origin = new URL(baseURL ?? 'http://localhost').origin;
    const isAnalytics = (r: Request) => {
      const u = new URL(r.url());
      return u.origin === origin && u.pathname === ANALYTICS_PATH;
    };
    const log: NetworkLog = {
      requests: [],
      secrets: new Set(),
      analytics: () =>
        log.requests
          .filter(isAnalytics)
          .map((r) => JSON.parse(r.postData() ?? '{}') as AnalyticsHit),
    };
    page.on('request', (req) => log.requests.push(req));
    await use(log);

    for (const req of log.requests) {
      const url = new URL(req.url());
      if (url.protocol === 'data:' || url.protocol === 'blob:') continue;
      if (url.origin !== origin) {
        expect(ALLOWED_EXTERNAL_HOSTS.has(url.hostname), `external host ${url.hostname}`).toBe(
          true,
        );
      }
      if (isAnalytics(req)) {
        checkAnalyticsRequest(req, origin);
        const h = await req.allHeaders();
        expect(h.cookie, 'no cookies to analytics').toBeUndefined();
      } else if (req.method() !== 'GET' && url.origin === origin) {
        // Свои не-GET запросы — только API ссылок (ФТ-13), их тела проверяют сами тесты.
        expect(url.pathname, `unexpected ${req.method()} ${url.pathname}`).toMatch(/^\/api\//);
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
