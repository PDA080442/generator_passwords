import { describe, expect, it } from 'vitest';
import { checkPassword, generatePassword, STANDARD_SETS, LIMITS } from '../src';
import { DeterministicSource } from './helpers';

describe('checkPassword (ФТ-14)', () => {
  it.each([
    ['password', 'common-password'],
    ['qwerty', 'common-password'],
    ['gfhjkm', 'wrong-layout'],
    ['дщму', 'wrong-layout'],
    ['солнышко', 'common-password'],
    ['p@ssw0rd', 'leet'],
    ['19900101', 'date'],
    ['aaaaaa', 'repeat|common-password'],
    ['йцукен', 'keyboard-walk|wrong-layout'],
    ['abcd', 'sequence'],
    ['4321', 'sequence|keyboard-walk|reversed'],
    ['drowssap', 'reversed'],
    ['abcabcabc', 'repeat'],
  ])('ПР-14.1: %s is weak (%s)', (pw, reason) => {
    const r = checkPassword(pw);
    expect(['very-weak', 'weak']).toContain(r.level);
    expect(reason.split('|').some((x) => r.reasons.includes(x as never))).toBe(true);
  });

  it('ПР-14.2: random generated passwords are not flagged as dictionary (≤ 5 %)', () => {
    const src = new DeterministicSource('check');
    const sets = Object.values(STANDARD_SETS);
    let flagged = 0;
    for (let i = 0; i < 1000; i++) {
      const v = generatePassword(
        { length: 16, sets, requireEachSet: true, excludeAmbiguous: false, excludeChars: '' },
        src,
      ).value;
      const r = checkPassword(v);
      if (r.reasons.includes('common-password') || r.reasons.includes('dictionary-word')) flagged++;
      expect(r.entropyBits).toBeGreaterThan(60);
    }
    expect(flagged / 1000).toBeLessThanOrEqual(0.05);
  });

  it('ПР-14.5: long input is truncated conservatively, empty is zero', () => {
    const r = checkPassword('a'.repeat(LIMITS.checkInput.maxLength + 50));
    expect(r.truncated).toBe(true);
    expect(checkPassword('').entropyBits).toBe(0);
    expect(checkPassword('<script>alert(1)</script>').length).toBe(25);
  });
});
