import { useEffect } from 'react';
import { useI18n, type MessageKey } from '../i18n';

interface Props {
  titleKey: MessageKey;
  indexable: boolean;
}

/** Пустая страница-заглушка маршрута (Э1). Экраны наполняются в Э4. */
export default function Page({ titleKey, indexable }: Props) {
  const { t, locale } = useI18n();
  useEffect(() => {
    // Только статический заголовок страницы; пароль сюда не попадает никогда (ИНВ-04).
    document.title = t(titleKey);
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
  return <h1>{t(titleKey)}</h1>;
}
