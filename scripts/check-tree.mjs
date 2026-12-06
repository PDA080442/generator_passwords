#!/usr/bin/env node
// ИНВ-15: в дереве репозитория нет password_history.json, __pycache__, .env с секретами, node_modules.
import { execFileSync } from 'node:child_process';

const files = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' })
  .split('\0')
  .filter(Boolean);

const rules = [
  [/(^|\/)password_history[^/]*$/i, 'файл истории паролей (Р-17)'],
  [/(^|\/)__pycache__\//, '__pycache__'],
  [/\.py[cod]$/, 'скомпилированный Python'],
  [/(^|\/)\.env(\.(?!example$)[^/]+)?$/, '.env с возможными секретами'],
  [/(^|\/)node_modules\//, 'node_modules'],
  [/(^|\/)\.venv\//, 'виртуальное окружение Python'],
  [/\.(pem|key|p12|pfx)$/i, 'ключи/сертификаты'],
];

const violations = [];
for (const file of files) {
  for (const [re, why] of rules) if (re.test(file)) violations.push(`${file} — ${why}`);
}

if (violations.length) {
  console.error('ИНВ-15: в дереве репозитория запрещённые файлы:\n  ' + violations.join('\n  '));
  process.exit(1);
}
console.log(`ИНВ-15: дерево чистое (${files.length} файлов проверено).`);
