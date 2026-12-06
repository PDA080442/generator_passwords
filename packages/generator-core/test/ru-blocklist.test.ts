import { describe, expect, it } from 'vitest';
// @ts-expect-error — JS-модуль скрипта CI без типов
import { CLEAN_SAMPLE, blocked, loadBlocklist } from '../../../scripts/check-ru-wordlist.mjs';

type Rule = { category: string; re: RegExp };
const rules: Rule[] = loadBlocklist(
  new URL('../../../docs/dictionaries/ru-blocklist.txt', import.meta.url).pathname,
);

describe('ru-blocklist (ПР-06.5, ru-cleaning.md)', () => {
  it('parses: every rule is anchored and has a category', () => {
    expect(rules.length).toBeGreaterThan(15);
    for (const r of rules) {
      expect(r.re.source.startsWith('^')).toBe(true);
      expect(r.category).toMatch(/^[а-я]+$/);
    }
  });

  it('no false positives on ordinary words', () => {
    for (const w of CLEAN_SAMPLE as string[]) expect(blocked(w, rules), w).toBeNull();
  });

  it('catches representative forms (incl. ё → е)', () => {
    // Служебные проверочные формы фильтра; на сайте не показываются.
    const probes = [
      'ёбаный',
      'заебал',
      'хуйня',
      'пиздец',
      'блядь',
      'мудак',
      'сука',
      'жид',
      'героин',
      'суицид',
      'порно',
    ];
    for (const w of probes) expect(blocked(w, rules), w).not.toBeNull();
  });

  it('no Russian wordlist is bundled until the owner picks a source (О-03)', async () => {
    const { readdirSync } = await import('node:fs');
    const dir = new URL('../data/wordlists/', import.meta.url);
    expect(readdirSync(dir).filter((f) => f.startsWith('ru-'))).toEqual([]);
  });
});
