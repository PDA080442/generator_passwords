import { useSyncExternalStore } from 'react';
import { resolveTheme, type Theme } from '../theme/theme';
import { useSettings } from './state';

const Q = '(prefers-color-scheme: dark)';
function subscribe(cb: () => void) {
  const m = typeof window !== 'undefined' ? window.matchMedia?.(Q) : undefined;
  if (!m?.addEventListener) return () => {};
  m.addEventListener('change', cb);
  return () => m.removeEventListener('change', cb);
}
const snap = () =>
  typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(Q).matches : false;

/** Итоговая тема для сцен (только перечисление 'light' | 'dark'). */
export function useResolvedTheme(): Theme {
  const { settings } = useSettings();
  const dark = useSyncExternalStore(subscribe, snap, () => false);
  return resolveTheme(settings.ui.theme, { matches: dark });
}
