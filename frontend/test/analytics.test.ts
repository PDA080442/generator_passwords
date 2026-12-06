import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ANALYTICS_EVENTS, sanitizeEvent } from '../src/app/analytics-events';
import {
  __setAnalyticsForTests,
  analyticsConfig,
  countBucket,
  privacySignal,
  track,
  ttlBucket,
  type AnalyticsPayload,
} from '../src/app/analytics';
import { ROUTE_PATHS, routePattern } from '../src/routePaths';
import { ROUTE_TABLE } from '../src/routes';

const ROOT = join(__dirname, '..', '..');
const CONFIG = { endpoint: '/stats/api/event', domain: 'test.invalid' };

function capture() {
  const sent: Array<{ endpoint: string; payload: AnalyticsPayload }> = [];
  __setAnalyticsForTests((endpoint, payload) => sent.push({ endpoint, payload }), CONFIG);
  return sent;
}

afterEach(() => {
  __setAnalyticsForTests(null);
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

describe('allowlist (ФТ-26.2, Приложение В)', () => {
  it('accepts exactly the listed fields and values', () => {
    expect(sanitizeEvent('generate', { mode: 'pin' })).toEqual({ mode: 'pin' });
    expect(sanitizeEvent('check_run', {})).toEqual({});
    expect(sanitizeEvent('bulk_export', { format: 'csv', count: '100-499' })).toEqual({
      format: 'csv',
      count: '100-499',
    });
    expect(sanitizeEvent('site_rule_applied', { slug: 'example-bank' })).toEqual({
      slug: 'example-bank',
    });
  });

  it('rejects unknown events, extra fields, missing fields and free values', () => {
    expect(sanitizeEvent('password_generated', {})).toBeNull();
    expect(sanitizeEvent('toString', {})).toBeNull();
    expect(sanitizeEvent('generate', { mode: 'password', length: '16' })).toBeNull();
    expect(sanitizeEvent('generate', { mode: 'Tr0ub4dor&3' })).toBeNull();
    expect(sanitizeEvent('generate', {})).toBeNull();
    expect(sanitizeEvent('bulk_export', { format: 'txt', count: '137' })).toBeNull();
    expect(sanitizeEvent('copy', { mode: 1 })).toBeNull();
    expect(sanitizeEvent('site_rule_applied', { slug: 'Мой пароль' })).toBeNull();
    expect(sanitizeEvent('site_rule_applied', { slug: 'a'.repeat(41) })).toBeNull();
  });

  it('buckets hide exact counts and TTLs', () => {
    expect([10, 99, 100, 499, 500, 1000].map(countBucket)).toEqual([
      '10-99',
      '10-99',
      '100-499',
      '100-499',
      '500-1000',
      '500-1000',
    ]);
    expect([3600, 86400, 604800].map(ttlBucket)).toEqual(['1h', '1d', '7d']);
  });
});

describe('ПР-26.3: docs/analytics-events.md matches the code', () => {
  it('has the same events, fields and values', () => {
    const md = readFileSync(join(ROOT, 'docs', 'analytics-events.md'), 'utf8');
    const section = md.split('## Allowlist')[1]!.split('\n## ')[0]!;
    const fromDocs: Record<string, Record<string, string[] | 'slug'>> = {};
    for (const line of section.split('\n')) {
      const m = /^\| `([a-z_]+)` \| (.+) \|$/.exec(line.trim());
      if (!m) continue;
      const fields: Record<string, string[] | 'slug'> = {};
      if (m[2] !== '—') {
        for (const part of m[2]!.split(';')) {
          const f = /^\s*`([a-z]+)`: (.+)$/.exec(part)!;
          const values = f[2]!.split(',').map((v) => v.trim());
          fields[f[1]!] = values.length === 1 && values[0] === 'slug' ? 'slug' : values;
        }
      }
      fromDocs[m[1]!] = fields;
    }
    const fromCode = JSON.parse(JSON.stringify(ANALYTICS_EVENTS)) as typeof fromDocs;
    expect(fromDocs).toEqual(fromCode);
  });

  it('every track() call in the app uses an allowlisted event', () => {
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const p = join(dir, name);
        if (statSync(p).isDirectory()) walk(p);
        else if (/\.tsx?$/.test(name)) files.push(p);
      }
    };
    walk(join(__dirname, '..', 'src'));
    const used = new Set<string>();
    for (const f of files) {
      // Комментарии не считаются вызовами.
      const src = readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
      for (const m of src.matchAll(/\btrack\(\s*([^,)]*)/g)) {
        if (f.endsWith(join('app', 'analytics.ts'))) continue;
        expect(m[1], `${f}: event name must be a string literal`).toMatch(/^'[a-z_]+'$/);
        used.add(m[1]!.slice(1, -1));
      }
    }
    for (const name of used) expect(Object.keys(ANALYTICS_EVENTS)).toContain(name);
    expect([...used].sort()).toEqual(Object.keys(ANALYTICS_EVENTS).sort());
  });
});

describe('routePattern', () => {
  it('lists the same routes as the route table', () => {
    expect([...ROUTE_PATHS]).toEqual(ROUTE_TABLE.map((r) => r.path));
  });

  it('drops ids, query, fragment and unknown paths', () => {
    expect(routePattern('/s/AbCdEf123')).toBe('/s/:id');
    expect(routePattern('/en/s/AbCdEf123')).toBe('/en/s/:id');
    expect(routePattern('/pin/')).toBe('/pin');
    expect(routePattern('/en')).toBe('/en/');
    expect(routePattern('/en/check')).toBe('/en/check');
    expect(routePattern('/my-password-Tr0ub4dor')).toBe('/404');
    expect(routePattern('/s/a/b')).toBe('/404');
  });
});

describe('track()', () => {
  it('is disabled without build configuration', () => {
    expect(analyticsConfig({})).toBeNull();
    expect(
      analyticsConfig({ VITE_ANALYTICS_ENDPOINT: '/x', VITE_ANALYTICS_DOMAIN: '' }),
    ).toBeNull();
    // Только относительный путь своего origin — CSP connect-src 'self' не расширяется.
    for (const endpoint of ['https://stats.example/api/event', '//evil.test/e', 'api/event']) {
      expect(
        analyticsConfig({ VITE_ANALYTICS_ENDPOINT: endpoint, VITE_ANALYTICS_DOMAIN: 'a.b' }),
      ).toBeNull();
    }
    expect(
      analyticsConfig({
        VITE_ANALYTICS_ENDPOINT: '/stats/api/event',
        VITE_ANALYTICS_DOMAIN: 'a.b',
      }),
    ).toEqual({ endpoint: '/stats/api/event', domain: 'a.b' });
    const sent: unknown[] = [];
    __setAnalyticsForTests(() => sent.push(1), null);
    track('check_run', {});
    expect(sent).toEqual([]);
  });

  it('sends the route pattern only, never query, fragment or link id', () => {
    const sent = capture();
    window.history.replaceState(null, '', '/s/SeCrEtId?pw=Tr0ub4dor#k=AAAA');
    track('page_view', { lang: 'ru' });
    expect(sent).toHaveLength(1);
    expect(sent[0]!.endpoint).toBe('/stats/api/event');
    expect(sent[0]!.payload).toEqual({
      name: 'pageview',
      url: `${window.location.origin}/s/:id`,
      domain: 'test.invalid',
      props: { lang: 'ru' },
    });
    const raw = JSON.stringify(sent);
    for (const s of ['SeCrEtId', 'Tr0ub4dor', 'k=', '?', '#']) expect(raw).not.toContain(s);
  });

  it('drops events that fail the allowlist', () => {
    const sent = capture();
    // @ts-expect-error — типы тоже не пускают лишние поля
    track('generate', { mode: 'password', value: 'Tr0ub4dor&3' });
    expect(sent).toEqual([]);
  });

  it('respects Do Not Track and Global Privacy Control (ФТ-26.4)', () => {
    expect(privacySignal({ doNotTrack: '1' } as Navigator)).toBe(true);
    expect(privacySignal({ globalPrivacyControl: true } as unknown as Navigator)).toBe(true);
    expect(privacySignal({ doNotTrack: null } as Navigator)).toBe(false);
    const sent = capture();
    vi.stubGlobal('navigator', { doNotTrack: '1' });
    track('check_run', {});
    expect(sent).toEqual([]);
  });
});
