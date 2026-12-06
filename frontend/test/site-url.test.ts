import { describe, expect, it, vi } from 'vitest';
// @ts-expect-error — JS-модуль сборки без типов
import { PLACEHOLDER_SITE_URL, resolveSiteUrl } from '../../scripts/prerender.mjs';

/** О-01: продакшн-сборка без настоящего домена должна падать (ADR-033, ADR-014). */
describe('resolveSiteUrl (GP_SITE_URL)', () => {
  it('falls back to the reserved placeholder only when not required', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(resolveSiteUrl({})).toBe(PLACEHOLDER_SITE_URL);
    warn.mockRestore();
    expect(() => resolveSiteUrl({ GP_REQUIRE_SITE_URL: '1' })).toThrow(/не задан/);
  });

  it('rejects reserved, insecure and non-origin URLs when required', () => {
    const req = (GP_SITE_URL: string) => () =>
      resolveSiteUrl({ GP_SITE_URL, GP_REQUIRE_SITE_URL: '1' });
    for (const bad of [
      'https://example.invalid',
      'https://staging.example',
      'https://example.com',
      'https://gp.test',
      'https://localhost',
      'https://10.0.0.1',
    ])
      expect(req(bad), bad).toThrow(/зарезервированный/);
    expect(req('http://real-domain.ru')).toThrow(/https/);
    expect(req('https://real-domain.ru/path')).toThrow(/origin/);
    expect(req('https://user@real-domain.ru')).toThrow(/origin/);
  });

  it('accepts a real https origin', () => {
    expect(
      resolveSiteUrl({ GP_SITE_URL: 'https://real-domain.ru/', GP_REQUIRE_SITE_URL: '1' }),
    ).toBe('https://real-domain.ru');
    // Без требования (локальная проверка) допустим и http.
    expect(resolveSiteUrl({ GP_SITE_URL: 'http://localhost:4173' })).toBe('http://localhost:4173');
  });
});
