import { describe, expect, it } from 'vitest';
import { log2BigInt, strengthLevel } from '../src/entropy';
import { InvalidOptionsError } from '../src/errors';

describe('entropy: log2 of BigInt (ФТ-02.3: error ≤ 1e-9 bit)', () => {
  it('is exact for powers of two', () => {
    expect(log2BigInt(1n)).toBe(0);
    expect(log2BigInt(2n ** 1000n)).toBe(1000);
  });

  it.each([
    [3n, 500],
    [62n, 256],
    [89n, 256],
    [10n, 12],
    [7n, 3],
  ])('log2(%i^%i) = n·log2(base) within 1e-9', (base, exp) => {
    expect(Math.abs(log2BigInt(base ** BigInt(exp)) - exp * Math.log2(Number(base)))).toBeLessThan(
      1e-9,
    );
  });

  it('handles zero and negative', () => {
    expect(log2BigInt(0n)).toBe(-Infinity);
    expect(() => log2BigInt(-1n)).toThrow(InvalidOptionsError);
  });
});

describe('entropy: levels (ФТ-09.1)', () => {
  it.each([
    [0, 'very-weak'],
    [27.99, 'very-weak'],
    [28, 'weak'],
    [35.99, 'weak'],
    [36, 'medium'],
    [59.99, 'medium'],
    [60, 'strong'],
    [79.99, 'strong'],
    [80, 'very-strong'],
    [Number.NaN, 'very-weak'],
  ] as const)('%d bits → %s', (bits, level) => {
    expect(strengthLevel(bits)).toBe(level);
  });
});
