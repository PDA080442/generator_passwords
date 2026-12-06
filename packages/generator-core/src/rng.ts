import { InvalidOptionsError, UnsupportedEnvironmentError } from './errors';

/**
 * Источник случайности (ФТ-01.5). По умолчанию — `globalThis.crypto`; в тестах внедряется детерминированный.
 * Единственный разрешённый источник в продукте — `crypto.getRandomValues` (ИНВ-03).
 */
export interface RandomSource {
  getRandomValues<T extends ArrayBufferView>(array: T): T;
}

const TWO_POW_32 = 0x1_0000_0000;
const BUFFER_WORDS = 256; // 1 КБ за вызов (< 65 536 байт — предел getRandomValues)

/** Системный CSPRNG. Без secure context — `UnsupportedEnvironmentError`, без запасного источника (ФТ-01.6). */
export function systemRandomSource(): RandomSource {
  const c = (globalThis as { crypto?: Partial<RandomSource> }).crypto;
  if (!c || typeof c.getRandomValues !== 'function') {
    throw new UnsupportedEnvironmentError(
      'no-csprng',
      'crypto.getRandomValues is unavailable (secure context required); generation is disabled',
    );
  }
  return c as RandomSource;
}

/**
 * Генератор индексов поверх `RandomSource`: читает Uint32 пачками,
 * выбор индекса — rejection sampling без смещения по модулю (ТЗ §9.3, п. 1).
 */
export class Random {
  private readonly source: RandomSource;
  private readonly buffer = new Uint32Array(BUFFER_WORDS);
  private position = BUFFER_WORDS;

  constructor(source?: RandomSource) {
    this.source = source ?? systemRandomSource();
  }

  /** Следующее равномерное 32-битное беззнаковое число. */
  nextUint32(): number {
    if (this.position >= BUFFER_WORDS) {
      this.source.getRandomValues(this.buffer);
      this.position = 0;
    }
    return this.buffer[this.position++] as number;
  }

  /**
   * Равномерный индекс из [0, n), 1 ≤ n ≤ 2^32 (ФТ-01.2).
   * `limit = 2^32 − (2^32 mod n)`; значения `x ≥ limit` отбрасываются; результат `x mod n`.
   */
  index(n: number): number {
    if (!Number.isInteger(n) || n < 1 || n > TWO_POW_32) {
      throw new InvalidOptionsError('bad-range', 'randomIndex: n must be an integer in [1, 2^32]', {
        n: String(n),
      });
    }
    if (n === 1) return 0;
    const limit = TWO_POW_32 - (TWO_POW_32 % n);
    for (;;) {
      const x = this.nextUint32();
      if (x < limit) return x % n;
    }
  }

  /** Случайный элемент массива. */
  pick<T>(items: readonly T[]): T {
    return items[this.index(items.length)] as T;
  }

  /** Fisher–Yates на этом же источнике (ФТ-01.3). Возвращает новый массив. */
  shuffle<T>(items: readonly T[]): T[] {
    const a = items.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = this.index(i + 1);
      const tmp = a[i] as T;
      a[i] = a[j] as T;
      a[j] = tmp;
    }
    return a;
  }
}

/** Равномерный индекс из [0, n) — удобная обёртка над `Random#index`. */
export function randomIndex(n: number, source?: RandomSource): number {
  return new Random(source).index(n);
}

/** Перемешивание Fisher–Yates — удобная обёртка над `Random#shuffle`. */
export function shuffle<T>(items: readonly T[], source?: RandomSource): T[] {
  return new Random(source).shuffle(items);
}
