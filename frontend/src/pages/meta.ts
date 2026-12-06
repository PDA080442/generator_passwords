import { useEffect } from 'react';
import { useLocation } from 'react-router';
import { useI18n, type MessageKey } from '../i18n';
import { canonicalPaths, pageTitle } from '../seo';

function setMeta(attr: 'name' | 'property', key: string, content: string): void {
  const el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
  if (el) el.content = content;
}

/**
 * Заголовок, описание (ФТ-25.3: ключ `desc.<страница>`), язык и robots страницы; при переходах
 * внутри SPA — canonical/hreflang/OG из пререндера (база URL берётся из уже выставленного canonical).
 * Только статические строки; пароль сюда не попадает (ИНВ-04).
 */
export function usePageMeta(titleKey: MessageKey, indexable: boolean): void {
  const { t, locale } = useI18n();
  const { pathname } = useLocation();
  useEffect(() => {
    const title = pageTitle(t(titleKey), t('app.title'), t('app.tagline'));
    const description = t(`desc.${titleKey.replace(/^page\./, '')}` as MessageKey);
    document.title = title;
    document.documentElement.lang = locale;
    let desc = document.querySelector<HTMLMetaElement>('meta[name="description"]');
    if (!desc) {
      desc = document.createElement('meta');
      desc.name = 'description';
      document.head.appendChild(desc);
    }
    desc.content = description;
    let robots = document.querySelector<HTMLMetaElement>('meta[name="robots"]');
    if (!indexable) {
      if (!robots) {
        robots = document.createElement('meta');
        robots.name = 'robots';
        document.head.appendChild(robots);
      }
      robots.content = 'noindex';
    } else if (robots) {
      robots.remove();
    }

    const canonical = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!canonical || !indexable) return;
    const base = new URL(canonical.href).origin;
    const paths = canonicalPaths(pathname);
    canonical.href = base + paths[locale];
    for (const [lang, path] of [
      ['ru', paths.ru],
      ['en', paths.en],
      ['x-default', paths.ru],
    ] as const) {
      const alt = document.head.querySelector<HTMLLinkElement>(
        `link[rel="alternate"][hreflang="${lang}"]`,
      );
      if (alt) alt.href = base + path;
    }
    setMeta('property', 'og:url', base + paths[locale]);
    setMeta('property', 'og:title', title);
    setMeta('property', 'og:description', description);
    setMeta('name', 'twitter:title', title);
    setMeta('name', 'twitter:description', description);
  }, [t, titleKey, indexable, locale, pathname]);
}
