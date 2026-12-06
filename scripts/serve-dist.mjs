#!/usr/bin/env node
/**
 * Статический сервер собранного фронта для E2E и локальной проверки — те же правила, что
 * в deploy/Caddyfile.prod.template (ФТ-25.6, ПР-25.4):
 *  - отдаются только существующие файлы и пререндеренные маршруты (`<путь>/index.html`);
 *  - `/s/<id>` и `/en/s/<id>` → оболочка `s/index.html` + `X-Robots-Tag: noindex`;
 *  - всё остальное → 404 со страницей `404.html` (`en/404.html` для `/en/…`), без fallback на index.html;
 *  - заголовки безопасности и строгая CSP (НФТ-БЕЗ-03);
 *  - POST на путь аналитики (`GP_ANALYTICS_PATH`, по умолчанию `/stats/api/event`) → 202 без записи
 *    (заглушка обратного прокси к инструменту; тело не логируется и не сохраняется).
 *
 *   node scripts/serve-dist.mjs [dist] [port]
 */
import { createServer } from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

export const CSP =
  "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self' https://api.pwnedpasswords.com; worker-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'";

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
};

/** Решение по пути: какой файл и с каким статусом отдать. */
export function resolveRequest(root, rawPath) {
  let path;
  try {
    path = decodeURIComponent(rawPath);
  } catch {
    return { status: 400 };
  }
  const isFile = (p) => existsSync(p) && statSync(p).isFile();
  const inRoot = (p) => p === root || p.startsWith(root + sep);
  const en = path === '/en' || path.startsWith('/en/');
  const notFound = { status: 404, file: join(root, en ? 'en/404.html' : '404.html') };
  if (path.includes('\0')) return notFound;
  if (/^\/(en\/)?s\/[A-Za-z0-9_-]+\/?$/.test(path))
    return {
      status: 200,
      file: join(root, en ? 'en/s/index.html' : 's/index.html'),
      noindex: true,
    };
  const target = normalize(join(root, path));
  if (!inRoot(target)) return notFound;
  if (!path.endsWith('/') && isFile(target) && !target.endsWith('404.html'))
    return { status: 200, file: target };
  const index = join(target, 'index.html');
  if (isFile(index) && !/^\/(en\/)?s\/?$/.test(path)) return { status: 200, file: index };
  return notFound;
}

export function startServer(root, port, analyticsPath = '/stats/api/event') {
  const abs = resolve(root);
  const server = createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://local');
    const common = {
      'Content-Security-Policy': CSP,
      'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Cross-Origin-Opener-Policy': 'same-origin',
    };
    if (url.pathname === analyticsPath) {
      if (req.method !== 'POST') {
        res.writeHead(405, common).end();
        return;
      }
      req.resume();
      req.on('end', () => res.writeHead(202, common).end());
      return;
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, common).end();
      return;
    }
    const r = resolveRequest(abs, url.pathname);
    if (!r.file || !existsSync(r.file)) {
      res.writeHead(r.status, { ...common, 'Content-Type': 'text/plain' }).end(String(r.status));
      return;
    }
    const headers = {
      ...common,
      'Content-Type': TYPES[extname(r.file)] ?? 'application/octet-stream',
    };
    if (r.noindex || r.status === 404) headers['X-Robots-Tag'] = 'noindex';
    res.writeHead(r.status, headers);
    res.end(req.method === 'HEAD' ? undefined : readFileSync(r.file));
  });
  server.listen(port, '127.0.0.1');
  return server;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const root = process.argv[2] ?? 'frontend/dist';
  const port = Number(process.argv[3] ?? 4173);
  startServer(root, port, process.env.GP_ANALYTICS_PATH ?? '/stats/api/event');
  console.log(`serve-dist: http://localhost:${port} (${root})`);
}
