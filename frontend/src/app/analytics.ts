import { routePattern } from '../routePaths';
import { sanitizeEvent, type AnalyticsEvent, type EventProps } from './analytics-events';

/**
 * Самохост-аналитика (ФТ-26, ADR-032). События формирует приложение вручную из allowlist —
 * стороннего скрипта нет, доступа к полям ввода нет (ФТ-26.5). Приёмник — путь на своём origin
 * (обратный прокси к инструменту, по умолчанию Plausible CE `/api/event`), поэтому CSP не меняется.
 *
 * Выключено, если: не задан `VITE_ANALYTICS_ENDPOINT`/`VITE_ANALYTICS_DOMAIN` при сборке (по
 * умолчанию), адрес не относительный путь своего origin, браузер передаёт Do Not Track или GPC.
 * В запрос не попадают: query, `#fragment`, referrer, cookie (credentials: 'omit').
 */
export interface AnalyticsPayload {
  name: string;
  url: string;
  domain: string;
  props: Record<string, string>;
}
type Transport = (endpoint: string, payload: AnalyticsPayload) => void;

const ENDPOINT_RE = /^\/(?!\/)[A-Za-z0-9/_.-]*$/;
const DOMAIN_RE = /^[a-z0-9.-]{1,253}$/;

export function analyticsConfig(
  env: Record<string, string | undefined> = import.meta.env as Record<string, string | undefined>,
): { endpoint: string; domain: string } | null {
  const endpoint = env.VITE_ANALYTICS_ENDPOINT ?? '';
  const domain = env.VITE_ANALYTICS_DOMAIN ?? '';
  if (!ENDPOINT_RE.test(endpoint) || !DOMAIN_RE.test(domain)) return null;
  return { endpoint, domain };
}

/** ФТ-26.4: Do Not Track / Global Privacy Control отключают отправку. */
export function privacySignal(nav: Navigator | undefined = globalThis.navigator): boolean {
  if (!nav) return true;
  const n = nav as Navigator & { globalPrivacyControl?: boolean };
  return n.doNotTrack === '1' || n.globalPrivacyControl === true;
}

const fetchTransport: Transport = (endpoint, payload) => {
  void fetch(endpoint, {
    method: 'POST',
    // text/plain — без CORS-preflight; Plausible принимает JSON в text/plain.
    headers: { 'Content-Type': 'text/plain' },
    body: JSON.stringify(payload),
    keepalive: true,
    credentials: 'omit',
    cache: 'no-store',
    referrerPolicy: 'no-referrer',
  }).catch(() => {
    /* аналитика не влияет на работу сайта */
  });
};

let transport: Transport = fetchTransport;
let configOverride: ReturnType<typeof analyticsConfig> | undefined;

/** Только для тестов. */
export function __setAnalyticsForTests(
  t: Transport | null,
  config?: ReturnType<typeof analyticsConfig>,
): void {
  transport = t ?? fetchTransport;
  configOverride = config;
}

export function track<E extends AnalyticsEvent>(name: E, props: EventProps<E>): void {
  if (typeof window === 'undefined') return;
  const config = configOverride !== undefined ? configOverride : analyticsConfig();
  if (!config || privacySignal()) return;
  const clean = sanitizeEvent(name, props as Record<string, unknown>);
  if (!clean) return;
  transport(config.endpoint, {
    name: name === 'page_view' ? 'pageview' : name,
    url: window.location.origin + routePattern(window.location.pathname),
    domain: config.domain,
    props: clean,
  });
}

/** Корзины без точных значений (Приложение В). */
export function countBucket(n: number): '10-99' | '100-499' | '500-1000' {
  return n < 100 ? '10-99' : n < 500 ? '100-499' : '500-1000';
}
export function ttlBucket(seconds: number): '1h' | '1d' | '7d' {
  return seconds <= 3600 ? '1h' : seconds <= 86400 ? '1d' : '7d';
}
