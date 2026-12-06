#!/usr/bin/env node
// Сборка совместима со строгой CSP: в HTML нет inline-скриптов и inline-обработчиков (НФТ-БЕЗ-03),
// и в статике нет внешних URL скриптов/стилей (ИНВ-09).
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const root = process.argv[2] ?? 'frontend/dist';
const htmlFiles = [];
(function walk(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p);
    else if (p.endsWith('.html')) htmlFiles.push(p);
  }
})(root);

const problems = [];
for (const file of htmlFiles) {
  const html = readFileSync(file, 'utf8');
  for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    const attrs = m[1] ?? '';
    if (/\btype\s*=\s*"application\/ld\+json"/.test(attrs)) {
      // Неисполняемый блок данных (ФТ-25.5): CSP его не исполняет; проверяем, что это JSON.
      try {
        JSON.parse(m[2] ?? '');
      } catch {
        problems.push(`${file}: невалидный JSON-LD`);
      }
      continue;
    }
    if (!/\bsrc\s*=/.test(attrs)) problems.push(`${file}: inline <script>`);
  }
  if (/\son[a-z]+\s*=/i.test(html)) problems.push(`${file}: inline event handler`);
  // Атрибут style в статическом HTML блокируется CSP `style-src 'self'` (стили из JS — разрешены).
  if (/<[a-z][^>]*\sstyle\s*=/i.test(html)) problems.push(`${file}: inline style attribute`);
  // Внешние ресурсы, которые браузер загрузит сам (ИНВ-09). Ссылки <a href> и
  // <link rel="canonical|alternate"> — не загрузки.
  const loads = [
    ...html.matchAll(/<(?:script|img|iframe|source|video|audio)\b[^>]*\bsrc\s*=\s*"([^"]*)"/gi),
    ...[...html.matchAll(/<link\b([^>]*)>/gi)]
      .filter((l) => !/\brel\s*=\s*"(canonical|alternate)"/i.test(l[1] ?? ''))
      .map((l) => (l[1] ?? '').match(/\bhref\s*=\s*"([^"]*)"/) ?? [null, '']),
  ];
  for (const m of loads) {
    const ext = /^(?:https?:)?\/\/([^/]+)/i.exec(m[1] ?? '');
    if (ext) problems.push(`${file}: external resource ${ext[1]}`);
  }
}

// НФТ-ПР-04 / ФТ-16.5: первый чанк ≤ 200 КБ gzip, тяжёлые сцены — не в нём и не в preload.
import { gzipSync } from 'node:zlib';
const index = join(root, 'index.html');
try {
  const html = readFileSync(index, 'utf8');
  const entry = html.match(/<script[^>]+src="\/?([^"]+\.js)"/)?.[1];
  if (entry) {
    const code = readFileSync(join(root, entry));
    const kb = gzipSync(code).length / 1024;
    if (kb > 200) problems.push(`${entry}: ${kb.toFixed(1)} KB gzip > 200 KB`);
    if (/WebGLRenderer|PIXI\.|new Application\(/.test(code.toString()))
      problems.push(`${entry}: сцены Three/Pixi попали в первый чанк`);
  }
  if (/modulepreload[^>]+(lockScene|pixiApp|scenariosScene|ritualPad)/.test(html))
    problems.push('index.html: preload тяжёлой сцены');
} catch {
  /* нет index.html — сообщит проверка ниже */
}

if (htmlFiles.length === 0) problems.push(`${root}: no HTML files found`);
if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(1);
}
console.log(`dist: ${htmlFiles.length} HTML-файлов без inline-скриптов и внешних ресурсов.`);
