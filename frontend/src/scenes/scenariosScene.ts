import { Graphics } from 'pixi.js';
import { createCanvasApp } from './pixiApp';
import type { Quality, ScenariosSceneInput, SceneHandle, SceneOptions } from './types';

/**
 * Сцена B «Шкала сценариев» (ФТ-16.2): 4 строки × 34 деления, 1 деление = ×10 секунд (log₁₀).
 * Подписи, времена и метки «1 год»/«возраст Вселенной» — DOM-оверлей в React, здесь только графика.
 * Анимации: плавный переход ≤300 мс и одиночная «вспышка» последнего деления (без мигания > 3 Гц).
 */
export const SEGMENTS = 34;
const TRANSITION_MS = 300;
const PULSE_MS = 600;
const ROW_GAP = 10;

const COLORS = {
  light: { on: 0xff5a1f, off: 0xd8d3c6, glow: 0xff5a1f },
  dark: { on: 0xff6a2b, off: 0x3a3833, glow: 0xff6a2b },
} as const;

/** Сколько делений «горит» для log₁₀ секунд (0…34). */
export function litSegments(log10Seconds: number): number {
  if (!Number.isFinite(log10Seconds)) return log10Seconds > 0 ? SEGMENTS : 0;
  return Math.max(0, Math.min(SEGMENTS, log10Seconds + 1));
}

export async function mountScenariosScene(
  host: HTMLElement,
  initial: ScenariosSceneInput,
  opts: SceneOptions,
): Promise<SceneHandle<ScenariosSceneInput>> {
  const quality: Quality = opts.quality;
  const app = await createCanvasApp(host, quality);
  const g = new Graphics();
  app.stage.addChild(g);
  let input = initial;
  let animate = opts.animate;
  let shown = input.log10Seconds.map(litSegments);
  let from = shown.slice();
  let target = shown.slice();
  let tStart = -1;
  let pulseStart = -1;
  let disposed = false;

  const draw = (pulseAlpha: number) => {
    const w = app.renderer.width / app.renderer.resolution;
    const h = app.renderer.height / app.renderer.resolution;
    const c = COLORS[input.theme];
    g.clear();
    // Раскладка совпадает с DOM-строками: строка 28 px + зазор 10 px (подписи — в DOM).
    const rows = Math.max(1, shown.length);
    const pitch = (h + ROW_GAP) / rows;
    const segW = w / SEGMENTS;
    const barH = 14;
    for (let r = 0; r < rows; r++) {
      const v = shown[r] ?? 0;
      const y = r * pitch + (pitch - ROW_GAP - barH) / 2;
      const full = Math.floor(v);
      for (let s = 0; s < SEGMENTS; s++) {
        const x = s * segW + 1;
        const on = s < full || (s === full && v - full > 0.5);
        const last = on && (s === full - 1 || s === full);
        g.rect(x, y, Math.max(1, segW - 3), barH).fill({
          color: on ? c.on : c.off,
          alpha: on ? (last ? 1 : 0.55) : 1,
        });
        if (last && pulseAlpha > 0) {
          g.rect(x - 2, y - 2, segW + 1, barH + 4).fill({
            color: c.glow,
            alpha: 0.35 * pulseAlpha,
          });
        }
      }
    }
    app.render();
    host.dataset.frames = String(Number(host.dataset.frames || 0) + 1);
  };

  const tick = () => {
    if (disposed) return;
    const now = performance.now();
    let busy = false;
    if (tStart >= 0) {
      const t = Math.min(1, (now - tStart) / TRANSITION_MS);
      shown = target.map((v, i) => (from[i] ?? 0) + (v - (from[i] ?? 0)) * (1 - (1 - t) ** 2));
      if (t >= 1) tStart = -1;
      else busy = true;
    }
    let pulse = 0;
    if (pulseStart >= 0) {
      const t = (now - pulseStart) / PULSE_MS;
      if (t >= 1) pulseStart = -1;
      else {
        pulse = 1 - t;
        busy = true;
      }
    }
    draw(pulse);
    if (!busy) app.ticker.stop();
  };
  app.ticker.add(tick);

  const kick = () => {
    if (document.hidden) return;
    if (animate) app.ticker.start();
    else draw(0);
  };

  const onVisibility = () => {
    if (document.hidden) app.ticker.stop();
    else kick();
  };
  document.addEventListener('visibilitychange', onVisibility);
  const ro = new ResizeObserver(() => {
    app.resize();
    draw(0);
  });
  ro.observe(host);
  draw(0);

  return {
    update(next) {
      const prev = input;
      input = next;
      target = next.log10Seconds.map(litSegments);
      if (animate) {
        from = shown.slice();
        tStart = performance.now();
        if (next.pulse !== prev.pulse) pulseStart = tStart;
      } else {
        shown = target.slice();
      }
      kick();
    },
    setAnimate(a) {
      animate = a;
      if (!a) {
        tStart = pulseStart = -1;
        shown = target.slice();
        app.ticker.stop();
        draw(0);
      }
    },
    dispose() {
      disposed = true;
      ro.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
      app.ticker.stop();
      app.destroy(true, { children: true });
    },
  };
}
