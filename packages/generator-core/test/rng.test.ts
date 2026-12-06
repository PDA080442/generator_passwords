import { describe, expect, it, vi } from 'vitest';
import { InvalidOptionsError, UnsupportedEnvironmentError } from '../src/errors';
import { Random, randomIndex, shuffle, systemRandomSource } from '../src/rng';
import { ScriptedSource, DeterministicSource, chiSquare, chiSquareCritical } from './helpers';

const TWO32 = 2 ** 32;

describe('rng: randomIndex rejection sampling (ФТ-01.2, ПР-01.3)', () => {
  it('rejects values from the tail 2^32 mod n', () => {
    // n = 3: 2^32 mod 3 = 1 → limit = 2^32 − 1, значение 0xFFFFFFFF отбрасывается.
    const src = new ScriptedSource([0xffffffff, 5]);
    expect(randomIndex(3, src)).toBe(5 % 3);
  });

  it('accepts the largest value below the limit', () => {
    const limit = TWO32 - (TWO32 % 10);
    expect(randomIndex(10, new ScriptedSource([limit - 1]))).toBe((limit - 1) % 10);
    // Первые 6 значений хвоста (limit … 2^32−1) отбрасываются.
    expect(randomIndex(10, new ScriptedSource([limit, limit + 5, 7]))).toBe(7);
  });

  it('supports n = 2^32 and n = 1', () => {
    expect(randomIndex(TWO32, new ScriptedSource([0xfffffffe]))).toBe(0xfffffffe);
    expect(randomIndex(1, new ScriptedSource([123]))).toBe(0);
  });

  it.each([0, -1, 1.5, Number.NaN, Infinity, TWO32 + 1])('throws for n = %s', (n) => {
    expect(() => randomIndex(n, new ScriptedSource([]))).toThrow(InvalidOptionsError);
  });

  it('reads random values in batches', () => {
    const src = new ScriptedSource([], 7);
    const r = new Random(src);
    for (let i = 0; i < 256; i++) r.index(10);
    expect(src.calls).toBe(1);
    r.index(10);
    expect(src.calls).toBe(2);
  });
});

describe('rng: uniformity, χ² with false-positive rate ≤ 1e-6 (ПР-01.4, ТСТ-02)', () => {
  it.each([3, 7, 10, 62, 94])('randomIndex(%i) is uniform on 1e6 deterministic samples', (n) => {
    const r = new Random(new DeterministicSource(`uniform-${n}`));
    const samples = 1_000_000;
    const counts = new Array<number>(n).fill(0);
    for (let i = 0; i < samples; i++) counts[r.index(n)]!++;
    expect(chiSquare(counts, samples / n)).toBeLessThan(chiSquareCritical(n - 1));
  });

  it('live crypto.getRandomValues: light uniformity check', () => {
    const r = new Random(); // globalThis.crypto
    const n = 94;
    const samples = 200_000;
    const counts = new Array<number>(n).fill(0);
    for (let i = 0; i < samples; i++) counts[r.index(n)]!++;
    expect(chiSquare(counts, samples / n)).toBeLessThan(chiSquareCritical(n - 1));
  });

  it('a modulo-biased index would be detected (sanity of the test itself)', () => {
    // 8-битный источник с `x mod 94` смещён: младшие 68 значений получают на 1/3 больше веса.
    const src = new DeterministicSource('biased');
    const byte = new Uint8Array(1);
    const n = 94;
    const samples = 1_000_000;
    const counts = new Array<number>(n).fill(0);
    for (let i = 0; i < samples; i++) counts[src.getRandomValues(byte)[0]! % n]!++;
    expect(chiSquare(counts, samples / n)).toBeGreaterThan(chiSquareCritical(n - 1));
  });
});

describe('rng: Fisher–Yates shuffle (ФТ-01.3)', () => {
  it('returns a permutation and does not mutate input', () => {
    const input = ['a', 'b', 'c', 'd', 'e'];
    const out = shuffle(input, new DeterministicSource('perm'));
    expect(out.slice().sort()).toEqual(input);
    expect(input).toEqual(['a', 'b', 'c', 'd', 'e']);
  });

  it('all 24 permutations of 4 elements are equally likely', () => {
    const r = new Random(new DeterministicSource('shuffle'));
    const counts = new Map<string, number>();
    const samples = 240_000;
    for (let i = 0; i < samples; i++) {
      const key = r.shuffle([0, 1, 2, 3]).join('');
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    expect(counts.size).toBe(24);
    expect(chiSquare([...counts.values()], samples / 24)).toBeLessThan(chiSquareCritical(23));
  });
});

describe('rng: environment (ФТ-01.6)', () => {
  it('throws UnsupportedEnvironmentError without crypto.getRandomValues', () => {
    vi.stubGlobal('crypto', undefined);
    try {
      expect(() => systemRandomSource()).toThrow(UnsupportedEnvironmentError);
      expect(() => new Random()).toThrow(UnsupportedEnvironmentError);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
