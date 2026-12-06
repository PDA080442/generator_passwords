/**
 * Точки ленивой загрузки сцен (ФТ-16.5, НФТ-ПР-04): Three.js и Pixi.js не входят в первый чанк.
 * Импортируются только после интерактивности (requestIdleCallback) и только если эффекты разрешены.
 */
export const loadLockScene = () => import('./lockScene').then((m) => m.mountLockScene);
export const loadScenariosScene = () =>
  import('./scenariosScene').then((m) => m.mountScenariosScene);
export const loadRitualPad = () => import('./ritualPad').then((m) => m.mountRitualPad);

/**
 * Отложить до простоя главного потока после полной загрузки страницы (событие `load`). Тяжёлые
 * чанки сцен не конкурируют с гидратацией и первым вводом (Lighthouse TBT/INP, Э9).
 */
export function whenIdle(cb: () => void): () => void {
  const w = window as Window & {
    requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number;
    cancelIdleCallback?: (id: number) => void;
  };
  let cancel = () => {};
  const schedule = () => {
    if (w.requestIdleCallback) {
      const id = w.requestIdleCallback(cb, { timeout: 2000 });
      cancel = () => w.cancelIdleCallback?.(id);
    } else {
      const id = window.setTimeout(cb, 300);
      cancel = () => window.clearTimeout(id);
    }
  };
  if (document.readyState === 'complete') {
    schedule();
  } else {
    const onLoad = () => schedule();
    window.addEventListener('load', onLoad, { once: true });
    cancel = () => window.removeEventListener('load', onLoad);
  }
  return () => cancel();
}
