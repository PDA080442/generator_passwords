#!/usr/bin/env node
/**
 * Автогенерация списка лицензий клиентской сборки (ФТ-24.4, ПР-24.3).
 * Источник — дерево `npm ls --workspace frontend --omit=dev --all --json` и поле `license`
 * каждого пакета в node_modules. Результат — frontend/src/data/licenses.json (его показывает
 * страница «Лицензии»). Пакеты только с типами (@types/*, @webgpu/types, csstype) в браузер
 * не попадают и исключаются; собственные workspace-пакеты — тоже.
 *
 *   node scripts/gen-licenses.mjs          — перезаписать JSON
 *   node scripts/gen-licenses.mjs --check  — сверить JSON с деревом и с THIRD_PARTY_LICENSES.md
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname;
const OUT = join(ROOT, 'frontend/src/data/licenses.json');
const TYPE_ONLY = new Set(['@webgpu/types', 'csstype']);

function collect() {
  const raw = execFileSync(
    'npm',
    ['ls', '--workspace', 'frontend', '--omit=dev', '--all', '--json'],
    {
      cwd: ROOT,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    },
  );
  const seen = new Map();
  const walk = (node) => {
    for (const [name, dep] of Object.entries(node.dependencies ?? {})) {
      const skip =
        name.startsWith('@types/') ||
        TYPE_ONLY.has(name) ||
        String(dep.resolved ?? '').startsWith('file:');
      if (!skip && dep.version && !seen.has(name)) seen.set(name, dep.version);
      walk(dep);
    }
  };
  walk(JSON.parse(raw));
  return [...seen]
    .map(([name, version]) => {
      const pkg = JSON.parse(
        readFileSync(join(ROOT, 'node_modules', name, 'package.json'), 'utf8'),
      );
      if (pkg.version !== version)
        throw new Error(`${name}: в node_modules ${pkg.version}, ожидалась ${version}`);
      const license =
        typeof pkg.license === 'string' ? pkg.license : (pkg.license?.type ?? 'UNKNOWN');
      return { name, version, license };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

const list = collect();
const text = JSON.stringify(list, null, 2) + '\n';
if (process.argv.includes('--check')) {
  const errors = [];
  if (readFileSync(OUT, 'utf8') !== text)
    errors.push(
      'frontend/src/data/licenses.json устарел — запустите node scripts/gen-licenses.mjs',
    );
  const tpl = readFileSync(join(ROOT, 'THIRD_PARTY_LICENSES.md'), 'utf8');
  for (const p of list) {
    if (!tpl.includes(p.name)) errors.push(`THIRD_PARTY_LICENSES.md: нет пакета ${p.name}`);
    if (!tpl.includes(p.version))
      errors.push(`THIRD_PARTY_LICENSES.md: нет версии ${p.name}@${p.version}`);
  }
  const allowed = new Set(['MIT', 'ISC', 'BSD-3-Clause', 'BSD-2-Clause', 'Apache-2.0', 'OFL-1.1']);
  for (const p of list)
    if (!allowed.has(p.license))
      errors.push(`${p.name}: лицензия ${p.license} не в списке разрешённых`);
  if (errors.length) {
    console.error(errors.join('\n'));
    process.exit(1);
  }
  console.log(`licenses: ${list.length} пакетов, совпадает с JSON и THIRD_PARTY_LICENSES.md`);
} else {
  writeFileSync(OUT, text);
  console.log(`licenses: записано ${list.length} пакетов → frontend/src/data/licenses.json`);
}
