import { useSyncExternalStore } from 'react';

const subscribe = () => () => {};

/**
 * `false` при пререндере и во время гидратации, `true` после неё (и сразу — при обычном клиентском
 * рендере). Всё, что зависит от браузера (генерация, localStorage, `#fragment`, matchMedia), читается
 * только когда `true`: так пререндер не генерирует пароли (ИНВ-16), а гидратация не расходится с HTML.
 */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
}

/**
 * Inline-стили только после гидратации: строгая CSP (`style-src 'self'`) блокирует атрибут `style`
 * в статическом HTML, но разрешает стили, выставленные из JS (CSSOM). До гидратации — `undefined`.
 */
export function useClientStyle(): <T>(style: T) => T | undefined {
  const hydrated = useHydrated();
  return (style) => (hydrated ? style : undefined);
}
