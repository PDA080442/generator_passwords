/**
 * Контракт сцен (ФТ-16.3, ДТ-12, ИНВ-07, ПР-16.7): сцены получают **только числа и безопасные
 * перечисления** (тема, качество). Ни строк пароля, ни произвольных строк вообще: тип `SceneSafe`
 * запрещает поле типа `string` на уровне компилятора, а ESLint запрещает сценам импортировать что-либо,
 * кроме `three`, `pixi.js` и соседних модулей `scenes/`.
 */
export type Theme = 'light' | 'dark';
export type Quality = 'low' | 'medium' | 'high';

type SafeValue = number | boolean | Theme | Quality | readonly number[];

/** `true`, если у всех полей безопасные типы (и ни одно не является «просто string»). */
export type IsSceneSafe<T> = {
  [K in keyof T]-?: string extends T[K] ? false : T[K] extends SafeValue ? true : false;
}[keyof T] extends true
  ? true
  : false;

/** Сцена A «Вал замка» (Three.js): «пространство вариантов» L дисков × A зубцов. */
export interface LockSceneInput {
  /** Число дисков = длина (символов, слов, токенов). */
  readonly discs: number;
  /** Вариантов на диск: размер алфавита (или 2^(бит/дисков), если алфавита нет). */
  readonly teeth: number;
  /** Энтропия, бит (log₂ числа вариантов) — тот же источник, что и панель. */
  readonly bits: number;
  /** Номер генерации (счётчик «Ещё») — только для анимации поворота дисков; не зависит от пароля. */
  readonly spin: number;
  readonly theme: Theme;
}

/** Сцена B «Шкала сценариев» (Pixi.js): log₁₀ секунд по четырём сценариям ФТ-09. */
export interface ScenariosSceneInput {
  readonly log10Seconds: readonly number[];
  /** Счётчик генераций/копирований — короткий отклик (одна вспышка, без мигания). */
  readonly pulse: number;
  readonly theme: Theme;
}

/** Площадка ритуала (Pixi.js): только тема; точки передаются числами через `addPoint`. */
export interface RitualPadInput {
  readonly theme: Theme;
}

export interface SceneOptions {
  readonly quality: Quality;
  /** Анимация разрешена (эффекты включены и нет `prefers-reduced-motion`). */
  readonly animate: boolean;
  /** Сцена недоступна (ошибка, потеря контекста) — показать статичный fallback (ФТ-16.6). */
  readonly onFallback: (reason: FallbackReason) => void;
  /** Пресет выбран автоматически: сцене разрешено понизить его (ФТ-16.8). */
  readonly autoQuality?: boolean;
  /** Автопонижение качества по первым кадрам (ФТ-16.8). */
  readonly onQuality?: (q: Quality) => void;
}

export type FallbackReason = 'no-webgl' | 'context-lost' | 'load-error' | 'weak-device';

export interface SceneHandle<I> {
  update(input: I): void;
  setAnimate(animate: boolean): void;
  dispose(): void;
}

export interface RitualPadHandle extends SceneHandle<RitualPadInput> {
  addPoint(x: number, y: number): void;
  reset(): void;
}

// Проверки контракта на этапе компиляции (ПР-16.7).
const lockSafe: IsSceneSafe<LockSceneInput> = true;
const scenSafe: IsSceneSafe<ScenariosSceneInput> = true;
const padSafe: IsSceneSafe<RitualPadInput> = true;
export const SCENE_CONTRACT_OK = lockSafe && scenSafe && padSafe;
