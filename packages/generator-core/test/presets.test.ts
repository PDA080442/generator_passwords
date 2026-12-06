import { describe, expect, it } from 'vitest';
import {
  PRESETS,
  generatePasswords,
  defineCharSet,
  STANDARD_SETS,
  isValidWpaPassphrase,
} from '../src';
import { DeterministicSource } from './helpers';

describe('presets (ФТ-08.5, ПР-08.4–08.6)', () => {
  it('every preset has a source and a past verification date', () => {
    for (const p of PRESETS) {
      expect(p.source.url).toMatch(/^(https:\/\/|docs\/)/);
      expect(p.source.quote.length).toBeGreaterThan(10);
      expect(p.verifiedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(new Date(p.verifiedOn).getTime()).toBeLessThanOrEqual(Date.UTC(2100, 0));
    }
  });

  for (const p of PRESETS) {
    if (p.mode !== 'password') continue;
    it(`${p.id}: 1000 results satisfy the recorded rules`, () => {
      const sets = [
        p.sets.lower && STANDARD_SETS.lower,
        p.sets.upper && STANDARD_SETS.upper,
        p.sets.digits && STANDARD_SETS.digits,
        p.sets.special && defineCharSet('special', 'special', p.specials),
      ].filter(Boolean) as (typeof STANDARD_SETS.lower)[];
      const values = generatePasswords(
        {
          length: p.length,
          sets,
          requireEachSet: p.requireEachSet,
          excludeAmbiguous: false,
          excludeChars: '',
          constraints: p.constraints,
        },
        1000,
        new DeterministicSource(p.id),
      ).map((g) => g.value);
      for (const v of values) {
        if (p.id === 'wifi') expect(isValidWpaPassphrase(v)).toBe(true);
        if (p.id === 'cisco') {
          expect(v).not.toMatch(/[? ]/);
          expect(v).toMatch(/[a-z]/);
          expect(v).toMatch(/[A-Z]/);
          expect(v).toMatch(/\d/);
          expect(v.length).toBeGreaterThanOrEqual(10);
        }
        if (p.id === 'ad') {
          const cats = [/[A-Z]/, /[a-z]/, /\d/, /[^A-Za-z0-9]/].filter((re) => re.test(v)).length;
          expect(cats).toBeGreaterThanOrEqual(3);
          for (const ch of v.replace(/[A-Za-z0-9]/g, '')) expect(p.specials).toContain(ch);
        }
      }
    });
  }
});
