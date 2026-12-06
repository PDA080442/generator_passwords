import { webcrypto } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import {
  AMBIGUOUS_CHARS,
  LEGACY_SPECIALS,
  STANDARD_SETS,
  parseCustomCharset,
} from '../src/charsets';
import { InvalidOptionsError, LimitError, UnsupportedEnvironmentError } from '../src/errors';
import { hasFormulaLikeValues, toCsv, toTxt } from '../src/export';
import {
  HibpError,
  checkPwnedPassword,
  hibpHashParts,
  parseRangeResponse,
  type FetchLike,
} from '../src/hibp';
import * as api from '../src/index';
import { estimateScenarios, formatDuration } from '../src/scenarios';

describe('charsets', () => {
  it('standard sets match the legacy app (ТЗ §14.3)', () => {
    expect(STANDARD_SETS.lower.chars).toHaveLength(26);
    expect(STANDARD_SETS.upper.chars).toHaveLength(26);
    expect(STANDARD_SETS.digits.chars.join('')).toBe('0123456789');
    expect(STANDARD_SETS.special.chars.join('')).toBe(LEGACY_SPECIALS);
    expect(STANDARD_SETS.special.chars).toHaveLength(27);
  });

  it('ambiguous list contains at least I l 1 | O 0 o (ФТ-04.1)', () => {
    for (const ch of 'Il1|O0o') expect(AMBIGUOUS_CHARS).toContain(ch);
  });

  it('custom charset rules (ФТ-05.4)', () => {
    const r = parseCustomCharset('c', 'c', 'аб\u0000\u200B\u0301 \t😀вб₸');
    expect(r.set.chars).toEqual(['а', 'б', 'в', '₸']);
    expect(r.duplicatesRemoved).toBe(1);
    expect(r.rejected.map((x) => x.reason).sort()).toEqual(
      ['astral', 'combining', 'control', 'control', 'format', 'whitespace'].sort(), // \t — управляющий (Cc)
    );
    expect(parseCustomCharset('s', 's', '\uD800a').rejected[0]?.reason).toBe('surrogate');
  });

  it('empty or too large custom set is rejected (ФТ-05.5)', () => {
    expect(() => parseCustomCharset('c', 'c', '')).toThrow(InvalidOptionsError);
    expect(() => parseCustomCharset('c', 'c', ' \u200B')).toThrow(InvalidOptionsError);
    const big = Array.from({ length: 1100 }, (_, i) => String.fromCharCode(0x4e00 + i)).join('');
    expect(() => parseCustomCharset('c', 'c', big)).toThrow(LimitError);
  });
});

describe('scenarios (ФТ-09.2–09.4)', () => {
  it('average time = 2^H / 2 / rate', () => {
    const [throttled, online, slow, fast] = estimateScenarios(40);
    expect(fast!.seconds).toBeCloseTo(2 ** 39 / 1e10, 6);
    expect(slow!.seconds).toBeCloseTo(2 ** 39 / 1e4, 0);
    expect(online!.seconds).toBeCloseTo(2 ** 39 / 10, -2);
    expect(throttled!.log10Seconds).toBeCloseTo(Math.log10(2 ** 39 / (100 / 3600)), 9);
    expect(estimateScenarios(-1)).toEqual([]);
    expect(estimateScenarios(Number.NaN)).toEqual([]);
  });

  it('formats durations in RU/EN, scientific notation for huge values', () => {
    expect(formatDuration(-1, 'ru')).toBe('менее 1 с');
    expect(formatDuration(-1, 'en')).toBe('less than 1 s');
    expect(formatDuration(Math.log10(125), 'en')).toBe('2 min');
    expect(formatDuration(Math.log10(3 * 86400), 'ru')).toBe('3 дн.');
    expect(formatDuration(Math.log10(5 * 365.25 * 86400), 'en')).toBe('5 years');
    const huge = estimateScenarios(128)[3]!.log10Seconds;
    expect(formatDuration(huge, 'ru')).toMatch(/^≈ \d,\d·10\^\d+ лет$/);
    expect(formatDuration(huge, 'en')).toMatch(/^≈ \d\.\d×10\^\d+ years$/);
  });
});

describe('export (ФТ-12, Р-11)', () => {
  it('CSV: BOM, header, CRLF, RFC 4180 quoting', () => {
    const csv = toCsv(['abc', 'a,b', 'q"q', 'line\nbreak']);
    expect(csv).toBe('\uFEFFpassword\r\nabc\r\n"a,b"\r\n"q""q"\r\n"line\nbreak"\r\n');
  });

  it('TXT: LF with trailing newline', () => {
    expect(toTxt(['a', 'b'])).toBe('a\nb\n');
  });

  it('validates input and flags formula-like values (О-13)', () => {
    expect(() => toCsv([])).toThrow(InvalidOptionsError);
    expect(() => toTxt(new Array(1001).fill('x'))).toThrow(InvalidOptionsError);
    expect(hasFormulaLikeValues(['abc', '=1+1'])).toBe(true);
    expect(hasFormulaLikeValues(['abc', 'x=1'])).toBe(false);
  });
});

describe('hibp (ФТ-15, ПР-15.1 with mock)', () => {
  const subtle = webcrypto.subtle as unknown as api.SubtleLike;

  it('computes prefix/suffix locally', async () => {
    // SHA-1("password") = 5BAA61E4C9B93F3F0682250B6CF8331B7EE68FD8 — общеизвестное значение.
    expect(await hibpHashParts('password', subtle)).toEqual({
      prefix: '5BAA6',
      suffix: '1E4C9B93F3F0682250B6CF8331B7EE68FD8',
    });
  });

  it('parses multiple suffixes, ignores padding and case', () => {
    const body = [
      '0018A45C4D1DEF81644B54AB7F969B88D65:0',
      '1e4c9b93f3f0682250b6cf8331b7ee68fd8:3861493',
      'garbage',
      'FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF:12',
    ].join('\r\n');
    expect(parseRangeResponse(body, '1E4C9B93F3F0682250B6CF8331B7EE68FD8')).toBe(3861493);
    expect(parseRangeResponse(body, '0018A45C4D1DEF81644B54AB7F969B88D65')).toBe(0);
    expect(parseRangeResponse(body, 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA')).toBe(0);
  });

  it('sends only the 5-char prefix with Add-Padding and no credentials/referrer', async () => {
    const fetch = vi.fn<FetchLike>(async () => ({
      ok: true,
      status: 200,
      text: async () => '1E4C9B93F3F0682250B6CF8331B7EE68FD8:42\r\nABC:0',
    }));
    expect(await checkPwnedPassword('password', { fetch, subtle })).toBe(42);
    expect(fetch).toHaveBeenCalledTimes(1);
    const [url, init] = fetch.mock.calls[0]!;
    expect(url).toBe('https://api.pwnedpasswords.com/range/5BAA6');
    expect(init).toMatchObject({
      method: 'GET',
      headers: { 'Add-Padding': 'true' },
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      cache: 'no-store',
    });
    expect(JSON.stringify([url, init])).not.toContain('1E4C9B93');
  });

  it('uses global crypto.subtle by default', async () => {
    const fetch = vi.fn<FetchLike>(async () => ({ ok: true, status: 200, text: async () => '' }));
    expect(await checkPwnedPassword('x', { fetch })).toBe(0);
  });

  it('errors: network, HTTP, empty/long input, no subtle', async () => {
    const failing: FetchLike = async () => {
      throw new Error('offline');
    };
    await expect(checkPwnedPassword('x', { fetch: failing, subtle })).rejects.toBeInstanceOf(
      HibpError,
    );
    const http: FetchLike = async () => ({ ok: false, status: 503, text: async () => '' });
    await expect(checkPwnedPassword('x', { fetch: http, subtle })).rejects.toMatchObject({
      code: 'http',
    });
    await expect(checkPwnedPassword('', { fetch: http, subtle })).rejects.toBeInstanceOf(
      InvalidOptionsError,
    );
    await expect(
      checkPwnedPassword('x'.repeat(300), { fetch: http, subtle }),
    ).rejects.toBeInstanceOf(InvalidOptionsError);
    vi.stubGlobal('crypto', undefined);
    try {
      await expect(checkPwnedPassword('x', { fetch: http })).rejects.toBeInstanceOf(
        UnsupportedEnvironmentError,
      );
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('public API', () => {
  it('exports the documented surface', () => {
    for (const name of [
      'generatePassword',
      'generatePasswords',
      'estimatePassword',
      'generatePin',
      'estimatePin',
      'generatePassphrase',
      'estimatePassphrase',
      'estimateScenarios',
      'countAllowed',
      'log2BigInt',
      'randomIndex',
      'shuffle',
      'LIMITS',
      'STANDARD_SETS',
      'checkPwnedPassword',
      'toCsv',
      'toTxt',
    ]) {
      expect(api).toHaveProperty(name);
    }
    expect(api.CORE_API_VERSION).toBe(1);
    expect(api.LIMITS.password).toEqual({ min: 1, max: 256 });
    expect(api.LIMITS.pin).toEqual({ min: 4, max: 12 });
    expect(api.LIMITS.words).toEqual({ min: 1, max: 32 });
    expect(api.LIMITS.bulk).toEqual({ min: 10, max: 1000 });
    expect(Object.isFrozen(api.LIMITS)).toBe(true);
  });
});
