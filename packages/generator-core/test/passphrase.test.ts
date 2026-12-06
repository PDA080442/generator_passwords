import { describe, expect, it } from 'vitest';
import { InvalidOptionsError, LimitError } from '../src/errors';
import {
  PASSPHRASE_SYMBOLS,
  estimatePassphrase,
  generatePassphrase,
  type PassphraseOptions,
  type Wordlist,
} from '../src/passphrase';
import { DeterministicSource, chiSquare, chiSquareCritical } from './helpers';

// Тестовый словарь (настоящие словари EFF / RU подключаются в Э6).
const EN: Wordlist = {
  id: 'test-en',
  language: 'en',
  words: Array.from({ length: 50 }, (_, i) => `word${String.fromCharCode(97 + (i % 26))}${i}`),
};
const opts = (o: Partial<PassphraseOptions>): PassphraseOptions => ({
  words: 5,
  wordlist: EN,
  separator: '-',
  capitalization: 'none',
  addDigit: false,
  addSymbol: false,
  ...o,
});

describe('passphrase: words and uniformity (ПР-06.1)', () => {
  it('every word belongs to the wordlist; distribution is uniform (χ²)', () => {
    const r = new DeterministicSource('phrase');
    const counts = new Map(EN.words.map((w) => [w, 0]));
    const calls = 20_000;
    for (let i = 0; i < calls; i++) {
      const v = generatePassphrase(opts({ words: 32 }), r).value;
      for (const w of v.split('-')) {
        expect(counts.has(w)).toBe(true);
        counts.set(w, (counts.get(w) as number) + 1);
      }
    }
    expect(chiSquare([...counts.values()], (calls * 32) / 50)).toBeLessThan(chiSquareCritical(49));
  });
});

describe('passphrase: entropy (ФТ-06.4, ПР-06.2, ПР-06.3)', () => {
  it('N words, wordlist M, no additions = N·log2(M)', () => {
    expect(estimatePassphrase(opts({ words: 6 })).entropyBits).toBeCloseTo(6 * Math.log2(50), 9);
  });

  it('deterministic first-letter capitalization adds nothing', () => {
    const e = estimatePassphrase(opts({ capitalization: 'first' }));
    expect(e.entropyBits).toBeCloseTo(5 * Math.log2(50), 9);
    expect(e.contributions).toContain('decoration:first-letter');
    expect(
      generatePassphrase(opts({ capitalization: 'first' }), new DeterministicSource('f')).value,
    ).toMatch(/^(Word[a-z]\d+-){4}Word[a-z]\d+$/);
  });

  it('random case: +1 bit per word', () => {
    expect(estimatePassphrase(opts({ capitalization: 'random' })).entropyBits).toBeCloseTo(
      5 * Math.log2(50) + 5,
      9,
    );
  });

  it('random digit: +log2(10) + log2(n)', () => {
    const e = estimatePassphrase(opts({ addDigit: true }));
    expect(e.entropyBits).toBeCloseTo(5 * Math.log2(50) + Math.log2(10) + Math.log2(5), 9);
    const letters: Wordlist = {
      id: 'letters',
      language: 'en',
      words: ['alpha', 'bravo', 'charlie', 'delta'],
    };
    const v = generatePassphrase(
      opts({ addDigit: true, wordlist: letters }),
      new DeterministicSource('d'),
    ).value;
    expect(v.replace(/\D/g, '')).toHaveLength(1);
    expect(v).toMatch(/^([a-z]+\d?-){4}[a-z]+\d?$/);
  });

  it('random symbol: +log2(|S|) + log2(n); all additions together', () => {
    const e = estimatePassphrase(
      opts({ addSymbol: true, addDigit: true, capitalization: 'random' }),
    );
    const expected =
      5 * Math.log2(50) +
      5 +
      Math.log2(10) +
      Math.log2(5) +
      Math.log2(PASSPHRASE_SYMBOLS.length) +
      Math.log2(5);
    expect(e.entropyBits).toBeCloseTo(expected, 9);
    const v = generatePassphrase(
      opts({ addSymbol: true, separator: '.' }),
      new DeterministicSource('s'),
    ).value;
    expect([...v].filter((ch) => PASSPHRASE_SYMBOLS.includes(ch)).length).toBe(1);
  });

  it('single word: position contributes 0 bits', () => {
    expect(estimatePassphrase(opts({ words: 1, addDigit: true })).entropyBits).toBeCloseTo(
      Math.log2(50) + Math.log2(10),
      9,
    );
  });
});

describe('passphrase: Russian «ё→е» (ФТ-06.3)', () => {
  const RU: Wordlist = {
    id: 'test-ru',
    language: 'ru',
    words: ['всё', 'все', 'ёж', 'еж', 'дом', 'Лес'],
  };

  it('dedupes after replacement and recomputes M', () => {
    expect(estimatePassphrase(opts({ wordlist: RU, words: 1 })).entropyBits).toBeCloseTo(
      Math.log2(6),
      9,
    );
    expect(
      estimatePassphrase(opts({ wordlist: RU, words: 1, yoToE: true })).entropyBits,
    ).toBeCloseTo(Math.log2(4), 9);
    const r = new DeterministicSource('yo');
    for (let i = 0; i < 200; i++) {
      expect(generatePassphrase(opts({ wordlist: RU, yoToE: true }), r).value).not.toMatch(/ё/);
    }
  });

  it('keeps Unicode words intact', () => {
    const v = generatePassphrase(
      opts({ wordlist: RU, separator: ' ' }),
      new DeterministicSource('u'),
    ).value;
    for (const w of v.split(' ')) expect(['всё', 'все', 'ёж', 'еж', 'дом', 'лес']).toContain(w);
  });
});

describe('passphrase: validation', () => {
  const r = new DeterministicSource('v');
  it.each([0, 33, 2.5, Number.NaN])('rejects words = %s', (words) => {
    expect(() => generatePassphrase(opts({ words }), r)).toThrow(LimitError);
  });

  it('rejects bad separators, wordlists and modes', () => {
    expect(() => generatePassphrase(opts({ separator: '--' }), r)).toThrow(InvalidOptionsError);
    expect(() =>
      generatePassphrase(opts({ wordlist: { id: 'x', language: 'en', words: ['one'] } }), r),
    ).toThrow(InvalidOptionsError);
    expect(() =>
      generatePassphrase(opts({ wordlist: { id: 'x', language: 'en', words: ['a b', 'c'] } }), r),
    ).toThrow(InvalidOptionsError);
    expect(() => generatePassphrase(opts({ capitalization: 'upper' as never }), r)).toThrow(
      InvalidOptionsError,
    );
    expect(() =>
      generatePassphrase(
        opts({
          capitalization: 'random',
          wordlist: { id: 'x', language: 'en', words: ['1a', 'b'] },
        }),
        r,
      ),
    ).toThrow(InvalidOptionsError);
    expect(() => generatePassphrase(null as never, r)).toThrow(InvalidOptionsError);
  });

  it('hints capitalization when separator is empty (ФТ-06.5)', () => {
    expect(generatePassphrase(opts({ separator: '' }), r).warnings).toContain('no-separator-hint');
  });
});
