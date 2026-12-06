import { describe, expect, it } from 'vitest';
import { parsePasswordRules, parseRulesText } from '../src/rules';
import { generatePasswords, STANDARD_SETS, type SiteConstraints } from '../src';
import { DeterministicSource } from './helpers';

type Expect = SiteConstraints & { unrecognized?: number };

// ПР-11.1: реальные по форме формулировки (без живых паролей), RU и EN.
const TEXT_FIXTURES: Array<[string, Expect]> = [
  ['Пароль должен содержать от 8 до 20 символов', { minLength: 8, maxLength: 20 }],
  ['Длина пароля: 8–20 символов', { minLength: 8, maxLength: 20 }],
  [
    'Не короче 12 символов, минимум одна цифра и один спецсимвол, без пробелов',
    { minLength: 12, required: ['digit', 'special'], noSpaces: true },
  ],
  ['Минимум 8 символов', { minLength: 8 }],
  ['Не менее 10 символов', { minLength: 10 }],
  ['Не более 64 символов', { maxLength: 64 }],
  ['Пароль должен содержать заглавные и строчные буквы', { required: ['lower', 'upper'] }],
  ['Пароль должен содержать хотя бы одну цифру', { required: ['digit'] }],
  ['Используйте только латинские буквы и цифры', { asciiOnly: true }],
  ['Не более 2 одинаковых символов подряд', { maxConsecutive: 2 }],
  ['Пробелы не допускаются', { noSpaces: true }],
  [
    'Длина 8–20, заглавные и строчные, цифры, из символов только . _ ?',
    { minLength: 8, maxLength: 20, required: ['lower', 'upper', 'digit'], allowedSpecials: '._?' },
  ],
  ['Допустимые спецсимволы: ! @ # $ %', { allowedSpecials: '!@#$%' }],
  ['Запрещены символы: < > &', { forbiddenChars: '<>&' }],
  [
    'Пароль должен быть от 6 до 30 символов.\nДолжен содержать цифры.',
    { minLength: 6, maxLength: 30, required: ['digit'] },
  ],
  [
    'Минимальная длина — 8 символов; обязательно наличие прописных букв',
    { minLength: 8, required: ['upper'] },
  ],
  ['Password must be at least 8 characters long', { minLength: 8 }],
  ['Must be between 8 and 64 characters', { minLength: 8, maxLength: 64 }],
  ['8-128 characters', { minLength: 8, maxLength: 128 }],
  [
    'Use 8 or more characters with a mix of letters, numbers & symbols',
    { minLength: 8, required: ['digit', 'special'] },
  ],
  ['At least one uppercase letter', { required: ['upper'] }],
  ['Must contain at least one lowercase letter and one number', { required: ['lower', 'digit'] }],
  ['Include at least one special character', { required: ['special'] }],
  ['No spaces', { noSpaces: true }],
  ['No more than 3 identical characters in a row', { maxConsecutive: 3 }],
  ['Maximum 32 characters', { maxLength: 32 }],
  ['Allowed special characters: ! # $ % & *', { allowedSpecials: '!#$%&*' }],
  ['Only Latin letters and digits', { asciiOnly: true }],
  ['Must not contain: " \' \\', { forbiddenChars: '"\'\\' }],
  ['Password length: 12+ characters', { minLength: 12 }],
  ['Пароль не может совпадать с логином', { unrecognized: 1 }],
  ['Придумайте надёжный пароль', { unrecognized: 1 }],
];

describe('parseRulesText (ФТ-11)', () => {
  it('has ≥ 30 fixtures', () => expect(TEXT_FIXTURES.length).toBeGreaterThanOrEqual(30));

  for (const [text, expected] of TEXT_FIXTURES) {
    it(`parses: ${text.slice(0, 60)}`, () => {
      const { unrecognized: un, ...exp } = expected;
      const r = parseRulesText(text);
      expect(r.constraints).toEqual(exp);
      if (un !== undefined) expect(r.unrecognized).toHaveLength(un);
      else expect(r.unrecognized).toEqual([]);
    });
  }

  it('ПР-11.2: example sets constraints exactly', () => {
    const r = parseRulesText('Длина 8–20, заглавные и строчные, цифры, из символов только . _ ?');
    expect(r.recognized).toEqual(
      expect.arrayContaining(['minLength', 'maxLength', 'required', 'allowedSpecials']),
    );
  });

  it('reports conflicts and limits input size', () => {
    expect(parseRulesText('от 30 до 8 символов').conflicts).toEqual(['min-greater-than-max']);
    expect(() => parseRulesText('x'.repeat(5000))).toThrow();
  });

  it('delegates passwordrules syntax', () => {
    expect(parseRulesText('minlength: 8; required: digit').constraints).toEqual({
      minLength: 8,
      required: ['digit'],
    });
  });
});

const PR_FIXTURES: Array<[string, SiteConstraints, number?]> = [
  [
    'minlength: 8; maxlength: 20; required: lower; required: upper; required: digit; allowed: ascii-printable; max-consecutive: 2',
    {
      minLength: 8,
      maxLength: 20,
      required: ['lower', 'upper', 'digit'],
      asciiOnly: true,
      maxConsecutive: 2,
    },
  ],
  ['minlength: 6', { minLength: 6 }],
  ['maxlength: 16', { maxLength: 16 }],
  ['max-consecutive: 3', { maxConsecutive: 3 }],
  ['required: upper; required: lower', { required: ['lower', 'upper'] }],
  ['required: digit; allowed: lower, upper', { required: ['digit'], allowedSpecials: '' }],
  [
    'required: [-().&@?#,/+]; allowed: upper, lower, digit',
    { required: ['special'], allowedSpecials: '-().&@?#,/+' },
  ],
  ['allowed: upper, lower, digit, [!#$%]', { allowedSpecials: '!#$%' }],
  ['allowed: upper, lower, digit, special', {}],
  ['required: lower, upper; minlength: 10', { minLength: 10 }, 1],
  ['minlength: 8; frobnicate: 3', { minLength: 8 }, 1],
  ['required: unicode', {}, 1],
];

describe('parsePasswordRules (ФТ-11.3)', () => {
  it('has ≥ 10 fixtures', () => expect(PR_FIXTURES.length).toBeGreaterThanOrEqual(10));
  for (const [text, expected, un = 0] of PR_FIXTURES) {
    it(`parses: ${text}`, () => {
      const r = parsePasswordRules(text);
      expect(r.constraints).toEqual(expected);
      expect(r.unrecognized).toHaveLength(un);
    });
  }
});

describe('ПР-11.6: generated passwords satisfy parsed constraints', () => {
  const all = Object.values(STANDARD_SETS);
  for (const [text] of TEXT_FIXTURES.filter(([, e]) => e.unrecognized === undefined)) {
    it(text.slice(0, 50), () => {
      const c = parseRulesText(text).constraints;
      const length = Math.min(Math.max(c.minLength ?? 16, 16), c.maxLength ?? 64);
      const values = generatePasswords(
        {
          length,
          sets: all,
          requireEachSet: false,
          excludeAmbiguous: false,
          excludeChars: '',
          constraints: c,
        },
        1000,
        new DeterministicSource(text),
      ).map((g) => g.value);
      for (const v of values) {
        const chars = [...v];
        if (c.minLength) expect(chars.length).toBeGreaterThanOrEqual(c.minLength);
        if (c.maxLength) expect(chars.length).toBeLessThanOrEqual(c.maxLength);
        if (c.required?.includes('digit')) expect(v).toMatch(/\d/);
        if (c.required?.includes('upper')) expect(v).toMatch(/[A-Z]/);
        if (c.required?.includes('lower')) expect(v).toMatch(/[a-z]/);
        if (c.required?.includes('special')) expect(v).toMatch(/[^A-Za-z0-9]/);
        if (c.noSpaces) expect(v).not.toMatch(/\s/);
        if (c.allowedSpecials !== undefined) {
          for (const ch of chars.filter((x) => /[^A-Za-z0-9]/.test(x)))
            expect(c.allowedSpecials).toContain(ch);
        }
        for (const ch of c.forbiddenChars ?? '') expect(v).not.toContain(ch);
        if (c.maxConsecutive) expect(v).not.toMatch(new RegExp(`(.)\\1{${c.maxConsecutive}}`, 'u'));
      }
    });
  }
});
