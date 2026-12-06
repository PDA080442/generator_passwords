import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/** ПР-01.2, ИНВ-03, ИНВ-04, ТЗ §9.4: исходники ядра не содержат запрещённых API. */
const ROOT = join(__dirname, '..');

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? files(p) : p.endsWith('.ts') ? [p] : [];
  });
}

const sources = [...files(join(ROOT, 'src')), ...files(join(ROOT, 'data'))].map((p) => ({
  p,
  text: readFileSync(p, 'utf8'),
}));

describe('generator-core source scan', () => {
  it('has sources to scan', () => {
    expect(sources.length).toBeGreaterThan(5);
  });

  it.each([
    ['Math.random', /Math\s*\.\s*random/],
    ['console.*', /\bconsole\s*\./],
    ['Date.now', /Date\s*\.\s*now/],
    ['performance.now', /performance\s*\.\s*now/],
    ['localStorage', /localStorage/],
    ['sessionStorage', /sessionStorage/],
    ['indexedDB', /indexedDB/],
    ['document.*', /\bdocument\s*\./],
    ['XMLHttpRequest', /XMLHttpRequest/],
  ])('contains no %s', (_name, re) => {
    expect(sources.filter((s) => re.test(s.text)).map((s) => s.p)).toEqual([]);
  });

  it('performs network calls only in hibp via injected fetch', () => {
    const offenders = sources.filter(
      (s) => /\bfetch\s*\(/.test(s.text) && !s.p.endsWith('hibp.ts'),
    );
    expect(offenders.map((s) => s.p)).toEqual([]);
    const hibp = sources.find((s) => s.p.endsWith('hibp.ts'))!.text;
    expect(hibp).not.toMatch(/(^|[^.\w])fetch\s*\(/m); // только deps.fetch(...)
  });
});
