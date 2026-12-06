#!/usr/bin/env node
// Э9.4 (НФТ-БЕЗ-10, ТСТ-12): локальный аналог securityheaders/Observatory. Проверяет заголовки
// безопасности и кэша на ключевых маршрутах развёрнутого сайта или локального превью.
//   node scripts/check-headers.mjs http://localhost:4173            # serve-dist
//   node scripts/check-headers.mjs https://<стенд> --hsts [--report-only-ok]
// --hsts: требовать Strict-Transport-Security (на https включается сам). Выход ≠ 0 при проблемах.
// Тела ответов не выводятся; значения заголовков — только для известных публичных заголовков.

const args = process.argv.slice(2);
const base = (args.find((a) => !a.startsWith('--')) ?? 'http://localhost:4173').replace(/\/$/, '');
const needHsts = args.includes('--hsts') || base.startsWith('https:');
const reportOnlyOk = args.includes('--report-only-ok');
const auth =
  process.env.PW_HTTP_USER && process.env.PW_HTTP_PASSWORD
    ? 'Basic ' +
      Buffer.from(`${process.env.PW_HTTP_USER}:${process.env.PW_HTTP_PASSWORD}`).toString('base64')
    : undefined;

const problems = [];
const fail = (route, msg) => problems.push(`${route}: ${msg}`);

async function get(path) {
  const res = await fetch(base + path, {
    redirect: 'manual',
    headers: auth ? { authorization: auth } : {},
  });
  await res.arrayBuffer();
  return res;
}

function checkSecurity(route, h) {
  const csp = h.get('content-security-policy');
  const cspRo = h.get('content-security-policy-report-only');
  const policy = csp ?? (reportOnlyOk ? cspRo : null);
  if (!policy)
    fail(route, cspRo ? 'CSP только Report-Only (разрешите --report-only-ok)' : 'нет CSP');
  else {
    const d = Object.fromEntries(
      policy
        .split(';')
        .map((s) => s.trim().split(/\s+/))
        .filter((p) => p[0])
        .map(([k, ...v]) => [k, v]),
    );
    const expect = {
      'default-src': ["'self'"],
      'script-src': ["'self'"],
      'style-src': ["'self'"],
      'frame-ancestors': ["'none'"],
      'object-src': ["'none'"],
      'base-uri': ["'none'"],
    };
    for (const [k, v] of Object.entries(expect))
      if (JSON.stringify(d[k]) !== JSON.stringify(v)) fail(route, `CSP ${k} ≠ ${v.join(' ')}`);
    const connect = d['connect-src'] ?? [];
    const extra = connect.filter((s) => s !== "'self'" && s !== 'https://api.pwnedpasswords.com');
    if (extra.length) fail(route, `CSP connect-src лишние источники: ${extra.join(' ')}`);
    if (/unsafe-(inline|eval)|\*/.test(policy)) fail(route, 'CSP содержит unsafe-*/wildcard');
  }
  const eq = {
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'no-referrer',
    'x-frame-options': 'DENY',
    'cross-origin-opener-policy': 'same-origin',
    'cross-origin-resource-policy': 'same-origin',
  };
  for (const [k, v] of Object.entries(eq)) if (h.get(k) !== v) fail(route, `${k} ≠ ${v}`);
  const pp = h.get('permissions-policy') ?? '';
  for (const f of ['camera=()', 'microphone=()', 'geolocation=()', 'payment=()'])
    if (!pp.includes(f)) fail(route, `Permissions-Policy без ${f}`);
  if (needHsts) {
    const m = /max-age=(\d+)/.exec(h.get('strict-transport-security') ?? '');
    if (!m || Number(m[1]) < 31536000) fail(route, 'HSTS отсутствует или max-age < 1 года');
  }
  const server = h.get('server');
  if (server && /\d/.test(server)) fail(route, 'заголовок Server раскрывает версию');
  if (h.get('x-powered-by')) fail(route, 'есть X-Powered-By');
  if (h.get('set-cookie')) fail(route, 'статика/API ставит cookie');
}

const home = await get('/');
const html = await (
  await fetch(base + '/', auth ? { headers: { authorization: auth } } : {})
).text();
const asset = /\/assets\/[^"']+\.js/.exec(html)?.[0];

const cases = [
  { route: '/', status: 200, cache: /no-cache/ },
  { route: '/en/', status: 200, cache: /no-cache/ },
  { route: '/check', status: 200 },
  { route: '/how-it-works', status: 200 },
  { route: '/s/header-check', status: 200, cache: /no-store/, robots: true },
  { route: '/en/s/header-check', status: 200, cache: /no-store/, robots: true },
  { route: '/no-such-page-e9', status: 404, robots: true },
  { route: '/api/v1/health/', status: 200 },
  { route: '/api/v1/secure-links/does-not-exist/meta/', status: 404, cache: /no-store/ },
  ...(asset ? [{ route: asset, status: 200, cache: /immutable/ }] : []),
];
if (!asset) fail('/', 'не найден JS-чанк в HTML');

for (const c of cases) {
  const res = c.route === '/' ? home : await get(c.route);
  if (res.status !== c.status) fail(c.route, `HTTP ${res.status}, ожидался ${c.status}`);
  checkSecurity(c.route, res.headers);
  if (c.cache && !c.cache.test(res.headers.get('cache-control') ?? ''))
    fail(
      c.route,
      `Cache-Control «${res.headers.get('cache-control')}» не соответствует ${c.cache}`,
    );
  if (c.robots && !/noindex/.test(res.headers.get('x-robots-tag') ?? ''))
    fail(c.route, 'нет X-Robots-Tag: noindex');
}

if (problems.length) {
  console.error(`headers: ${problems.length} проблем(ы) на ${base}`);
  for (const p of problems) console.error('  - ' + p);
  process.exit(1);
}
console.log(
  `headers: ${cases.length} маршрутов на ${base} — заголовки безопасности и кэша в порядке.`,
);
