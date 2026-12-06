#!/usr/bin/env node
/**
 * Сверка таблицы раскладок (packages/generator-core/data/layouts/win-ru-us.ts) с данными
 * xkeyboard-config: ru(winkeys) — вариант «как в Windows» — и us(basic). ПР-17.4, Э6.5.
 * Это вторичный машиночитаемый источник; проверка на реальных устройствах — Э9 (О-08).
 * Запуск: node scripts/verify-layout-xkb.mjs [путь к xkb, по умолчанию /usr/share/X11/xkb]
 * Если данных xkb нет — выходит с кодом 0 и сообщением (в CI шаг необязательный).
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const XKB = process.argv[2] ?? '/usr/share/X11/xkb';
const KEYS = {
  TLDE: 'Backquote',
  BKSL: 'Backslash',
  ...Object.fromEntries(
    [...'1234567890'].map((d, i) => [`AE${String(i + 1).padStart(2, '0')}`, `Digit${d}`]),
  ),
  AE11: 'Minus',
  AE12: 'Equal',
  ...Object.fromEntries(
    [...'QWERTYUIOP'].map((c, i) => [`AD${String(i + 1).padStart(2, '0')}`, `Key${c}`]),
  ),
  AD11: 'BracketLeft',
  AD12: 'BracketRight',
  ...Object.fromEntries(
    [...'ASDFGHJKL'].map((c, i) => [`AC${String(i + 1).padStart(2, '0')}`, `Key${c}`]),
  ),
  AC10: 'Semicolon',
  AC11: 'Quote',
  ...Object.fromEntries(
    [...'ZXCVBNM'].map((c, i) => [`AB${String(i + 1).padStart(2, '0')}`, `Key${c}`]),
  ),
  AB08: 'Comma',
  AB09: 'Period',
  AB10: 'Slash',
};
const NAMED = {
  grave: '`',
  asciitilde: '~',
  exclam: '!',
  at: '@',
  numbersign: '#',
  dollar: '$',
  percent: '%',
  asciicircum: '^',
  ampersand: '&',
  asterisk: '*',
  parenleft: '(',
  parenright: ')',
  minus: '-',
  underscore: '_',
  equal: '=',
  plus: '+',
  bracketleft: '[',
  braceleft: '{',
  bracketright: ']',
  braceright: '}',
  semicolon: ';',
  colon: ':',
  apostrophe: "'",
  quotedbl: '"',
  backslash: '\\',
  bar: '|',
  comma: ',',
  less: '<',
  period: '.',
  greater: '>',
  slash: '/',
  question: '?',
  numerosign: '№',
  space: ' ',
};
const CYR = {
  io: 'ё',
  shorti: 'й',
  tse: 'ц',
  u: 'у',
  ka: 'к',
  ie: 'е',
  en: 'н',
  ghe: 'г',
  sha: 'ш',
  shcha: 'щ',
  ze: 'з',
  ha: 'х',
  hardsign: 'ъ',
  ef: 'ф',
  yeru: 'ы',
  ve: 'в',
  a: 'а',
  pe: 'п',
  er: 'р',
  o: 'о',
  el: 'л',
  de: 'д',
  zhe: 'ж',
  e: 'э',
  ya: 'я',
  che: 'ч',
  es: 'с',
  em: 'м',
  i: 'и',
  te: 'т',
  softsign: 'ь',
  be: 'б',
  yu: 'ю',
};
function sym(name) {
  if (name.length === 1) return name;
  if (name in NAMED) return NAMED[name];
  const m = /^Cyrillic_(\w+)$/.exec(name);
  if (m) {
    const low = CYR[m[1].toLowerCase()];
    if (low) return m[1] === m[1].toLowerCase() ? low : low.toUpperCase();
  }
  throw new Error(`неизвестный keysym: ${name}`);
}
function block(file, name) {
  const src = readFileSync(join(XKB, 'symbols', file), 'utf8');
  const start = src.indexOf(`xkb_symbols "${name}"`);
  if (start < 0) throw new Error(`${file}(${name}) не найден`);
  const body = src.slice(start, src.indexOf('\n};', start));
  const out = {};
  for (const inc of body.matchAll(/include "(\w+)\((\w+)\)"/g)) {
    if (inc[1] === file) Object.assign(out, block(inc[1], inc[2]));
  }
  for (const k of body.matchAll(/key <(\w+)>\s*\{\s*\[\s*([^\]]+)\]/g)) {
    const [a, b] = k[2].split(',').map((s) => s.trim());
    if (KEYS[k[1]]) out[KEYS[k[1]]] = [sym(a), sym(b)];
  }
  return out;
}

if (!existsSync(join(XKB, 'symbols', 'ru'))) {
  console.log(`verify-layout-xkb: нет данных xkb в ${XKB} — пропуск.`);
  process.exit(0);
}
const { WIN_RU_US } = await import('../packages/generator-core/data/layouts/win-ru-us.ts');
const ru = block('ru', 'winkeys');
const us = block('us', 'basic');
let bad = 0;
for (const row of WIN_RU_US) {
  if (row.code === 'Space') continue; // пробел задаётся в pc(pc105), одинаков в обеих раскладках
  for (const [lang, ref] of [
    ['us', us],
    ['ru', ru],
  ]) {
    const want = ref[row.code];
    if (!want) {
      console.error(`${row.code}: нет в xkb ${lang}`);
      bad++;
    } else if (want[0] !== row[lang][0] || want[1] !== row[lang][1]) {
      console.error(`${row.code} ${lang}: таблица ${row[lang].join(' ')} ≠ xkb ${want.join(' ')}`);
      bad++;
    }
  }
}
console.log(`verify-layout-xkb: ${WIN_RU_US.length} клавиш × 2 раскладки, расхождений: ${bad}`);
process.exit(bad ? 1 : 0);
