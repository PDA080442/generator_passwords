#!/usr/bin/env node
// Э9.6, ПР-24.2: docs/how-it-works-evidence.md ссылается только на существующие файлы и тесты.
// Каждый путь в `…` должен существовать (для `file::name` — и имя в файле), каждое «название»
// теста — встречаться в одном из файлов той же строки таблицы.
import { existsSync, readFileSync } from 'node:fs';

const doc = readFileSync('docs/how-it-works-evidence.md', 'utf8');
const problems = [];
const base = (p) => p.split('::')[0];
const resolve = (p, rowFiles) => {
  if (existsSync(p)) return p;
  // короткая ссылка «generator.spec.ts» → путь из той же строки или frontend/e2e
  const guess = [
    ...rowFiles,
    `frontend/e2e/${p}`,
    `frontend/test/${p}`,
    `packages/generator-core/test/${p}`,
  ].find((f) => f.endsWith('/' + p) && existsSync(f));
  return guess ?? null;
};
for (const line of doc.split('\n').filter((l) => l.startsWith('| ') && !l.startsWith('| Раздел'))) {
  const refs = [...line.matchAll(/`([^`]+\.(?:ts|tsx|mjs|py|md)(?:::[\w]+)?)`/g)].map((m) => m[1]);
  const files = [];
  for (const r of refs) {
    const f = resolve(base(r), files);
    if (!f) {
      problems.push(`нет файла: ${r}`);
      continue;
    }
    files.push(f);
    const fn = r.split('::')[1];
    if (fn && !readFileSync(f, 'utf8').includes(`def ${fn}`)) problems.push(`нет теста ${r}`);
  }
  for (const m of line.matchAll(/«([^»]+)»/g)) {
    const name = m[1].replace(/…$/, '').trim();
    if (!/[a-zA-Z]{3}/.test(name)) continue; // русские цитаты текста страницы, не имена тестов
    if (!files.some((f) => readFileSync(f, 'utf8').includes(name)))
      problems.push(`тест «${name}» не найден в ${files.join(', ') || '(нет файлов)'}`);
  }
}
if (problems.length) {
  console.error('evidence:\n  - ' + problems.join('\n  - '));
  process.exit(1);
}
console.log('evidence: все ссылки «Как это работает» → тесты существуют.');
