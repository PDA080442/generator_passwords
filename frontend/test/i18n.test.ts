import { describe, expect, it } from 'vitest';
import { en } from '../src/i18n/en';
import { ru } from '../src/i18n/ru';
import { switchLocalePath, translate } from '../src/i18n';

const vars = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

describe('i18n (ТЗ §5.3, ПР-03.3, Приложение Б)', () => {
  it('RU and EN have the same keys, non-empty texts and the same placeholders', () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(ru).sort());
    for (const [k, v] of Object.entries(ru)) {
      expect(v.trim(), k).not.toBe('');
      expect(en[k as keyof typeof en].trim(), k).not.toBe('');
      expect(vars(en[k as keyof typeof en]), k).toEqual(vars(v));
    }
  });

  it('has no product length range and no forbidden promises', () => {
    const all = [...Object.values(ru), ...Object.values(en)].join('\n');
    expect(all).not.toMatch(/4\s*[–-]\s*128/);
    expect(all).not.toMatch(
      /невозможно взломать|абсолютно безопасн|100\s*%\s*защит|взлом исключ|гарантированн/i,
    );
    expect(all).not.toMatch(
      /impossible to crack|unbreakable|absolutely secure|100\s*% (safe|secure)/i,
    );
    expect(all).not.toMatch(/\bMVP\b|\bv2\b|\bскоро\b|в разработке|coming soon/i);
    expect(all).not.toMatch(/никогда ничего не логир|never log anything/i);
  });

  it('interpolates variables and switches locale paths', () => {
    expect(translate('ru', 'switch.clipboard.sec', { n: 60 })).toBe('через 60 с');
    expect(translate('en', 'switch.clipboard.sec', { n: 60 })).toBe('after 60 s');
    expect(switchLocalePath('/pin', 'en')).toBe('/en/pin');
    expect(switchLocalePath('/en/pin', 'ru')).toBe('/pin');
    expect(switchLocalePath('/', 'en')).toBe('/en/');
  });
});
