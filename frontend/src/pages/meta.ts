import { useEffect } from 'react';
import { useI18n, type MessageKey } from '../i18n';

/** Заголовок, язык и robots страницы. Только статические строки; пароль сюда не попадает (ИНВ-04). */
export function usePageMeta(titleKey: MessageKey, indexable: boolean): void {
  const { t, locale } = useI18n();
  useEffect(() => {
    document.title = `${t(titleKey)} — ${t('app.title')}`;
    document.documentElement.lang = locale;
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
  }, [t, titleKey, indexable, locale]);
}
