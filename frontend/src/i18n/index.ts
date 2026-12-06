import { useLocation } from 'react-router';
import { en } from './en';
import { ru, type MessageKey } from './ru';

/**
 * Минимальный i18n-каркас (НФТ-ЛК-01): RU по умолчанию без префикса, EN — с префиксом `/en`.
 * Выбор библиотеки i18n (ТЗ §3.4) — в Э4, интерфейс `t(key)` сохраняется.
 */
export type Locale = 'ru' | 'en';

export const messages: Record<Locale, Record<MessageKey, string>> = { ru, en };

export function localeFromPath(pathname: string): Locale {
  return pathname === '/en' || pathname.startsWith('/en/') ? 'en' : 'ru';
}

export function translate(locale: Locale, key: MessageKey): string {
  return messages[locale][key];
}

export function useI18n(): { locale: Locale; t: (key: MessageKey) => string; prefix: string } {
  const { pathname } = useLocation();
  const locale = localeFromPath(pathname);
  return { locale, t: (key) => translate(locale, key), prefix: locale === 'en' ? '/en' : '' };
}

export type { MessageKey };
