// Строгая CSP без 'unsafe-eval' (НФТ-БЕЗ-03): официальный модуль Pixi со статическими функциями
// синхронизации вместо new Function.
import 'pixi.js/unsafe-eval';
import { Application } from 'pixi.js';
import { QUALITY_PRESETS } from './quality';
import type { Quality } from './types';

/**
 * Pixi.js всегда на Canvas 2D-рендерере: в продукте ровно один WebGL-контекст — у сцены замка
 * (ФТ-16.4, ADR-010). Если Pixi вдруг выбрал не canvas — уничтожаем и уходим в fallback.
 */
export async function createCanvasApp(host: HTMLElement, quality: Quality): Promise<Application> {
  const preset = QUALITY_PRESETS[quality];
  const app = new Application();
  await app.init({
    preference: 'canvas',
    backgroundAlpha: 0,
    antialias: preset.antialias,
    resolution: Math.min(window.devicePixelRatio || 1, preset.dprMax),
    autoDensity: true,
    autoStart: false,
    resizeTo: host,
    sharedTicker: false,
    // Канвас — украшение: без собственной клавиатурной доступности Pixi (не создаёт фокусируемых
    // оверлеев по Tab, ФТ-16.11) и без обработки событий указателя (их слушает DOM).
    accessibilityOptions: { enabledByDefault: false, activateOnTab: false },
    eventFeatures: { move: false, globalMove: false, click: false, wheel: false },
  });
  if (app.renderer.name !== 'canvas') {
    app.destroy(true);
    throw new Error('pixi: unexpected renderer');
  }
  app.ticker.maxFPS = preset.fps;
  const canvas = app.canvas;
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.display = 'block';
  canvas.style.width = '100%';
  canvas.style.height = '100%';
  host.appendChild(canvas);
  return app;
}
