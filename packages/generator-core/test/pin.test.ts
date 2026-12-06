import { describe, expect, it } from 'vitest';
import { ConstraintTooStrictError, InvalidOptionsError, LimitError } from '../src/errors';
import { estimatePin, generatePin, weakPinSet } from '../src/pin';
import { COMMON_PINS, COMMON_PINS_SOURCE } from '../data/common-pins';
import { DeterministicSource, allStrings, chiSquare, chiSquareCritical } from './helpers';

/** Независимое от реализации определение слабого PIN (docs/spec/pin-weak.md). */
function isWeak(pin: string, common: readonly string[] = COMMON_PINS): boolean {
  const d = [...pin].map(Number);
  if (d.every((x) => x === d[0])) return true;
  const up = d.every((x, i) => i === 0 || x === ((d[i - 1] as number) + 1) % 10);
  const down = d.every((x, i) => i === 0 || x === ((d[i - 1] as number) + 9) % 10);
  if (up || down) return true;
  if (pin.length === 4 && Number(pin) >= 1900 && Number(pin) <= 2099) return true;
  return common.includes(pin);
}

const DIGITS = [...'0123456789'];

describe('pin: weak filter (ФТ-07.2, ПР-07.1)', () => {
  it.each(['1111', '1234', '0000', '4321', '1990', '2026', '7890', '0123', '8901', '1098', '9876'])(
    '%s is excluded',
    (pin) => {
      expect(weakPinSet(4).has(pin)).toBe(true);
    },
  );

  it.each(['3790', '2580', '8461', '2100', '1899'])('%s is not excluded', (pin) => {
    expect(weakPinSet(4).has(pin)).toBe(false);
  });

  it('rule (г): the bundled list of frequent PINs has a source, licence and date (ADR-027)', () => {
    expect(COMMON_PINS).toHaveLength(100);
    expect(COMMON_PINS.every((p) => /^\d{4}$/.test(p))).toBe(true);
    expect(new Set(COMMON_PINS).size).toBe(100);
    expect(weakPinSet(4).has('1357')).toBe(true); // есть в списке (г), не попадает под (а)–(в)
    expect(COMMON_PINS_SOURCE.url).toMatch(/^https:\/\//);
    expect(COMMON_PINS_SOURCE.license).toMatch(/MIT/);
    expect(COMMON_PINS_SOURCE.retrieved).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('applies an injected common-PIN list (rule (г))', () => {
    const common = ['1357', '2580', 'abcd', '123'];
    const set = weakPinSet(4, common);
    expect(set.has('1357') && set.has('2580')).toBe(true);
    expect(set.has('abcd')).toBe(false);
    const r = new DeterministicSource('common');
    for (let i = 0; i < 2000; i++) {
      const v = generatePin({ length: 4, excludeWeak: true, commonPins: common }, r).value;
      expect(common.includes(v)).toBe(false);
    }
  });
});

describe('pin: exact count matches brute force (ПР-07.3)', () => {
  for (const length of [4, 5]) {
    for (const excludeAmbiguous of [false, true]) {
      it(`L=${length}, excludeAmbiguous=${excludeAmbiguous}`, () => {
        const alphabet = excludeAmbiguous ? DIGITS.filter((d) => d !== '0' && d !== '1') : DIGITS;
        let n = 0n;
        for (const s of allStrings(alphabet, length)) if (!isWeak(s.join(''))) n++;
        const e = estimatePin({ length, excludeWeak: true, excludeAmbiguous });
        expect(e.count).toBe(n);
        expect(e.entropyBits).toBeCloseTo(Math.log2(Number(n)), 9);
      });
    }
  }

  it('4-digit PIN with filter: 10^4 − 230 − 32 (F8)', () => {
    // (а)–(в) — 230 значений; список (г) добавляет ещё 32, не покрытых правилами.
    expect(estimatePin({ length: 4, excludeWeak: true }).count).toBe(9738n);
    expect(estimatePin({ length: 4, excludeWeak: true, commonPins: [] }).count).toBe(9770n);
  });

  it('no filter: log2(10^L) (F5)', () => {
    expect(estimatePin({ length: 4, excludeWeak: false }).entropyBits).toBeCloseTo(
      13.287712379549449,
      9,
    );
  });
});

describe('pin: generation (ФТ-07.3, ПР-07.2)', () => {
  it('remaining PINs are uniform (χ², L=4 without 0/1)', () => {
    const o = { length: 4, excludeWeak: true, excludeAmbiguous: true };
    const allowed = [...allStrings(DIGITS.slice(2), 4)]
      .map((s) => s.join(''))
      .filter((s) => !isWeak(s));
    const counts = new Map(allowed.map((s) => [s, 0]));
    const r = new DeterministicSource('pin-uniform');
    const samples = allowed.length * 60;
    for (let i = 0; i < samples; i++) {
      const v = generatePin(o, r).value;
      expect(counts.has(v)).toBe(true);
      counts.set(v, (counts.get(v) as number) + 1);
    }
    expect(chiSquare([...counts.values()], 60)).toBeLessThan(chiSquareCritical(allowed.length - 1));
  });

  it('only digits of the requested length', () => {
    const r = new DeterministicSource('pin');
    for (let length = 4; length <= 12; length++) {
      expect(generatePin({ length, excludeWeak: true }, r).value).toMatch(
        new RegExp(`^\\d{${length}}$`),
      );
    }
  });

  it('boundaries and impossible combinations (ПР-07.4)', () => {
    const r = new DeterministicSource('b');
    expect(() => generatePin({ length: 3, excludeWeak: false }, r)).toThrow(LimitError);
    expect(() => generatePin({ length: 13, excludeWeak: false }, r)).toThrow(LimitError);
    expect(() => generatePin({ length: 4.5, excludeWeak: false }, r)).toThrow(LimitError);
    expect(() => generatePin(null as never, r)).toThrow(InvalidOptionsError);
    // Список, исключающий все 8^4 PIN без 0/1, — ошибка «слишком жёстко».
    const everything = [...allStrings(DIGITS.slice(2), 4)].map((s) => s.join(''));
    expect(() =>
      generatePin(
        { length: 4, excludeWeak: true, excludeAmbiguous: true, commonPins: everything },
        r,
      ),
    ).toThrow(ConstraintTooStrictError);
  });

  it('warns when few variants remain (ФТ-07.5)', () => {
    const r = new DeterministicSource('few');
    const common = [...allStrings(DIGITS.slice(2), 4)].map((s) => s.join('')).slice(0, 3500);
    const g = generatePin(
      { length: 4, excludeWeak: true, excludeAmbiguous: true, commonPins: common },
      r,
    );
    expect(g.warnings).toContain('few-variants');
  });
});
