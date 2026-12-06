#!/usr/bin/env node
// Импорт списков частых паролей и PIN (ФТ-07.2 (г), ФТ-14, О-07, ЛИЦ-05) — предложение ADR-027.
// Источник: набор Mark Burnett «10 million passwords» (2015, передан автором в общественное достояние),
// в редакции SecLists (Daniel Miessler, MIT) на зафиксированном коммите. Скрипт воспроизводим:
// скачивает файлы по SHA коммита, сверяет SHA-256 и пишет TS-модули в packages/generator-core/data/.
//   node scripts/import-common-lists.mjs            — скачать и записать
//   node scripts/import-common-lists.mjs --check    — убедиться, что файлы в репозитории совпадают
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

const COMMIT = 'c2920da8a685ea1a0c88ddbe0898a650b006ba5d';
const BASE = `https://raw.githubusercontent.com/danielmiessler/SecLists/${COMMIT}/Passwords/Common-Credentials/`;
const FILES = {
  top: {
    name: 'xato-net-10-million-passwords-10000.txt',
    sha256: 'c63d5e4ccc31344d662583cc39ca4bd5bd20517ff1d24501f0c4e0c22d9b722a',
  },
  full: {
    name: 'xato-net-10-million-passwords.txt',
    sha256: 'c95989fecfae9c91aa9f5c730344d5cabd6335bb094c9c60aba16bf1742a72fe',
  },
};
const RETRIEVED = '2026-12-06';
const PIN_COUNT = 100;
const OUT_PW = 'packages/generator-core/data/common-passwords-xato.ts';
const OUT_PIN = 'packages/generator-core/data/common-pins.ts';

async function load(f) {
  const local = process.env.GP_LISTS_DIR ? `${process.env.GP_LISTS_DIR}/${f.name}` : null;
  const buf = local
    ? readFileSync(local)
    : Buffer.from(await (await fetch(BASE + f.name)).arrayBuffer());
  const sha = createHash('sha256').update(buf).digest('hex');
  if (sha !== f.sha256) throw new Error(`${f.name}: sha256 ${sha} ≠ ${f.sha256}`);
  return buf.toString('utf8').split(/\r?\n/);
}

const SOURCE = `{
  name: 'Mark Burnett, «10 million passwords» (2015) — xato-net-10-million-passwords, SecLists',
  url: '${BASE}',
  commit: '${COMMIT}',
  license: 'набор данных — общественное достояние (заявление автора); сборка SecLists — MIT',
  retrieved: '${RETRIEVED}',
}`;

function header(what) {
  return `/**
 * ${what}
 *
 * Сгенерировано scripts/import-common-lists.mjs — не редактировать вручную (ADR-027, О-07: предложение,
 * ждёт решения владельца). Используется только локально в браузере для оценки; в сеть не уходит.
 */
`;
}

const top = await load(FILES.top);
const seen = new Set();
const pw = [];
for (const raw of top) {
  const w = raw.trim().toLowerCase();
  if (w.length < 3 || w.length > 32 || !/^[\x21-\x7e]+$/.test(w) || seen.has(w)) continue;
  seen.add(w);
  pw.push(w);
}

const full = await load(FILES.full);
const pins = [];
for (const raw of full) {
  const w = raw.trim();
  if (/^\d{4}$/.test(w) && !pins.includes(w)) pins.push(w);
  if (pins.length === PIN_COUNT) break;
}

const pwTs =
  header(
    `Частые пароли (${pw.length}), порядок ≈ частота: первые 10 000 набора, нижний регистр, без дублей, длина 3–32, печатный ASCII.`,
  ) +
  `export const COMMON_PASSWORDS_XATO_SOURCE = ${SOURCE} as const;\n\n` +
  `export const COMMON_PASSWORDS_XATO: readonly string[] = Object.freeze(${JSON.stringify(pw)});\n`;

const pinTs =
  header(
    `Частые 4-значные PIN (ФТ-07.2 (г)): ${PIN_COUNT} самых частых 4-значных числовых паролей набора (приближение к частым PIN; годы и ряды также покрыты правилами (а)–(в) docs/spec/pin-weak.md).`,
  ) +
  `export const COMMON_PINS_SOURCE = ${SOURCE} as const;\n\n` +
  `export const COMMON_PINS: readonly string[] = Object.freeze(${JSON.stringify(pins)});\n`;

if (process.argv.includes('--check')) {
  const bad = [
    [OUT_PW, pwTs],
    [OUT_PIN, pinTs],
  ].filter(([p, c]) => readFileSync(p, 'utf8') !== c);
  if (bad.length) {
    console.error('Списки не совпадают с источником: ' + bad.map((b) => b[0]).join(', '));
    process.exit(1);
  }
  console.log('Списки частых паролей и PIN совпадают с источником.');
} else {
  writeFileSync(OUT_PW, pwTs);
  writeFileSync(OUT_PIN, pinTs);
  console.log(`passwords: ${pw.length}, pins: ${pins.length}`);
}
