import { useCallback, useMemo } from 'react';
import { useLocation } from 'react-router';
import { en } from './en';
import { ru, type MessageKey } from './ru';

/**
 * i18n (НФТ-ЛК-01): RU по умолчанию без префикса, EN — с префиксом `/en`. Свой минимальный модуль
 * вместо библиотеки (ТЗ §3.4, решение при реализации — ADR-020): словари — плоские объекты,
 * полнота проверяется тестом (НФТ-ЛК-04), подстановки `{name}`.
 */
export type Locale = 'ru' | 'en';
export type Vars = Record<string, string | number>;

export const messages: Record<Locale, Record<MessageKey, string>> = { ru, en };

export function localeFromPath(pathname: string): Locale {
  return pathname === '/en' || pathname.startsWith('/en/') ? 'en' : 'ru';
}

export function translate(locale: Locale, key: MessageKey, vars?: Vars): string {
  const text = messages[locale][key] ?? key;
  if (!vars) return text;
  return text.replace(/\{(\w+)\}/g, (all, name: string) =>
    name in vars ? String(vars[name]) : all,
  );
}

export function formatNumber(locale: Locale, n: number, digits = 1): string {
  return n.toLocaleString(locale === 'ru' ? 'ru-RU' : 'en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

export interface I18n {
  locale: Locale;
  t: (key: MessageKey, vars?: Vars) => string;
  prefix: string;
  /** Путь с языковым префиксом. */
  href: (path: string) => string;
}

export function useI18n(): I18n {
  const { pathname } = useLocation();
  const locale = localeFromPath(pathname);
  const t = useCallback((key: MessageKey, vars?: Vars) => translate(locale, key, vars), [locale]);
  return useMemo(() => {
    const prefix = locale === 'en' ? '/en' : '';
    return {
      locale,
      t,
      prefix,
      href: (path: string) => (prefix ? (path === '/' ? '/en/' : prefix + path) : path),
    };
  }, [locale, t]);
}

/** Путь текущей страницы на другом языке. */
export function switchLocalePath(pathname: string, to: Locale): string {
  const bare = localeFromPath(pathname) === 'en' ? pathname.replace(/^\/en/, '') || '/' : pathname;
  if (to === 'ru') return bare;
  return bare === '/' ? '/en/' : `/en${bare}`;
}

export type { MessageKey };
