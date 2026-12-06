import { LimitError } from './errors';

/**
 * Технические пределы ядра (ФТ-03.2). Значения — рекомендация ТЗ по О-02,
 * **ждут решения владельца** (ADR-007). Массовая генерация 10–1000 — решение владельца Р-11.
 */
export const LIMITS = Object.freeze({
  /** Минимум фактически равен max(1, число обязательных наборов) — проверяется в `password`. */
  password: Object.freeze({ min: 1, max: 256 }),
  pin: Object.freeze({ min: 4, max: 12 }),
  words: Object.freeze({ min: 1, max: 32 }),
  bulk: Object.freeze({ min: 10, max: 1000 }),
  template: Object.freeze({ maxLength: 256 }),
  rulesText: Object.freeze({ maxLength: 4000 }),
  checkInput: Object.freeze({ maxLength: 256 }),
  /** Максимум наборов символов в одной конфигурации (включения-исключения по 2^k подмножествам). */
  sets: Object.freeze({ max: 16 }),
  /** Максимум кодпоинтов в своём наборе символов. */
  customSet: Object.freeze({ maxChars: 1024 }),
  /** Максимум слов в словаре фраз. */
  wordlist: Object.freeze({ maxWords: 200_000 }),
} as const);

/**
 * Проверяет, что `value` — целое число в [min, max]. Иначе `LimitError`.
 * Отвергает NaN, ±Infinity, дробные, нечисловые значения (ПР-03.1).
 */
export function assertIntInRange(value: unknown, min: number, max: number, field: string): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) {
    throw new LimitError('out-of-range', `${field} must be an integer in [${min}, ${max}]`, {
      field,
      min,
      max,
    });
  }
  return value;
}
