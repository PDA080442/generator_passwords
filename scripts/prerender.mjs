/**
 * Пререндер публичных маршрутов при сборке (ФТ-25.1–25.6, ADR-031). Без рантайм-сервера.
 *
 *   node scripts/prerender.mjs [frontend/dist] [frontend/dist-ssr]
 *
 * Берёт шаблон `dist/index.html` клиентской сборки и для каждого маршрута таблицы §5.1 (RU и EN)
 * пишет `dist/<путь>/index.html` с готовым HTML, `<title>`, description, canonical, hreflang
 * (ru, en, x-default), Open Graph / Twitter и JSON-LD (только неисполняемый `application/ld+json`).
 * `/s/:id` — оболочка без контента с noindex; `404.html` — RU и EN. Плюс `sitemap.xml`, `robots.txt`.
 *
 * База URL (canonical, sitemap, OG) — переменная `GP_SITE_URL` (домен — О-01). Без неё используется
 * зарезервированный `https://example.invalid` (RFC 2606) и печатается предупреждение; для продакшена
 * задайте `GP_SITE_URL` (с `GP_REQUIRE_SITE_URL=1` сборка без неё падает).
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const DIST = resolve(process.argv[2] ?? 'frontend/dist');
const SSR = resolve(process.argv[3] ?? 'frontend/dist-ssr');
export const PLACEHOLDER_SITE_URL = 'https://example.invalid';

/** Домены, которые не могут быть адресом продакшна (RFC 2606/6761) — до решения О-01. */
const RESERVED_HOST =
  /(^|\.)(invalid|example|test|localhost|local|internal)$|^example\.(com|net|org)$|^\d+\.\d+\.\d+\.\d+$|^\[/;

/**
 * Базовый URL сборки. `GP_REQUIRE_SITE_URL=1` (продакшн/стенд, deploy/Dockerfile.web): адрес
 * обязателен, только https и не зарезервированный домен — сборка без настоящего домена падает.
 */
export function resolveSiteUrl(env = process.env) {
  const raw = env.GP_SITE_URL ?? '';
  const required = env.GP_REQUIRE_SITE_URL === '1';
  if (!raw) {
    if (required) throw new Error('GP_SITE_URL не задан (О-01)');
    console.warn(
      `prerender: GP_SITE_URL не задан — canonical/sitemap на ${PLACEHOLDER_SITE_URL} (О-01).`,
    );
    return PLACEHOLDER_SITE_URL;
  }
  const u = new URL(raw);
  if (!/^https?:$/.test(u.protocol) || u.pathname !== '/' || u.search || u.hash || u.username)
    throw new Error(`GP_SITE_URL должен быть origin без пути: ${raw}`);
  if (required && u.protocol !== 'https:') throw new Error(`GP_SITE_URL: нужен https: ${raw}`);
  if (required && RESERVED_HOST.test(u.hostname))
    throw new Error(
      `GP_SITE_URL: зарезервированный домен ${u.hostname} — задайте настоящий (О-01)`,
    );
  return u.origin;
}

const esc = (s) =>
  String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
/** JSON внутри <script type="application/ld+json">: без `<` (нельзя закрыть тег). */
const ldJson = (o) => JSON.stringify(o).replace(/</g, '\\u003c');

const enPath = (p) => (p === '/' ? '/en/' : `/en${p}`);
const outFile = (p) => join(DIST, p === '/' ? '' : p.replace(/^\//, ''), 'index.html');

function head({ base, lang, title, description, path, alt, indexable, jsonLd, t }) {
  const url = base + path;
  const lines = [
    `<title>${esc(title)}</title>`,
    `<meta name="description" content="${esc(description)}" />`,
  ];
  if (!indexable) {
    lines.push('<meta name="robots" content="noindex" />');
    return lines;
  }
  lines.push(
    `<link rel="canonical" href="${esc(url)}" />`,
    `<link rel="alternate" hreflang="ru" href="${esc(base + alt.ru)}" />`,
    `<link rel="alternate" hreflang="en" href="${esc(base + alt.en)}" />`,
    `<link rel="alternate" hreflang="x-default" href="${esc(base + alt.ru)}" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:site_name" content="${esc(t('app.title'))}" />`,
    `<meta property="og:title" content="${esc(title)}" />`,
    `<meta property="og:description" content="${esc(description)}" />`,
    `<meta property="og:url" content="${esc(url)}" />`,
    `<meta property="og:locale" content="${lang === 'ru' ? 'ru_RU' : 'en_US'}" />`,
    `<meta property="og:locale:alternate" content="${lang === 'ru' ? 'en_US' : 'ru_RU'}" />`,
    `<meta property="og:image" content="${esc(base)}/og-image.png" />`,
    `<meta property="og:image:width" content="1200" />`,
    `<meta property="og:image:height" content="630" />`,
    `<meta property="og:image:alt" content="${esc(t('og.imageAlt'))}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${esc(title)}" />`,
    `<meta name="twitter:description" content="${esc(description)}" />`,
    `<meta name="twitter:image" content="${esc(base)}/og-image.png" />`,
  );
  if (jsonLd) lines.push(`<script type="application/ld+json">${ldJson(jsonLd)}</script>`);
  return lines;
}

function fill(template, { lang, headLines, body }) {
  let html = template
    .replace(/<html lang="[^"]*"/, `<html lang="${lang}"`)
    .replace(/\s*<title>[\s\S]*?<\/title>/, '')
    .replace(/\s*<meta name="description"[^>]*>/, '');
  html = html.replace('</head>', `    ${headLines.join('\n    ')}\n  </head>`);
  if (!html.includes('<div id="root"></div>')) throw new Error('шаблон без <div id="root"></div>');
  return html.replace('<div id="root"></div>', `<div id="root">${body}</div>`);
}

function write(file, text) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

export async function prerenderAll() {
  const base = resolveSiteUrl();
  const template = readFileSync(join(DIST, 'index.html'), 'utf8');
  const ssr = await import(pathToFileURL(join(SSR, 'entry-server.js')).href);
  const { ROUTE_TABLE, renderRoute, translate, pageTitle } = ssr;
  const pages = [];
  for (const r of ROUTE_TABLE) {
    if (r.path === '/s/:id') continue;
    const alt = { ru: r.path, en: enPath(r.path) };
    for (const lang of ['ru', 'en']) {
      const t = (k) => translate(lang, k);
      const path = alt[lang];
      const name = r.titleKey.replace(/^page\./, '');
      const title = pageTitle(t(r.titleKey), t('app.title'), t('app.tagline'));
      const description = t(`desc.${name}`);
      const jsonLd =
        r.path === '/'
          ? {
              '@context': 'https://schema.org',
              '@type': 'WebApplication',
              name: t('app.title'),
              url: base + path,
              description,
              inLanguage: lang,
              applicationCategory: 'SecurityApplication',
              operatingSystem: 'Any',
              browserRequirements: 'Requires JavaScript and WebCrypto',
              isAccessibleForFree: true,
              license: 'https://opensource.org/license/mit',
            }
          : null;
      const body = await renderRoute(path);
      const headLines = head({
        base,
        lang,
        title,
        description,
        path,
        alt,
        indexable: r.indexable,
        jsonLd,
        t,
      });
      write(outFile(path), fill(template, { lang, headLines, body }));
      pages.push({ path, alt, indexable: r.indexable });
    }
  }
  // 404 (ФТ-25.6): отдаётся веб-сервером со статусом 404.
  for (const lang of ['ru', 'en']) {
    const t = (k) => translate(lang, k);
    const body = await renderRoute(lang === 'ru' ? '/__not_found__' : '/en/__not_found__');
    const headLines = head({
      base,
      lang,
      title: `${t('page.notFound')} — ${t('app.title')}`,
      description: t('desc.notFound'),
      indexable: false,
      t,
    });
    write(
      join(DIST, lang === 'ru' ? '404.html' : 'en/404.html'),
      fill(template, { lang, headLines, body }),
    );
  }
  // Оболочка одноразовой ссылки: без контента и без пререндера (ключ — только во fragment).
  for (const lang of ['ru', 'en']) {
    const t = (k) => translate(lang, k);
    const headLines = head({
      base,
      lang,
      title: `${t('page.secureLinkOpen')} — ${t('app.title')}`,
      description: t('desc.secureLinkOpen'),
      indexable: false,
      t,
    });
    write(
      join(DIST, lang === 'ru' ? 's/index.html' : 'en/s/index.html'),
      fill(template, { lang, headLines, body: '' }),
    );
  }
  const urls = pages
    .filter((p) => p.indexable)
    .map(
      (p) =>
        `  <url>\n    <loc>${esc(base + p.path)}</loc>\n` +
        `    <xhtml:link rel="alternate" hreflang="ru" href="${esc(base + p.alt.ru)}"/>\n` +
        `    <xhtml:link rel="alternate" hreflang="en" href="${esc(base + p.alt.en)}"/>\n` +
        `    <xhtml:link rel="alternate" hreflang="x-default" href="${esc(base + p.alt.ru)}"/>\n  </url>`,
    );
  write(
    join(DIST, 'sitemap.xml'),
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${urls.join('\n')}\n</urlset>\n`,
  );
  write(
    join(DIST, 'robots.txt'),
    `User-agent: *\nDisallow: /s/\nDisallow: /en/s/\n\nSitemap: ${base}/sitemap.xml\n`,
  );
  console.log(
    `prerender: ${pages.length} страниц + 404 ×2 + оболочка /s ×2, sitemap ${urls.length} URL, база ${base}`,
  );
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  prerenderAll().catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  });
}
