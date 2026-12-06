/**
 * Allowlist событий аналитики (ФТ-26.2, Приложение В ТЗ, ADR-006/ADR-032). Единственный источник
 * правды: `track()` отправляет только события и поля отсюда и только перечисленные значения.
 * Новое событие или поле = правка этого файла + `docs/analytics-events.md` (тест сверяет их, ПР-26.3).
 * Сюда никогда не добавляются: пароли и производные, длины, наборы, тексты правил, префиксы хеша,
 * SSID, id/ключи ссылок, `#fragment`, query, траектории ритуала.
 */
const MODES = ['password', 'passphrase', 'pin', 'template'] as const;

export const ANALYTICS_EVENTS = {
  page_view: { lang: ['ru', 'en'] },
  generate: { mode: MODES },
  copy: { mode: MODES },
  bulk_export: { format: ['txt', 'csv'], count: ['10-99', '100-499', '500-1000'] },
  check_run: {},
  hibp_check_run: {},
  site_rule_applied: { slug: 'slug' },
  wifi_card_created: {},
  secure_link_created: { mode: ['one-link', 'separate-key'], ttl: ['1h', '1d', '7d'] },
  secure_link_opened: {},
  effects_toggled: { state: ['on', 'off'], graphics: ['auto', 'low', 'medium', 'high'] },
  theme_changed: { value: ['system', 'light', 'dark'] },
  language_changed: { value: ['ru', 'en'] },
} as const;

export type AnalyticsEvent = keyof typeof ANALYTICS_EVENTS;
type Spec = (typeof ANALYTICS_EVENTS)[AnalyticsEvent];
type Value<V> = V extends readonly string[] ? V[number] : string;
export type EventProps<E extends AnalyticsEvent> = {
  -readonly [K in keyof (typeof ANALYTICS_EVENTS)[E]]: Value<(typeof ANALYTICS_EVENTS)[E][K]>;
};

/** `slug` — только slug опубликованной карточки (латиница, цифры, дефис). */
export const SLUG = /^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$/;

/** Проверка по allowlist: лишнее поле, недопустимое значение или неизвестное событие → `null`. */
export function sanitizeEvent(
  name: string,
  props: Record<string, unknown>,
): Record<string, string> | null {
  if (!Object.hasOwn(ANALYTICS_EVENTS, name)) return null;
  const spec = ANALYTICS_EVENTS[name as AnalyticsEvent] as Spec;
  const keys = Object.keys(spec);
  const out: Record<string, string> = {};
  for (const k of Object.keys(props)) if (!keys.includes(k)) return null;
  for (const k of keys) {
    const v = props[k];
    const allowed = (spec as Record<string, readonly string[] | 'slug'>)[k];
    if (typeof v !== 'string') return null;
    if (allowed === 'slug' ? !SLUG.test(v) : !allowed?.includes(v)) return null;
    out[k] = v;
  }
  return out;
}
