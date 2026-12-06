import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
// @ts-expect-error — JS-модуль сборки без типов
import { CSP, PERMISSIONS_POLICY, cacheControl } from '../../scripts/serve-dist.mjs';

/** Локальный сервер E2E/Lighthouse повторяет заголовки прод-конфига Caddy (ADR-034, Э9). */
const caddy = readFileSync(join(process.cwd(), '../deploy/Caddyfile.prod.template'), 'utf8');

describe('serve-dist mirrors the production Caddy config', () => {
  it('uses the same Permissions-Policy (НФТ-БЕЗ-04)', () => {
    expect(caddy).toContain(`Permissions-Policy "${PERMISSIONS_POLICY}"`);
    for (const off of ['camera=()', 'microphone=()', 'geolocation=()'])
      expect(PERMISSIONS_POLICY).toContain(off);
    for (const self of ['clipboard-read', 'clipboard-write', 'accelerometer', 'gyroscope'])
      expect(PERMISSIONS_POLICY).toContain(`${self}=(self)`);
  });

  it('uses the same CSP directives (НФТ-БЕЗ-03)', () => {
    expect(caddy).toContain(CSP);
  });

  it('never caches secret routes, caches hashed assets forever (НФТ-БЕЗ-06)', () => {
    expect(cacheControl('/s/abc', 'x/s/index.html')).toBe('no-store');
    expect(cacheControl('/en/s/abc', 'x/en/s/index.html')).toBe('no-store');
    expect(cacheControl('/api/v1/secure-links/abc/', undefined)).toBe('no-store');
    expect(cacheControl('/assets/index-abc.js', 'x.js')).toBe(
      'public, max-age=31536000, immutable',
    );
    expect(cacheControl('/', 'x/index.html')).toBe('no-cache');
  });
});
