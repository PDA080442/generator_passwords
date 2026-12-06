import type { Quality } from './types';

/**
 * Графические пресеты (ФТ-16.8, НФТ-ПР-06). Значения документированы в `docs/design/scenes.md`.
 */
export interface QualityPreset {
  readonly fps: number;
  readonly dprMax: number;
  readonly antialias: boolean;
  /** Сегментов окружности диска. */
  readonly radialSegments: number;
  /** Максимум зубцов, рисуемых на диске (остальное — в легенде числом). */
  readonly maxTeeth: number;
  /** Карта окружения для металла (PMREM) — только среднее/высокое. */
  readonly environment: boolean;
  /** Частиц в следе ритуала. */
  readonly trail: number;
}

export const QUALITY_PRESETS: Readonly<Record<Quality, QualityPreset>> = {
  low: {
    fps: 30,
    dprMax: 1,
    antialias: false,
    radialSegments: 32,
    maxTeeth: 48,
    environment: false,
    trail: 60,
  },
  medium: {
    fps: 45,
    dprMax: 1.5,
    antialias: true,
    radialSegments: 48,
    maxTeeth: 96,
    environment: true,
    trail: 140,
  },
  high: {
    fps: 60,
    dprMax: 2,
    antialias: true,
    radialSegments: 64,
    maxTeeth: 128,
    environment: true,
    trail: 260,
  },
};

export interface DeviceHints {
  deviceMemory?: number | undefined;
  hardwareConcurrency?: number | undefined;
  saveData?: boolean | undefined;
  devicePixelRatio?: number | undefined;
  /** Строка рендерера WebGL (`UNMASKED_RENDERER_WEBGL`), если доступна. */
  gpu?: string | undefined;
}

export function readDeviceHints(): DeviceHints {
  if (typeof navigator === 'undefined') return {};
  const nav = navigator as Navigator & {
    deviceMemory?: number;
    connection?: { saveData?: boolean };
  };
  return {
    deviceMemory: nav.deviceMemory,
    hardwareConcurrency: nav.hardwareConcurrency,
    saveData: nav.connection?.saveData,
    devicePixelRatio: typeof window === 'undefined' ? 1 : window.devicePixelRatio,
  };
}

/** Слишком слабое устройство или экономия трафика → сразу статичный fallback (ФТ-16.6). */
export function isWeakDevice(h: DeviceHints): boolean {
  return h.saveData === true || (h.deviceMemory !== undefined && h.deviceMemory <= 2);
}

/** Начальный пресет по возможностям устройства; затем уточняется по первым кадрам. */
export function detectQuality(h: DeviceHints): Quality {
  if (h.gpu && /swiftshader|llvmpipe|software|basic render/i.test(h.gpu)) return 'low';
  const mem = h.deviceMemory ?? 8;
  const cores = h.hardwareConcurrency ?? 4;
  if (mem <= 4 || cores <= 4) return 'low';
  if (mem >= 8 && cores >= 8) return 'high';
  return 'medium';
}

/** Понижение по среднему времени кадра первых кадров анимации. */
export function downgradeByFrameTime(q: Quality, avgMs: number): Quality {
  if (avgMs <= 40) return q;
  return q === 'high' ? 'medium' : 'low';
}

/** Отображаемое число зубцов при логарифмической шкале: не больше предела пресета. */
export function visibleTeeth(teeth: number, q: Quality): number {
  if (!Number.isFinite(teeth) || teeth < 2) return 2;
  return Math.min(Math.round(teeth), QUALITY_PRESETS[q].maxTeeth);
}

export const MAX_DISCS = 32;

/**
 * Детерминированный «поворот» диска для анимации генерации: последовательность Вейля по номеру
 * генерации и индексу диска. Не зависит от пароля и не является источником случайности.
 */
export function discAngle(spin: number, i: number): number {
  const x = spin * 0.6180339887498949 + i * 0.41421356237309515;
  return (x - Math.floor(x)) * Math.PI * 2;
}
