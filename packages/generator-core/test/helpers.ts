import { createCipheriv, createHash } from 'node:crypto';
import type { RandomSource } from '../src/rng';

/**
 * Детерминированный источник для тестов (ТСТ-02): AES-256-CTR с ключом SHA-256(seed).
 * Только для тестов; в продукте единственный источник — crypto.getRandomValues.
 */
export class DeterministicSource implements RandomSource {
  private readonly cipher;
  constructor(seed: string) {
    const key = createHash('sha256').update(seed).digest();
    this.cipher = createCipheriv('aes-256-ctr', key, Buffer.alloc(16));
  }

  getRandomValues<T extends ArrayBufferView>(array: T): T {
    const bytes = this.cipher.update(Buffer.alloc(array.byteLength));
    new Uint8Array(array.buffer, array.byteOffset, array.byteLength).set(bytes);
    return array;
  }
}

/** Источник с заданной последовательностью Uint32; остаток буфера заполняется `fill`. */
export class ScriptedSource implements RandomSource {
  calls = 0;
  constructor(
    private readonly values: number[],
    private readonly fill = 0,
  ) {}

  getRandomValues<T extends ArrayBufferView>(array: T): T {
    this.calls++;
    const view = new Uint32Array(array.buffer, array.byteOffset, array.byteLength / 4);
    for (let i = 0; i < view.length; i++) view[i] = this.values.shift() ?? this.fill;
    return array;
  }
}

/**
 * Критическое значение χ² для уровня значимости ≈ 10⁻⁶ (одностороннее z = 4.7534)
 * по приближению Уилсона–Хилферти. Порог ложного срабатывания ≤ 10⁻⁶ (ТСТ-02).
 */
export function chiSquareCritical(df: number, z = 4.7534): number {
  const a = 2 / (9 * df);
  return df * (1 - a + z * Math.sqrt(a)) ** 3;
}

export function chiSquare(
  observed: ArrayLike<number>,
  expected: number | ArrayLike<number>,
): number {
  let x = 0;
  for (let i = 0; i < observed.length; i++) {
    const e = typeof expected === 'number' ? expected : (expected[i] as number);
    const d = (observed[i] as number) - e;
    x += (d * d) / e;
  }
  return x;
}

/** Все строки длины `length` над алфавитом (для сверки полным перебором). */
export function* allStrings(alphabet: readonly string[], length: number): Generator<string[]> {
  const idx = new Array<number>(length).fill(0);
  if (length === 0) {
    yield [];
    return;
  }
  for (;;) {
    yield idx.map((i) => alphabet[i] as string);
    let p = length - 1;
    while (p >= 0 && idx[p] === alphabet.length - 1) idx[p--] = 0;
    if (p < 0) return;
    idx[p] = (idx[p] as number) + 1;
  }
}
