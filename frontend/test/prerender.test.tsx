// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { renderRoute } from '../src/entry-server';
import { ROUTE_TABLE } from '../src/routes';

/** ФТ-25.1 / ИНВ-16: пререндер даёт полный HTML без генерации значений и inline-скриптов. */
describe('prerender (entry-server)', () => {
  const paths = ROUTE_TABLE.filter((r) => r.path !== '/s/:id').flatMap((r) => [
    r.path,
    r.path === '/' ? '/en/' : `/en${r.path}`,
  ]);

  it.each(paths)('%s renders without randomness', async (path) => {
    const html = await renderRoute(path);
    expect(html.match(/<h1[\s>]/g)).toHaveLength(1);
    expect(html).not.toContain('<script');
    expect(html).not.toContain('data-testid="result"');
    expect(html).not.toMatch(/\sstyle="/);
  });

  it('restores crypto.getRandomValues afterwards', async () => {
    await renderRoute('/');
    const buf = new Uint32Array(2);
    crypto.getRandomValues(buf);
    expect(buf.some((v) => v !== 0)).toBe(true);
  });
});
