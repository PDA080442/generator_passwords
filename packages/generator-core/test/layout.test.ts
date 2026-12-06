import { describe, expect, it } from 'vitest';
import {
  convertLayout,
  convertLayoutChars,
  detectLayout,
  generatePasswords,
  LAYOUT_SAFE_CHARS,
  STANDARD_SETS,
  WIN_RU_US,
  estimatePassword,
} from '../src';
import { DeterministicSource } from './helpers';

describe('layout (ФТ-17)', () => {
  it('ПР-17.1: reference pairs', () => {
    expect(convertLayout('пароль', 'ru', 'us')).toBe('gfhjkm');
    expect(convertLayout('gfhjkm', 'us', 'ru')).toBe('пароль');
    expect(convertLayout('love', 'us', 'ru')).toBe('дщму');
    expect(convertLayout('ПАРОЛЬ', 'ru', 'us')).toBe('GFHJKM');
    expect(convertLayout('@#$^&', 'us', 'ru')).toBe('"№;:?');
  });

  it('round-trips every mappable character', () => {
    for (const k of WIN_RU_US) {
      for (const s of [0, 1] as const) {
        const us = k.us[s];
        const ru = k.ru[s];
        // Символы, встречающиеся на нескольких клавишах (например «/», «,»), однозначны в своей раскладке.
        expect(
          convertLayout(convertLayout(us, 'us', 'ru'), 'ru', 'us') === us ||
            us === ru ||
            us === ' ',
        ).toBe(true);
        expect(convertLayout(ru, 'ru', 'us').length).toBe(1);
      }
    }
  });

  it('ПР-17.3: table covers 48 keys with shift layer', () => {
    expect(WIN_RU_US).toHaveLength(48);
    expect(
      WIN_RU_US.filter((k) => /^Key/.test(k.code)).every(
        (k) => k.us[1] === k.us[0].toUpperCase() && k.ru[1] === k.ru[0].toUpperCase(),
      ),
    ).toBe(true);
  });

  it('marks unmappable characters explicitly', () => {
    expect(convertLayoutChars('a€', 'us', 'ru')).toEqual([
      { from: 'a', to: 'ф' },
      { from: '€', to: undefined },
    ]);
    expect(detectLayout('привет')).toBe('ru');
    expect(detectLayout('hello')).toBe('us');
  });

  it('safe set is computed from the table', () => {
    expect([...LAYOUT_SAFE_CHARS].sort()).toEqual([...'0123456789!%*()-_=+\\'].sort());
    // Причины исключения: буквы — разные; @ # $ ^ & ; : ' " , . / ? ` ~ [ ] { } < > | — другая клавиша/символ.
    for (const ch of '@#$^&;:\'",./?`~[]{}<>|') expect(LAYOUT_SAFE_CHARS).not.toContain(ch);
  });

  it('ПР-17.2: generated passwords stay inside the safe set', () => {
    const o = {
      length: 20,
      sets: [STANDARD_SETS.digits, STANDARD_SETS.special],
      requireEachSet: false,
      excludeAmbiguous: false,
      excludeChars: '',
      layoutSafe: true,
    };
    const safe = new Set(LAYOUT_SAFE_CHARS);
    for (const g of generatePasswords(o, 1000, new DeterministicSource('layout'))) {
      for (const ch of g.value) expect(safe.has(ch)).toBe(true);
    }
    expect(estimatePassword(o).entropyBits).toBeLessThan(
      estimatePassword({ ...o, layoutSafe: false }).entropyBits,
    );
  });
});
