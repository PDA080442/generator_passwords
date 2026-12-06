#!/usr/bin/env node
/**
 * Проверка пререндера и SEO-метаданных (ПР-25.1, ПР-25.2, ПР-25.3, ПР-25.5, ИНВ-16).
 *
 *   node scripts/check-seo.mjs [frontend/dist]
 *
 * Для каждого маршрута §5.1 на RU и EN: HTML-файл есть; без JS виден H1 и текст; уникальные title и
 * description; canonical = база + путь; hreflang ru/en/x-default; OG/Twitter; JSON-LD без рейтингов
 * и отзывов; 404 и оболочка `/s` — noindex; sitemap/robots корректны; ни в одном HTML/XML/TXT нет
 * строки, похожей на сгенерированный пароль, и нет placeholder-ключей вида `#k=`.
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const ROUTES = [
  '/',
  '/passphrase',
  '/pin',
  '/template',
  '/check',
  '/wifi',
  '/share',
  '/site-rules',
  '/how-it-works',
  '/dictionaries',
  '/privacy',
  '/licenses',
];
const enPath = (p) => (p === '/' ? '/en/' : `/en${p}`);
const fileFor = (dist, p) => join(dist, p === '/' ? '' : p.slice(1), 'index.html');

const attr = (html, re) => html.match(re)?.[1] ?? null;
const meta = (html, kind, key) =>
  attr(html, new RegExp(`<meta ${kind}="${key.replace(/[.:+]/g, '\\$&')}" content="([^"]*)"`));
const text = (html) =>
  html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&[a-z#0-9]+;/gi, ' ')
    .replace(/\s+/g, ' ');

/**
 * Похоже на сгенерированный пароль (ПР-25.5): токен ≥ 10 символов без пробелов, в котором есть
 * строчные, заглавные и цифры (или спецсимвол), и это не URL, путь, имя файла, CSS-класс или известный
 * термин. Плейсхолдер результата — текст «Готовлю…».
 */
export function passwordLike(s) {
  const out = [];
  for (const tok of s.split(/\s+/)) {
    const t = tok.replace(/^[(«"“]+|[)»"”.,:;!?…]+$/g, '');
    if (
      t.length < 10 ||
      /^(https?:|\/|[\w-]+\.(js|css|png|md|ts|txt|xml|html|json|woff2?)$)/i.test(t)
    )
      continue;
    if (/^[A-Za-z]+(-[A-Za-z]+)*$/.test(t)) continue; // обычные слова, через дефис
    const classes =
      Number(/[a-z]/.test(t)) +
      Number(/[A-Z]/.test(t)) +
      Number(/\d/.test(t)) +
      Number(/[^A-Za-z0-9]/.test(t));
    if (classes >= 3) out.push(t);
  }
  return out;
}

const ALLOWED_TOKENS = new Set([
  'crypto.getRandomValues', // термин
  'AES-256-GCM',
  'SHA-1-хеша',
  'SHA-256',
  'WPA2/WPA3-Personal',
  'WPA2/WPA3',
  'PDA080442/generator_passwords',
  'xato-net-10-million-passwords-10000.txt',
  'BSD-3-Clause',
  '802.11i-2004',
  'WPA3-Personal',
  'Math.random',
  'github.com/danielmiessler/SecLists',
]);

export function checkSeo(dist) {
  const problems = [];
  const need = (cond, msg) => cond || problems.push(msg);
  const titles = new Map();
  const descs = new Map();
  let base = null;
  for (const r of ROUTES) {
    for (const [lang, path] of [
      ['ru', r],
      ['en', enPath(r)],
    ]) {
      const file = fileFor(dist, path);
      if (!existsSync(file)) {
        problems.push(`${path}: нет ${file}`);
        continue;
      }
      const html = readFileSync(file, 'utf8');
      const where = `${path}:`;
      need(attr(html, /<html lang="([^"]+)"/) === lang, `${where} lang ≠ ${lang}`);
      const h1 = html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/g) ?? [];
      need(h1.length === 1, `${where} H1 должен быть ровно один (найдено ${h1.length})`);
      const body = text(html.slice(html.indexOf('<div id="root">')));
      need(body.length > 400, `${where} мало текста без JS (${body.length})`);
      const title = attr(html, /<title>([^<]+)<\/title>/);
      const desc = meta(html, 'name', 'description');
      need(!!title, `${where} нет title`);
      need(!!desc && desc.length >= 50, `${where} нет description`);
      if (title) {
        need(!titles.has(title), `${where} title повторяется (${titles.get(title)})`);
        titles.set(title, path);
        // «Генератор паролей — Генератор паролей»: имя сайта не повторяется в title.
        const parts = title.split(' — ');
        need(new Set(parts).size === parts.length, `${where} title с повтором: ${title}`);
      }
      if (desc) {
        need(!descs.has(desc), `${where} description повторяется (${descs.get(desc)})`);
        descs.set(desc, path);
      }
      const canonical = attr(html, /<link rel="canonical" href="([^"]+)"/);
      need(!!canonical, `${where} нет canonical`);
      if (canonical) {
        const u = new URL(canonical);
        base ??= u.origin;
        need(u.origin === base, `${where} canonical на другом домене`);
        need(u.pathname === path, `${where} canonical ${u.pathname} ≠ ${path}`);
      }
      for (const [hl, p] of [
        ['ru', r],
        ['en', enPath(r)],
        ['x-default', r],
      ]) {
        need(
          attr(html, new RegExp(`<link rel="alternate" hreflang="${hl}" href="([^"]+)"`)) ===
            `${base}${p}`,
          `${where} hreflang ${hl}`,
        );
      }
      for (const k of ['og:title', 'og:description', 'og:url', 'og:image', 'og:type', 'og:locale'])
        need(!!meta(html, 'property', k), `${where} нет ${k}`);
      for (const k of ['twitter:card', 'twitter:title', 'twitter:description', 'twitter:image'])
        need(!!meta(html, 'name', k), `${where} нет ${k}`);
      need(meta(html, 'property', 'og:url') === canonical, `${where} og:url ≠ canonical`);
      need(!/name="robots"[^>]*noindex/.test(html), `${where} индексируемая страница с noindex`);
      for (const m of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
        const data = JSON.parse(m[1] ?? '{}');
        need(
          !/aggregateRating|review|ratingValue/i.test(JSON.stringify(data)),
          `${where} JSON-LD с рейтингом/отзывами`,
        );
        need(
          ['WebApplication', 'SoftwareApplication'].includes(data['@type']),
          `${where} JSON-LD @type`,
        );
      }
      if (r === '/') need(html.includes('application/ld+json'), `${where} нет JSON-LD`);
    }
  }
  for (const f of ['404.html', 'en/404.html', 's/index.html', 'en/s/index.html']) {
    const p = join(dist, f);
    if (!existsSync(p)) {
      problems.push(`нет ${f}`);
      continue;
    }
    const html = readFileSync(p, 'utf8');
    need(/<meta name="robots" content="noindex"/.test(html), `${f}: нет noindex`);
    need(!/rel="canonical"/.test(html), `${f}: canonical на неиндексируемой странице`);
  }
  need(
    /<div id="root"><\/div>/.test(readFileSync(join(dist, 's/index.html'), 'utf8')),
    's/index.html: оболочка не пустая',
  );
  const robots = existsSync(join(dist, 'robots.txt'))
    ? readFileSync(join(dist, 'robots.txt'), 'utf8')
    : '';
  need(
    /^Disallow: \/s\/$/m.test(robots) && /^Disallow: \/en\/s\/$/m.test(robots),
    'robots.txt: нет запрета /s/ и /en/s/',
  );
  need(robots.includes(`Sitemap: ${base}/sitemap.xml`), 'robots.txt: нет Sitemap');
  const sitemap = existsSync(join(dist, 'sitemap.xml'))
    ? readFileSync(join(dist, 'sitemap.xml'), 'utf8')
    : '';
  const locs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(
    (m) => new URL(m[1] ?? '').pathname,
  );
  const expected = ROUTES.flatMap((r) => [r, enPath(r)]);
  need(
    locs.length === expected.length && expected.every((p) => locs.includes(p)),
    'sitemap.xml: набор URL не совпадает с маршрутами',
  );
  need(!locs.some((p) => /\/s\//.test(p)), 'sitemap.xml: содержит /s/');

  // ПР-25.5 / ИНВ-16: в статике нет строк, похожих на пароль, и ключей ссылок.
  const files = [];
  (function walk(d) {
    for (const n of readdirSync(d)) {
      const p = join(d, n);
      if (statSync(p).isDirectory()) walk(p);
      else if (/\.(html|xml|txt)$/.test(p)) files.push(p);
    }
  })(dist);
  for (const f of files) {
    const raw = readFileSync(f, 'utf8');
    need(
      !/#k=|data-testid="result"/.test(raw),
      `${f}: в статике результат генерации или ключ ссылки`,
    );
    const found = passwordLike(text(raw)).filter((t) => !ALLOWED_TOKENS.has(t));
    need(found.length === 0, `${f}: строки, похожие на пароль: ${found.slice(0, 5).join(' ')}`);
  }
  return { problems, pages: titles.size, base };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const { problems, pages, base } = checkSeo(process.argv[2] ?? 'frontend/dist');
  if (problems.length) {
    console.error(problems.join('\n'));
    process.exit(1);
  }
  console.log(
    `seo: ${pages} страниц, canonical/hreflang/OG/JSON-LD/sitemap/robots в порядке, паролей в статике нет (база ${base}).`,
  );
}
