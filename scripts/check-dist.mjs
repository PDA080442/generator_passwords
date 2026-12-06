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

if (htmlFiles.length === 0) problems.push(`${root}: no HTML files found`);
if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(1);
}
console.log(`dist: ${htmlFiles.length} HTML-файлов без inline-скриптов и внешних ресурсов.`);
