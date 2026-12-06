import { InvalidOptionsError } from './errors';

/**
 * log₂ от неотрицательного BigInt (ТЗ §9.3, п. 3): по битовой длине и старшим 53 битам.
 * Погрешность — порядка 10⁻¹⁵ бит (требование ≤ 10⁻⁹). log2(0) = -Infinity.
 */
export function log2BigInt(value: bigint): number {
  if (value < 0n) throw new InvalidOptionsError('negative', 'log2 of a negative number');
  if (value === 0n) return -Infinity;
  const bits = value.toString(2).length;
  if (bits <= 53) return Math.log2(Number(value));
  const shift = bits - 53;
  return Math.log2(Number(value >> BigInt(shift))) + shift;
}

/** Уровни стойкости (ФТ-09.1; пороги — рекомендация ТЗ, docs/spec/levels.md, ждут утверждения). */
export type StrengthLevel = 'very-weak' | 'weak' | 'medium' | 'strong' | 'very-strong';

export const LEVEL_THRESHOLDS: Readonly<Record<Exclude<StrengthLevel, 'very-weak'>, number>> =
  Object.freeze({ weak: 28, medium: 36, strong: 60, 'very-strong': 80 });

export function strengthLevel(bits: number): StrengthLevel {
  if (!(bits >= LEVEL_THRESHOLDS.weak)) return 'very-weak';
  if (bits < LEVEL_THRESHOLDS.medium) return 'weak';
  if (bits < LEVEL_THRESHOLDS.strong) return 'medium';
  if (bits < LEVEL_THRESHOLDS['very-strong']) return 'strong';
  return 'very-strong';
}

/** Итог генерации (контракт ТЗ §9.2). */
export interface Generated {
  readonly value: string;
  readonly entropyBits: number;
  /** `lower-bound` — точный расчёт недоступен, показана нижняя граница (ФТ-02.4). */
  readonly entropyNote: 'exact' | 'lower-bound';
  /** Что вошло в оценку — машинные коды для UI (ФТ-06.4). */
  readonly contributions: readonly string[];
  /** Предупреждения для UI (коды), например `low-entropy`, `few-variants`. */
  readonly warnings: readonly string[];
}

/** Оценка без генерации — для показа до нажатия «Сгенерировать» (ФТ-03.4). */
export interface Estimate {
  readonly entropyBits: number;
  readonly entropyNote: 'exact' | 'lower-bound';
  readonly level: StrengthLevel;
  /** Точное число допустимых значений (или нижняя граница). */
  readonly count: bigint;
  readonly contributions: readonly string[];
  readonly warnings: readonly string[];
}
