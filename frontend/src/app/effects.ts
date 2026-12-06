import { useCallback, useSyncExternalStore } from 'react';
import { useSettings } from './state';
import type { Settings } from './settings';

const QUERY = '(prefers-reduced-motion: reduce)';

function subscribe(cb: () => void) {
  const m = typeof window !== 'undefined' ? window.matchMedia?.(QUERY) : undefined;
  if (!m?.addEventListener) return () => {};
  m.addEventListener('change', cb);
  return () => m.removeEventListener('change', cb);
}
const snapshot = () =>
  typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(QUERY).matches : false;

export function usePrefersReducedMotion(): boolean {
  return useSyncExternalStore(subscribe, snapshot, () => false);
}

/**
 * Эффективное состояние эффектов (ФТ-16.7):
 * - `enabled` — показывать WebGL/Pixi-сцены (иначе статичный CSS-fallback с теми же числами);
 * - `animate` — разрешено движение. При `prefers-reduced-motion` движения нет никогда,
 *   даже если пользователь явно включил эффекты (тогда сцены статичны).
 */
export function effectsState(choice: Settings['ui']['effects'], reduced: boolean) {
  const enabled = choice === 'on' || (choice === 'auto' && !reduced);
  return { enabled, animate: enabled && !reduced };
}

export function useEffects() {
  const { settings, update } = useSettings();
  const reduced = usePrefersReducedMotion();
  const choice = settings.ui.effects;
  const { enabled, animate } = effectsState(choice, reduced);
  const setEnabled = useCallback(
    (on: boolean) => update('ui', { effects: on ? 'on' : 'off' }),
    [update],
  );
  return { choice, reduced, enabled, animate, setEnabled, graphics: settings.ui.graphics };
}
