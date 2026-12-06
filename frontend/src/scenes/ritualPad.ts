import { Graphics } from 'pixi.js';
import { createCanvasApp } from './pixiApp';
import { QUALITY_PRESETS } from './quality';
import type { RitualPadHandle, RitualPadInput, SceneOptions } from './types';

/**
 * След на площадке ритуала (ФТ-20, дизайн «Пульт»). Получает только координаты-числа для отрисовки;
 * сами отсчёты пула собирает React-компонент в памяти и сюда не передаёт ни зерно, ни пароль.
 * Чистое украшение: на случайность не влияет.
 */
const COLOR = { light: 0xff5a1f, dark: 0xff6a2b } as const;
const LIFE_MS = 700;

export async function mountRitualPad(
  host: HTMLElement,
  initial: RitualPadInput,
  opts: SceneOptions,
): Promise<RitualPadHandle> {
  const app = await createCanvasApp(host, opts.quality);
  const max = QUALITY_PRESETS[opts.quality].trail;
  const g = new Graphics();
  app.stage.addChild(g);
  let input = initial;
  let animate = opts.animate;
  let pts: { x: number; y: number; t: number }[] = [];
  let disposed = false;

  const draw = () => {
    const now = performance.now();
    pts = pts.filter((p) => now - p.t < LIFE_MS);
    g.clear();
    for (const p of pts) {
      const a = 1 - (now - p.t) / LIFE_MS;
      g.circle(p.x, p.y, 2 + 5 * a).fill({ color: COLOR[input.theme], alpha: 0.55 * a });
    }
    app.render();
    if (!pts.length) app.ticker.stop();
  };
  app.ticker.add(() => {
    if (!disposed) draw();
  });
  const ro = new ResizeObserver(() => app.resize());
  ro.observe(host);

  return {
    addPoint(x, y) {
      if (!animate || !Number.isFinite(x) || !Number.isFinite(y)) return;
      pts.push({ x, y, t: performance.now() });
      if (pts.length > max) pts.splice(0, pts.length - max);
      if (!document.hidden) app.ticker.start();
    },
    reset() {
      pts = [];
      g.clear();
      app.render();
    },
    update(next) {
      input = next;
    },
    setAnimate(a) {
      animate = a;
      if (!a) {
        pts = [];
        g.clear();
        app.render();
        app.ticker.stop();
      }
    },
    dispose() {
      disposed = true;
      ro.disconnect();
      app.ticker.stop();
      app.destroy(true, { children: true });
    },
  };
}
