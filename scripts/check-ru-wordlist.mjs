#!/usr/bin/env node
// ПР-06.5: в RU-словаре нет слов из docs/dictionaries/ru-blocklist.txt (критерии — ru-cleaning.md).
// Самопроверка выражений на «чистых» словах; если RU-словарь подключён — проверка каждого слова.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export function loadBlocklist(path = 'docs/dictionaries/ru-blocklist.txt') {
  return readFileSync(path, 'utf8')
    .split('\n')
    .filter((l) => l.trim() && !l.startsWith('#'))
    .map((l) => {
      const [category, source] = l.split('\t');
      if (!category || !source || !source.startsWith('^')) throw new Error(`плохая строка: ${l}`);
      return { category, re: new RegExp(source, 'iu') };
    });
}

export const normalize = (w) => w.toLowerCase().replace(/ё/g, 'е');

export function blocked(word, rules) {
  const w = normalize(word);
  return rules.find((r) => r.re.test(w)) ?? null;
}

/** Обычные слова, которые не должны попадать под выражения (ложные срабатывания). */
export const CLEAN_SAMPLE = [
  'хлеб',
  'тебя',
  'себя',
  'себестоимость',
  'небо',
  'ребёнок',
  'учебник',
  'потребность',
  'гребень',
  'хулиган',
  'художник',
  'ухудшение',
  'захудалый',
  'похудеть',
  'мандарин',
  'мандат',
  'мудрость',
  'бляха',
  'сукно',
  'урожай',
  'наркоз',
  'анализ',
  'аналог',
  'секунда',
  'косяк',
  'рак',
  'лохматый',
  'дебют',
  'идиома',
  'жидкость',
  'хачапури',
  'спидометр',
  'пытливый',
  'убийственно',
  'суккулент',
  'пизанский',
  'гномик',
  'чмокать',
  'падлецо',
  'уродиться',
  'кретон',
  'блюдо',
  'наблюдение',
];

function main() {
  const rules = loadBlocklist();
  const fp = CLEAN_SAMPLE.filter((w) => blocked(w, rules));
  if (fp.length) {
    console.error(`ru-blocklist: ложные срабатывания на обычных словах: ${fp.join(', ')}`);
    process.exit(1);
  }
  const dir = 'packages/generator-core/data/wordlists';
  const ru = existsSync(dir) ? readdirSync(dir).filter((f) => /^ru-.*\.ts$/.test(f)) : [];
  if (!ru.length) {
    console.log(
      `ru-blocklist: ${rules.length} правил; RU-словарь не подключён (О-03) — проверять нечего.`,
    );
  } else {
    const problems = [];
    for (const f of ru) {
      const words = [...readFileSync(`${dir}/${f}`, 'utf8').matchAll(/'([^'\\]+)'/g)].map(
        (m) => m[1],
      );
      for (const w of words) {
        const r = blocked(w, rules);
        if (r) problems.push(`${f}: слово из категории «${r.category}»`);
      }
    }
    if (problems.length) {
      // Сами слова не печатаются (ФТ-24.2) — только категории и файл.
      console.error(problems.join('\n'));
      process.exit(1);
    }
    console.log(`ru-blocklist: ${ru.join(', ')} — совпадений нет.`);
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main();
