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
  for (const m of html.matchAll(/<script\b([^>]*)>/gi)) {
    if (!/\bsrc\s*=/.test(m[1] ?? '')) problems.push(`${file}: inline <script>`);
  }
  if (/\son[a-z]+\s*=/i.test(html)) problems.push(`${file}: inline event handler`);
  for (const m of html.matchAll(/\b(?:src|href)\s*=\s*"(https?:)?\/\/([^"/]+)/gi)) {
    problems.push(`${file}: external resource ${m[2]}`);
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
