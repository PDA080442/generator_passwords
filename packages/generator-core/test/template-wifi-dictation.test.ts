import { describe, expect, it } from 'vitest';
import {
  dictate,
  dictationTable,
  escapeWifi,
  estimateTemplate,
  generateFromTemplate,
  isValidWpaPassphrase,
  parseTemplate,
  TemplateError,
  wifiQrString,
  STANDARD_SETS,
  LEGACY_SPECIALS,
  type Wordlist,
} from '../src';
import { EN_EFF_LARGE } from '../data/wordlists/en-eff-large';
import { DeterministicSource } from './helpers';

const WL: Wordlist = { id: 't', language: 'en', words: ['alpha', 'bravo', 'charlie', 'delta'] };

describe('template (ФТ-08)', () => {
  it('ПР-08.1: tokens, escapes, literals, errors with position', () => {
    expect(parseTemplate('Wd\\d-')).toEqual([
      { kind: 'W' },
      { kind: 'd' },
      { kind: 'literal', value: 'd' },
      { kind: 'literal', value: '-' },
    ]);
    for (const t of 'Wwdslua') expect(parseTemplate(t)).toEqual([{ kind: t }]);
    expect(() => parseTemplate('')).toThrow(TemplateError);
    try {
      parseTemplate('dd\\');
    } catch (e) {
      expect((e as TemplateError).code).toBe('template-dangling-escape');
      expect((e as TemplateError).details.position).toBe(2);
    }
    expect(() => parseTemplate('---')).toThrow(TemplateError);
    expect(() => parseTemplate('d'.repeat(300))).toThrow();
  });

  it('ПР-08.2: W-W-W-dd-s matches the format', () => {
    const re = new RegExp(
      `^[A-Z][a-z]+-[A-Z][a-z]+-[A-Z][a-z]+-\\d\\d-[${LEGACY_SPECIALS.replace(/[\\\]^-]/g, '\\$&')}]$`,
    );
    const src = new DeterministicSource('tpl');
    for (let i = 0; i < 1000; i++) {
      expect(
        generateFromTemplate({ pattern: 'W-W-W-dd-s', wordlist: EN_EFF_LARGE }, src).value,
      ).toMatch(re);
    }
  });

  it('ПР-08.3: entropy fixtures', () => {
    const e = (pattern: string, extra = {}) =>
      estimateTemplate({ pattern, wordlist: WL, ...extra }).entropyBits;
    expect(e('d')).toBeCloseTo(Math.log2(10), 9);
    expect(e('dddd')).toBeCloseTo(4 * Math.log2(10), 9);
    expect(e('W-w')).toBeCloseTo(4, 9);
    expect(e('lua')).toBeCloseTo(Math.log2(26 * 26 * 62), 9);
    expect(e('s')).toBeCloseTo(Math.log2(LEGACY_SPECIALS.length), 9);
    expect(e('d', { excludeAmbiguous: true })).toBeCloseTo(Math.log2(8), 9);
    expect(e('W-W-W-dd-s', { wordlist: EN_EFF_LARGE })).toBeCloseTo(
      3 * Math.log2(7772) + 2 * Math.log2(10) + Math.log2(LEGACY_SPECIALS.length),
      9,
    );
  });

  it('applies common options and reports empty alphabets', () => {
    const src = new DeterministicSource('opt');
    for (let i = 0; i < 200; i++)
      expect(
        generateFromTemplate({ pattern: 'aaaa', excludeAmbiguous: true }, src).value,
      ).not.toMatch(/[Il1|O0o]/);
    expect(() => estimateTemplate({ pattern: 'l', layoutSafe: true })).toThrow(/empty/);
    expect(() => estimateTemplate({ pattern: 'W' })).toThrow(/wordlist/);
    expect(estimateTemplate({ pattern: 'd', layoutSafe: true }).entropyBits).toBeCloseTo(
      Math.log2(10),
      9,
    );
    expect(STANDARD_SETS.digits.chars).toHaveLength(10);
  });
});

describe('wifi (ФТ-21)', () => {
  it('ПР-21.2: escapes special characters and Cyrillic', () => {
    expect(escapeWifi('a\\b;c,d:e"f')).toBe('a\\\\b\\;c\\,d\\:e\\"f');
    expect(
      wifiQrString({ ssid: 'Дом;1', security: 'WPA', password: 'p:a"ss,w\\rd', hidden: false }),
    ).toBe('WIFI:T:WPA;S:Дом\\;1;P:p\\:a\\"ss\\,w\\\\rd;;');
    expect(wifiQrString({ ssid: 'open', security: 'nopass', hidden: true })).toBe(
      'WIFI:T:nopass;S:open;H:true;;',
    );
    expect(() =>
      wifiQrString({ ssid: '', security: 'WPA', password: 'x', hidden: false }),
    ).toThrow();
    expect(() =>
      wifiQrString({ ssid: 'x'.repeat(33), security: 'WPA', password: 'x', hidden: false }),
    ).toThrow();
    expect(() => wifiQrString({ ssid: 'a', security: 'WPA', hidden: false })).toThrow();
  });

  it('validates WPA passphrase per preset', () => {
    expect(isValidWpaPassphrase('1234567')).toBe(false);
    expect(isValidWpaPassphrase('12345678')).toBe(true);
    expect(isValidWpaPassphrase('x'.repeat(63))).toBe(true);
    expect(isValidWpaPassphrase('x'.repeat(64))).toBe(false);
    expect(isValidWpaPassphrase('пароль12')).toBe(false);
  });
});

describe('dictation (ФТ-18)', () => {
  it('ПР-18.1: exactly one distinct form per printable ASCII char, reversible', () => {
    for (const locale of ['ru', 'en'] as const) {
      const table = dictationTable(locale);
      expect(table.size).toBe(95);
      const inverse = new Map<string, string>();
      for (const [ch, text] of table) {
        expect(inverse.has(text), `${locale}: duplicate form ${text}`).toBe(false);
        inverse.set(text, ch);
      }
      for (const [ch, text] of table) expect(inverse.get(text)).toBe(ch);
    }
  });

  it('distinguishes 0/O, 1/l/I, B/V', () => {
    const t = (s: string) => dictate(s, 'ru').map((d) => d.text);
    expect(new Set(t('0Oo')).size).toBe(3);
    expect(new Set(t('1lI')).size).toBe(3);
    expect(t('B')[0]).toContain('заглавная');
    expect(t('V')[0]).toContain('Виктор');
    expect(dictate('Ж€', 'en').map((d) => d.kind)).toEqual(['cyrillic', 'other']);
  });
});
