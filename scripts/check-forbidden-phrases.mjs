#!/usr/bin/env node
// Приложение Б ТЗ: линтер запрещённых формулировок по i18n-ресурсам и метаданным страниц
// (ПР-03.3, ПР-09.4, ПР-20.3). Список расширяется по мере появления текстов.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const SCAN = [
  /^frontend\/src\/i18n\//,
  /^frontend\/index\.html$/,
  /^frontend\/public\/.*\.(html|json|txt|xml)$/,
  // документация (Приложение Б: «линт по i18n-ресурсам, метаданным страниц, документации»)
  /^(README|SECURITY|THIRD_PARTY_LICENSES)\.md$/,
  /^docs\/.*\.md$/,
];

/** Строка, которая цитирует запрещённую формулировку как пример (ТЗ, ADR, тесты линтера). */
const QUOTE_OK = /forbidden-phrase-ok|Приложени[еяи] Б|Appendix B|запрещ[её]нн|forbidden/i;

/** [регулярное выражение, класс из Приложения Б] */
export const FORBIDDEN = [
  [
    /невозможно\s+взломать|impossible\s+to\s+(crack|hack)|uncrackable|unhackable/i,
    'Б.2 гарантия невзламываемости',
  ],
  [
    /абсолютно\s+безопасн|absolutely\s+secure|100\s*%\s*(защит|secure|protect)/i,
    'Б.2 гарантия безопасности',
  ],
  [/взлом\s+исключ|гарантированн|guaranteed/i, 'Б.2 гарантии'],
  [
    /(ритуал|движени[ея]\s+мыш|жест|перемешивани)[^.]{0,60}(стойче|надёжнее|надежнее|случайнее|усилива|безопаснее|сильнее)/i,
    'Б.1 обещания ритуала',
  ],
  [
    /(stronger|more\s+random|boosts?\s+entropy)[^.]{0,40}(mouse|gesture|ritual|mixing)|(mouse|gesture|ritual|mixing)[^.]{0,40}(stronger|safer|more\s+random|boosts?\s+entropy)/i,
    'Б.1 обещания ритуала',
  ],
  [
    /автоочистк[^.]{0,40}гарантир|clear(ing)?\s+the\s+clipboard[^.]{0,40}guarantee/i,
    'Б.6 гарантия очистки буфера',
  ],
  [
    /не\s+покидает\s+(ваше\s+|ваш\s+)?(устройств|браузер|компьютер)(?![^.]{0,120}(кроме|исключени))|never\s+leaves\s+your\s+(device|browser|computer)(?![^.]{0,120}(except|unless))/i,
    'Б.4 «не покидает устройство» без исключений',
  ],
  [
    /взломают\s+за|будет\s+взломан\s+за|(will\s+be|gets?)\s+cracked\s+in\s+\d/i,
    'Б.3 время перебора как факт',
  ],
  [/никогда\s+ничего\s+не\s+логир|never\s+log\s+anything/i, 'Б.5 «ничего не логируем»'],
  [
    /лучше,?\s+чем\s+у\s+конкурент|единственный\s+в\s+росси|better\s+than\s+competitors/i,
    'Б.7 сравнительные заявления',
  ],
  [/\bMVP\b|\bv2\b|скоро\s+будет|в\s+разработке|coming\s+soon/i, 'Б.8 метки MVP/v2/скоро'],
  [/(^|[^\d])4\s*[–-]\s*128([^\d]|$)/, 'ФТ-03.1 продуктовый диапазон 4–128'],
];

/** Классы Приложения Б, найденные в строке (пустой массив — чисто). */
export function findForbidden(line) {
  return FORBIDDEN.filter(([re]) => re.test(line)).map(([, why]) => why);
}

function main() {
  const files = execFileSync('git', ['ls-files', '-co', '--exclude-standard', '-z'], {
    encoding: 'utf8',
  })
    .split('\0')
    .filter((f) => f && SCAN.some((re) => re.test(f)));

  const problems = [];
  for (const file of files) {
    let text;
    try {
      text = readFileSync(file, 'utf8');
    } catch {
      continue;
    }
    text.split('\n').forEach((line, i) => {
      if (!file.startsWith('frontend/') && QUOTE_OK.test(line)) return;
      for (const [re, why] of FORBIDDEN)
        if (re.test(line)) problems.push(`${file}:${i + 1}: ${why}: ${line.trim()}`);
    });
  }

  if (problems.length) {
    console.error('Запрещённые формулировки (Приложение Б ТЗ):\n  ' + problems.join('\n  '));
    process.exit(1);
  }
  console.log(`Приложение Б: запрещённых формулировок нет (${files.length} файлов).`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main();
