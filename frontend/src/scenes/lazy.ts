/**
 * Точки ленивой загрузки сцен (ФТ-16.5, НФТ-ПР-04): Three.js и Pixi.js не входят в первый чанк.
 * Импортируются только после интерактивности (requestIdleCallback) и только если эффекты разрешены.
 */
export const loadLockScene = () => import('./lockScene').then((m) => m.mountLockScene);
export const loadScenariosScene = () =>
  import('./scenariosScene').then((m) => m.mountScenariosScene);
export const loadRitualPad = () => import('./ritualPad').then((m) => m.mountRitualPad);

/** Отложить до простоя главного потока (после первой отрисовки). */
export function whenIdle(cb: () => void): () => void {
  const w = window as Window & {
    requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number;
    cancelIdleCallback?: (id: number) => void;
  };
  if (w.requestIdleCallback) {
    const id = w.requestIdleCallback(cb, { timeout: 800 });
    return () => w.cancelIdleCallback?.(id);
  }
  const id = window.setTimeout(cb, 150);
  return () => window.clearTimeout(id);
}
