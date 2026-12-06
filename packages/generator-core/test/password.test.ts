import { describe, expect, it } from 'vitest';
import { AMBIGUOUS_CHARS, STANDARD_SETS, defineCharSet, parseCustomCharset } from '../src/charsets';
import { ConstraintTooStrictError, InvalidOptionsError, LimitError } from '../src/errors';
import { LIMITS } from '../src/limits';
import {
  estimatePassword,
  generatePassword,
  generatePasswords,
  type PasswordOptions,
} from '../src/password';
import { DeterministicSource, allStrings, chiSquare, chiSquareCritical } from './helpers';

const { lower, upper, digits, special } = STANDARD_SETS;
const base = (o: Partial<PasswordOptions>): PasswordOptions => ({
  length: 16,
  sets: [lower, upper, digits],
  requireEachSet: false,
  excludeAmbiguous: false,
  excludeChars: '',
  ...o,
});
const src = (seed: string) => new DeterministicSource(seed);

describe('password: entropy fixtures (ПР-02.3, docs/spec/entropy-fixtures.md)', () => {
  it.each([
    ['F1 lower, L=16', base({ sets: [lower], length: 16 }), 75.20703549025747],
    ['F2 lower+upper+digits, L=12', base({ length: 12 }), 71.45035572464249],
    ['F3 all four sets, L=16', base({ sets: [lower, upper, digits, special] }), 103.61173489546236],
    [
      'F4 lower+digits, each set, L=4',
      base({ sets: [lower, digits], length: 4, requireEachSet: true }),
      20.20971988622895,
    ],
    [
      'F6 lower+digits w/o ambiguous, L=10',
      base({ sets: [lower, digits], length: 10, excludeAmbiguous: true }),
      50,
    ],
    [
      'F7 all four sets, each set, L=8',
      base({ sets: [lower, upper, digits, special], length: 8, requireEachSet: true }),
      50.7482706250308,
    ],
  ])('%s', (_name, options, bits) => {
    const e = estimatePassword(options);
    expect(e.entropyBits).toBeCloseTo(bits, 9);
    expect(e.entropyNote).toBe('exact');
    expect(generatePassword(options, src('fx')).entropyBits).toBeCloseTo(bits, 9);
  });

  it('F4 exact count', () => {
    expect(
      estimatePassword(base({ sets: [lower, digits], length: 4, requireEachSet: true })).count,
    ).toBe(36n ** 4n - 26n ** 4n - 10n ** 4n);
  });
});

describe('password: at least one from each set (ФТ-02)', () => {
  it.each([2, 3, 4])('every password contains each of %i sets (ПР-02.1)', (k) => {
    const sets = [lower, upper, digits, special].slice(0, k);
    const r = new DeterministicSource(`each-${k}`);
    for (let i = 0; i < 500; i++) {
      const { value } = generatePassword(base({ sets, length: 8, requireEachSet: true }), r);
      for (const s of sets) expect([...value].some((ch) => s.chars.includes(ch))).toBe(true);
    }
  });

  it('works at boundary length L = k', () => {
    const sets = [lower, upper, digits, special];
    const r = src('boundary');
    for (let i = 0; i < 200; i++) {
      const { value } = generatePassword(base({ sets, length: 4, requireEachSet: true }), r);
      expect(value).toHaveLength(4);
      for (const s of sets) expect([...value].some((ch) => s.chars.includes(ch))).toBe(true);
    }
  });

  it('require-each mode has strictly lower entropy (ПР-02.4, ПР-09.2)', () => {
    const a = estimatePassword(base({ length: 10, requireEachSet: false })).entropyBits;
    const b = estimatePassword(base({ length: 10, requireEachSet: true })).entropyBits;
    expect(b).toBeLessThan(a);
  });

  it('L < k: no password, clear error with minimum length (ПР-02.5)', () => {
    const o = base({ sets: [lower, upper, digits, special], length: 3, requireEachSet: true });
    expect(() => generatePassword(o, src('x'))).toThrow(InvalidOptionsError);
    try {
      generatePassword(o, src('x'));
    } catch (e) {
      expect((e as InvalidOptionsError).code).toBe('length-below-required');
      expect((e as InvalidOptionsError).details.min).toBe(4);
    }
  });

  it('accepted strings are uniform over all allowed strings (ПР-02.6, χ²)', () => {
    // U = {a, b, 1}, наборы {a,b} и {1}, L = 3 → 27 − 8 − 1 + 0 = 18 допустимых строк.
    const sets = [defineCharSet('ab', 'ab', 'ab'), defineCharSet('one', '1', '1')];
    const o = base({ sets, length: 3, requireEachSet: true });
    expect(estimatePassword(o).count).toBe(18n);
    const allowed = [...allStrings(['a', 'b', '1'], 3)]
      .map((s) => s.join(''))
      .filter((s) => /[ab]/.test(s) && s.includes('1'));
    expect(allowed).toHaveLength(18);
    const counts = new Map(allowed.map((s) => [s, 0]));
    const r = src('uniform-allowed');
    const samples = 180_000;
    for (let batch = 0; batch < samples / 1000; batch++) {
      for (const { value } of generatePasswords(o, 1000, r))
        counts.set(value, (counts.get(value) ?? -1e9) + 1);
    }
    expect(counts.size).toBe(18);
    expect(chiSquare([...counts.values()], samples / 18)).toBeLessThan(chiSquareCritical(17));
  });

  it('per-position class distribution matches the exact model (ПР-02.6)', () => {
    // lower+digits, each set, L=4: P(позиция — цифра) = (#строк с цифрой на позиции) / C.
    const o = base({ sets: [lower, digits], length: 4, requireEachSet: true });
    const C = 36 ** 4 - 26 ** 4 - 10 ** 4;
    const digitAt = 10 * 36 ** 3 - 10 * 10 ** 3; // цифра на позиции и есть хотя бы одна буква
    const p = digitAt / C;
    const samples = 100_000;
    const counts = [0, 0, 0, 0];
    const r = src('pos');
    for (let batch = 0; batch < samples / 1000; batch++) {
      for (const { value } of generatePasswords(o, 1000, r)) {
        [...value].forEach((ch, j) => {
          if (/\d/.test(ch)) counts[j]!++;
        });
      }
    }
    for (const c of counts) {
      const x = chiSquare([c, samples - c], [samples * p, samples * (1 - p)]);
      expect(x).toBeLessThan(chiSquareCritical(1));
    }
  });
});

describe('password: ambiguous characters (ФТ-04)', () => {
  it('1000 passwords contain no ambiguous chars (ПР-04.1)', () => {
    const list = generatePasswords(
      base({ sets: [lower, upper, digits, special], excludeAmbiguous: true }),
      1000,
      src('amb'),
    );
    for (const { value } of list)
      for (const ch of AMBIGUOUS_CHARS) expect(value.includes(ch)).toBe(false);
  });

  it('entropy decreases when the pool shrinks (ПР-04.2)', () => {
    expect(estimatePassword(base({ excludeAmbiguous: true })).entropyBits).toBeLessThan(
      estimatePassword(base({})).entropyBits,
    );
  });

  it('digits only + no ambiguous removes 0 and 1 (ПР-04.3)', () => {
    const o = base({ sets: [digits], length: 10, excludeAmbiguous: true });
    expect(estimatePassword(o).entropyBits).toBeCloseTo(10 * Math.log2(8), 9);
    expect(generatePassword(o, src('d')).value).toMatch(/^[2-9]{10}$/);
  });

  it('set made only of ambiguous chars → clear error (ПР-04.4)', () => {
    const amb = defineCharSet('amb', 'amb', 'Il1|O0o');
    try {
      generatePassword(base({ sets: [lower, amb], excludeAmbiguous: true }), src('e'));
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(InvalidOptionsError);
      expect((e as InvalidOptionsError).code).toBe('set-empty');
      expect((e as InvalidOptionsError).details.set).toBe('amb');
    }
  });
});

describe('password: custom sets and exclusions (ФТ-05)', () => {
  const cyr = parseCustomCharset('cyr', 'кириллица', 'абвгдеёжзийклмнопрстуфхцчшщъыьэюя₸').set;

  it('custom set together with standard sets (ПР-05.1)', () => {
    const o = base({ sets: [lower, cyr], length: 12, requireEachSet: true });
    const { value } = generatePassword(o, src('c1'));
    expect([...value].some((ch) => cyr.chars.includes(ch))).toBe(true);
    expect([...value].some((ch) => lower.chars.includes(ch))).toBe(true);
  });

  it('only custom set; entropy = L·log2(N) without ФТ-02 (ПР-05.3)', () => {
    const e = estimatePassword(base({ sets: [cyr], length: 10 }));
    expect(e.entropyBits).toBeCloseTo(10 * Math.log2(cyr.chars.length), 9);
  });

  it('custom set overlapping ambiguous chars and another set', () => {
    const mixed = defineCharSet('mixed', 'mixed', 'abcO0');
    const o = base({
      sets: [lower, mixed],
      length: 6,
      excludeAmbiguous: true,
      requireEachSet: true,
    });
    // Пул = lower без l, o (24); mixed без O, 0 → {a,b,c} ⊂ lower.
    const e = estimatePassword(o);
    expect(e.count).toBe(24n ** 6n - 21n ** 6n);
    expect(generatePassword(o, src('ov')).value).toMatch(/[abc]/);
  });

  it('duplicates in input do not change N (ПР-05.4)', () => {
    const a = parseCustomCharset('x', 'x', 'абв').set;
    const b = parseCustomCharset('x', 'x', 'абвабвааа').set;
    expect(estimatePassword(base({ sets: [a], length: 8 })).entropyBits).toBe(
      estimatePassword(base({ sets: [b], length: 8 })).entropyBits,
    );
  });

  it('user exclusions narrow the pool', () => {
    const o = base({ sets: [digits], length: 20, excludeChars: '13579' });
    expect(generatePassword(o, src('ex')).value).toMatch(/^[02468]{20}$/);
    expect(estimatePassword(o).entropyBits).toBeCloseTo(20 * Math.log2(5), 9);
  });
});

describe('password: limits (ФТ-03, ПР-03.1, ПР-03.2)', () => {
  it.each([0, -1, 1.5, Number.NaN, LIMITS.password.max + 1, Infinity, '12', undefined, null])(
    'rejects length %s with LimitError',
    (length) => {
      expect(() => generatePassword(base({ length: length as number }), src('l'))).toThrow(
        LimitError,
      );
    },
  );

  it('accepts min and max length', () => {
    expect(generatePassword(base({ length: LIMITS.password.min }), src('min')).value).toHaveLength(
      1,
    );
    expect(generatePassword(base({ length: LIMITS.password.max }), src('max')).value).toHaveLength(
      256,
    );
  });

  it('short length is allowed but flagged low-entropy (ФТ-03.5)', () => {
    const g = generatePassword(base({ length: 4 }), src('short'));
    expect(g.warnings).toContain('low-entropy');
  });

  it('bulk count must be within 10–1000 (Р-11)', () => {
    expect(() => generatePasswords(base({}), 9, src('b'))).toThrow(LimitError);
    expect(() => generatePasswords(base({}), 1001, src('b'))).toThrow(LimitError);
    expect(generatePasswords(base({}), 10, src('b'))).toHaveLength(10);
  });

  it('rejects missing sets and bad options', () => {
    expect(() => generatePassword(base({ sets: [] }), src('n'))).toThrow(InvalidOptionsError);
    expect(() => generatePassword(null as unknown as PasswordOptions, src('n'))).toThrow(
      InvalidOptionsError,
    );
    expect(() => generatePassword(base({ layoutSafe: true }), src('n'))).toThrow(
      InvalidOptionsError,
    );
    const many = Array.from({ length: LIMITS.sets.max + 1 }, (_, i) =>
      defineCharSet(`s${i}`, 's', String.fromCharCode(97 + i)),
    );
    expect(() => generatePassword(base({ sets: many }), src('n'))).toThrow(InvalidOptionsError);
  });
});

describe('password: site constraints (ФТ-11 contract)', () => {
  it('maxConsecutive is enforced and entropy is exact', () => {
    const o = base({
      sets: [defineCharSet('ab', 'ab', 'ab')],
      length: 8,
      constraints: { maxConsecutive: 2 },
    });
    const r = src('run');
    for (let i = 0; i < 300; i++) expect(generatePassword(o, r).value).not.toMatch(/(.)\1\1/);
    const e = estimatePassword(o);
    expect(e.entropyNote).toBe('exact');
    // Бинарные строки длины 8 без серий длиннее 2: 2·F(9) = 2·34 = 68.
    expect(e.count).toBe(68n);
  });

  it('forbidden chars, noSpaces, asciiOnly, allowedSpecials', () => {
    const spaceSet = defineCharSet('sp', 'sp', ' ab');
    const o = base({
      sets: [lower, special, spaceSet, parseCustomCharset('c', 'c', 'жxq').set],
      length: 30,
      constraints: {
        forbiddenChars: 'xyz',
        noSpaces: true,
        asciiOnly: true,
        allowedSpecials: '!#',
      },
    });
    const v = generatePassword(o, src('site')).value;
    expect(v).toMatch(/^[a-w!#]+$/);
    // Свой набор, полностью исключённый правилами сайта, — понятная ошибка, а не тихий пропуск.
    expect(() =>
      generatePassword(
        base({
          sets: [lower, parseCustomCharset('c', 'c', 'жx').set],
          constraints: { forbiddenChars: 'x', asciiOnly: true },
        }),
        src('e'),
      ),
    ).toThrow(InvalidOptionsError);
  });

  it('required classes from site rules', () => {
    const o = base({
      sets: [lower, upper, digits, special],
      length: 6,
      constraints: { required: ['upper', 'digit', 'special'] },
    });
    const r = src('req');
    for (let i = 0; i < 200; i++) {
      const v = generatePassword(o, r).value;
      expect(v).toMatch(/[A-Z]/);
      expect(v).toMatch(/\d/);
      expect(v).toMatch(/[^A-Za-z0-9]/);
    }
    expect(() =>
      generatePassword(base({ sets: [lower], constraints: { required: ['digit'] } }), src('r')),
    ).toThrow(InvalidOptionsError);
  });

  it('length outside site min/max is rejected', () => {
    expect(() =>
      generatePassword(base({ length: 6, constraints: { minLength: 8 } }), src('s')),
    ).toThrow(InvalidOptionsError);
    expect(() =>
      generatePassword(base({ length: 20, constraints: { maxLength: 16 } }), src('s')),
    ).toThrow(InvalidOptionsError);
  });

  it('too strict constraints give ConstraintTooStrictError (ФТ-02.2)', () => {
    // 1 символ из 16 наборов-одиночек на длине 16 в пуле из 16: p = 16!/16^16 ≈ 1.1e-6 < MIN_ACCEPTANCE.
    const sets = Array.from({ length: 16 }, (_, i) =>
      defineCharSet(`s${i}`, 's', String.fromCharCode(97 + i)),
    );
    expect(() =>
      generatePassword(base({ sets, length: 16, requireEachSet: true }), src('t')),
    ).toThrow(ConstraintTooStrictError);
    // Невозможное: только 'a' и не более 1 подряд при длине 2.
    expect(() =>
      generatePassword(
        base({
          sets: [defineCharSet('a', 'a', 'a')],
          length: 2,
          constraints: { maxConsecutive: 1 },
        }),
        src('t'),
      ),
    ).toThrow(ConstraintTooStrictError);
  });
});
