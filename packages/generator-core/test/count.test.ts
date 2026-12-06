import { describe, expect, it } from 'vitest';
import { countAllowed, DP_BUDGET } from '../src/count';
import { InvalidOptionsError } from '../src/errors';
import { allStrings } from './helpers';

function brute(pool: string[], groups: Set<string>[], length: number, maxRun?: number): bigint {
  let n = 0n;
  for (const s of allStrings(pool, length)) {
    if (!groups.every((g) => s.some((ch) => g.has(ch)))) continue;
    if (maxRun !== undefined) {
      let run = 1;
      let ok = true;
      for (let i = 1; i < s.length && ok; i++) {
        run = s[i] === s[i - 1] ? run + 1 : 1;
        if (run > maxRun) ok = false;
      }
      if (!ok) continue;
    }
    n++;
  }
  return n;
}

const set = (s: string) => new Set([...s]);

describe('count: inclusion–exclusion and DP match brute force (ПР-02.2)', () => {
  const configs: Array<[string, string[], number[]]> = [
    ['disjoint 2 sets', ['ab', '12'], []],
    ['disjoint 3 sets', ['ab', '12', '#'], []],
    ['disjoint 4 sets', ['a', 'B', '1', '#'], []],
    ['overlapping sets', ['abc', 'cd1', '1#'], []],
    ['nested sets', ['abcd', 'ab'], []],
    ['identical sets', ['ab1', 'ab1'], []],
    ['char outside groups', ['ab', '1'], []],
  ];
  for (const [name, groupsStr] of configs) {
    const groups = groupsStr.map(set);
    const pool = [...new Set(groupsStr.join('') + (name === 'char outside groups' ? 'z' : ''))];
    for (let length = 0; length <= 6; length++) {
      it(`${name}, L=${length}`, () => {
        expect(countAllowed({ pool, groups, length }).count).toBe(brute(pool, groups, length));
      });
      for (const maxRun of [1, 2, 3]) {
        it(`${name}, L=${length}, maxConsecutive=${maxRun}`, () => {
          const r = countAllowed({ pool, groups, length, maxConsecutive: maxRun });
          expect(r.exact).toBe(true);
          expect(r.count).toBe(brute(pool, groups, length, length === 0 ? undefined : maxRun));
        });
      }
    }
  }

  it('no groups: |U|^L', () => {
    expect(countAllowed({ pool: [...'abcdef'], groups: [], length: 5 }).count).toBe(6n ** 5n);
  });

  it('empty pool', () => {
    expect(countAllowed({ pool: [], groups: [], length: 3 }).count).toBe(0n);
    expect(countAllowed({ pool: [], groups: [], length: 0 }).count).toBe(1n);
  });

  it('length below number of disjoint groups gives zero', () => {
    expect(
      countAllowed({ pool: [...'ab1#'], groups: [set('ab'), set('1'), set('#')], length: 2 }).count,
    ).toBe(0n);
  });

  it('falls back to a lower bound beyond the DP budget (ФТ-02.4)', () => {
    const groups = [...'abcdefgh'].map((c) => set(c));
    const pool = [...'abcdefghz'];
    const length = 256;
    expect(length * 9 * 4 * 256 * 9).toBeGreaterThan(DP_BUDGET);
    const r = countAllowed({ pool, groups, length, maxConsecutive: 4 });
    expect(r.exact).toBe(false);
    const unconstrained = countAllowed({ pool, groups, length }).count;
    expect(r.count > 0n && r.count < unconstrained).toBe(true);
  });

  it('rejects too many groups and bad maxConsecutive', () => {
    const many = Array.from({ length: 17 }, (_, i) => set(String.fromCharCode(97 + i)));
    expect(() => countAllowed({ pool: [...'abc'], groups: many, length: 3 })).toThrow(
      InvalidOptionsError,
    );
    expect(() =>
      countAllowed({ pool: [...'abc'], groups: [], length: 3, maxConsecutive: 0 }),
    ).toThrow(InvalidOptionsError);
    expect(() => countAllowed({ pool: [...'abc'], groups: [], length: -1 })).toThrow(
      InvalidOptionsError,
    );
  });
});
