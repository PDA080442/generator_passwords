import { createHash } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import {
  Random,
  RitualPool,
  RitualStream,
  STANDARD_SETS,
  estimatePassword,
  generatePassword,
  sha256,
  withRitual,
} from '../src';
import { DeterministicSource } from './helpers';

const hex = (b: Uint8Array) => Buffer.from(b).toString('hex');

describe('sha256 (FIPS 180-4 vectors)', () => {
  it('matches NIST and node:crypto', () => {
    expect(hex(sha256(new Uint8Array()))).toBe(
      'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    );
    expect(hex(sha256(new TextEncoder().encode('abc')))).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
    const src = new DeterministicSource('sha');
    for (const len of [1, 55, 56, 63, 64, 65, 119, 1000, 4097]) {
      const d = src.getRandomValues(new Uint8Array(len));
      expect(hex(sha256(d)), String(len)).toBe(createHash('sha256').update(d).digest('hex'));
    }
  });
});

describe('ritual (ФТ-20, ДТ-10)', () => {
  it('ПР-20.1: ritual path still calls the base CSPRNG and only XORs the stream on top', () => {
    const seed = new Uint8Array(32).fill(7);
    const base = new DeterministicSource('base');
    const spy = vi.spyOn(base, 'getRandomValues');
    const mixed = withRitual(base, seed);
    const out = mixed.getRandomValues(new Uint8Array(100));
    expect(spy).toHaveBeenCalledTimes(1);
    const plain = new DeterministicSource('base').getRandomValues(new Uint8Array(100));
    const stream = new RitualStream(seed);
    for (let i = 0; i < 100; i++) expect(out[i]).toBe((plain[i] as number) ^ stream.next());
    // Поток = SHA-256(seed ‖ counter_be32).
    const first = createHash('sha256')
      .update(Buffer.concat([Buffer.from(seed), Buffer.from([0, 0, 0, 0])]))
      .digest();
    const s2 = new RitualStream(seed);
    expect(Array.from({ length: 32 }, () => s2.next())).toEqual([...first]);
  });

  it('ПР-20.2: zero and constant pools keep randomIndex uniform (χ²)', () => {
    for (const seed of [
      new Uint8Array(32),
      new Uint8Array(32).fill(0xff),
      new RitualPool().seed(),
    ]) {
      const rnd = new Random(withRitual(new DeterministicSource('chi-' + seed[0]), seed));
      const k = 10;
      const n = 100_000;
      const counts = new Array<number>(k).fill(0);
      for (let i = 0; i < n; i++) counts[rnd.index(k)]!++;
      const exp = n / k;
      const chi2 = counts.reduce((s, c) => s + (c - exp) ** 2 / exp, 0);
      // df = 9, p = 0.001 → 27.88
      expect(chi2).toBeLessThan(27.88);
    }
  });

  it('ПР-20.6 (ядро): estimate is identical with and without the ritual', () => {
    const o = {
      length: 16,
      sets: [STANDARD_SETS.lower, STANDARD_SETS.upper, STANDARD_SETS.digits],
      requireEachSet: true,
      excludeAmbiguous: false,
      excludeChars: '',
    };
    const plain = generatePassword(o, new DeterministicSource('a'));
    const mixed = generatePassword(
      o,
      withRitual(new DeterministicSource('a'), new Uint8Array(32).fill(3)),
    );
    expect(mixed.entropyBits).toBe(plain.entropyBits);
    expect(mixed.entropyBits).toBe(estimatePassword(o).entropyBits);
    expect(mixed.value).not.toBe(plain.value);
    expect(mixed.value).toHaveLength(16);
  });

  it('pool: seed depends on samples, ring buffer keeps the last N, clear wipes', () => {
    const a = new RitualPool(4);
    const b = new RitualPool(4);
    expect(hex(a.seed())).toBe(hex(b.seed()));
    a.add(1, 2, 3, 0.5);
    expect(a.size).toBe(1);
    expect(hex(a.seed())).not.toBe(hex(b.seed()));
    for (let i = 0; i < 10; i++) {
      a.add(i, i, i);
      b.add(i, i, i);
    }
    expect(a.size).toBe(4);
    expect(hex(a.seed())).toBe(hex(b.seed()));
    a.add(NaN, Infinity, -Infinity);
    a.clear();
    expect(a.size).toBe(0);
    expect(hex(a.seed())).toBe(hex(new RitualPool(4).seed()));
    const s = new RitualStream(new Uint8Array(32));
    s.next();
    s.wipe();
  });
});
