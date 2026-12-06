import { toCodepoints } from './charsets';

/**
 * Диктовка «по знакам» (ФТ-18, ДТ-11). Таблица — предложение (docs/spec/dictation.md, ждёт решения
 * владельца): ровно одна форма на символ; латиница — по фонетическому алфавиту ИКАО (NATO), с
 * пометкой регистра, чтобы различать `0/O`, `1/l/I`, `B/V`.
 */
type Pair = readonly [ru: string, en: string];

const ICAO: Record<string, Pair> = {
  a: ['Альфа', 'Alfa'],
  b: ['Браво', 'Bravo'],
  c: ['Чарли', 'Charlie'],
  d: ['Дельта', 'Delta'],
  e: ['Эхо', 'Echo'],
  f: ['Фокстрот', 'Foxtrot'],
  g: ['Гольф', 'Golf'],
  h: ['Хотел', 'Hotel'],
  i: ['Индия', 'India'],
  j: ['Джульетт', 'Juliett'],
  k: ['Кило', 'Kilo'],
  l: ['Лима', 'Lima'],
  m: ['Майк', 'Mike'],
  n: ['Новембер', 'November'],
  o: ['Оскар', 'Oscar'],
  p: ['Папа', 'Papa'],
  q: ['Квебек', 'Quebec'],
  r: ['Ромео', 'Romeo'],
  s: ['Сьерра', 'Sierra'],
  t: ['Танго', 'Tango'],
  u: ['Юниформ', 'Uniform'],
  v: ['Виктор', 'Victor'],
  w: ['Виски', 'Whiskey'],
  x: ['Экс-рей', 'X-ray'],
  y: ['Янки', 'Yankee'],
  z: ['Зулу', 'Zulu'],
};

const DIGITS: Pair[] = [
  ['ноль', 'zero'],
  ['один', 'one'],
  ['два', 'two'],
  ['три', 'three'],
  ['четыре', 'four'],
  ['пять', 'five'],
  ['шесть', 'six'],
  ['семь', 'seven'],
  ['восемь', 'eight'],
  ['девять', 'nine'],
];

const SYMBOLS: Record<string, Pair> = {
  ' ': ['пробел', 'space'],
  '!': ['восклицательный знак', 'exclamation mark'],
  '"': ['двойная кавычка', 'double quote'],
  '#': ['решётка', 'hash'],
  $: ['доллар', 'dollar'],
  '%': ['процент', 'percent'],
  '&': ['амперсанд', 'ampersand'],
  "'": ['апостроф', 'apostrophe'],
  '(': ['открывающая круглая скобка', 'left parenthesis'],
  ')': ['закрывающая круглая скобка', 'right parenthesis'],
  '*': ['звёздочка', 'asterisk'],
  '+': ['плюс', 'plus'],
  ',': ['запятая', 'comma'],
  '-': ['дефис', 'hyphen'],
  '.': ['точка', 'period'],
  '/': ['косая черта', 'slash'],
  ':': ['двоеточие', 'colon'],
  ';': ['точка с запятой', 'semicolon'],
  '<': ['знак меньше', 'less-than sign'],
  '=': ['равно', 'equals sign'],
  '>': ['знак больше', 'greater-than sign'],
  '?': ['вопросительный знак', 'question mark'],
  '@': ['собака', 'at sign'],
  '[': ['открывающая квадратная скобка', 'left square bracket'],
  '\\': ['обратная косая черта', 'backslash'],
  ']': ['закрывающая квадратная скобка', 'right square bracket'],
  '^': ['циркумфлекс', 'caret'],
  _: ['подчёркивание', 'underscore'],
  '`': ['обратный апостроф', 'backtick'],
  '{': ['открывающая фигурная скобка', 'left curly brace'],
  '|': ['вертикальная черта', 'vertical bar'],
  '}': ['закрывающая фигурная скобка', 'right curly brace'],
  '~': ['тильда', 'tilde'],
  '№': ['знак номера', 'numero sign'],
};

export interface DictationItem {
  readonly char: string;
  readonly text: string;
  readonly kind: 'upper' | 'lower' | 'digit' | 'symbol' | 'cyrillic' | 'other';
}

/** Расшифровка одного символа. */
export function dictateChar(ch: string, locale: 'ru' | 'en'): DictationItem {
  const li = locale === 'ru' ? 0 : 1;
  const lower = ch.toLowerCase();
  if (/^[a-z]$/.test(lower) && ICAO[lower]) {
    const upper = ch !== lower;
    const word = ICAO[lower][li];
    const text =
      locale === 'ru'
        ? `${upper ? 'заглавная' : 'строчная'} латинская ${ch} — ${word}`
        : `${upper ? 'capital' : 'small'} ${ch} — ${word}`;
    return { char: ch, text, kind: upper ? 'upper' : 'lower' };
  }
  if (/^[0-9]$/.test(ch)) {
    const word = (DIGITS[Number(ch)] as Pair)[li];
    return { char: ch, text: locale === 'ru' ? `цифра ${word}` : `digit ${word}`, kind: 'digit' };
  }
  const sym = SYMBOLS[ch];
  if (sym) return { char: ch, text: sym[li], kind: 'symbol' };
  if (/^[\u0400-\u04FF]$/u.test(ch)) {
    const upper = ch !== ch.toLowerCase();
    const text =
      locale === 'ru'
        ? `${upper ? 'заглавная' : 'строчная'} русская ${ch.toLowerCase()}`
        : `${upper ? 'capital' : 'small'} Cyrillic ${ch.toLowerCase()}`;
    return { char: ch, text, kind: 'cyrillic' };
  }
  const cp = (ch.codePointAt(0) as number).toString(16).toUpperCase().padStart(4, '0');
  return {
    char: ch,
    text: locale === 'ru' ? `символ U+${cp}` : `character U+${cp}`,
    kind: 'other',
  };
}

export function dictate(value: string, locale: 'ru' | 'en'): DictationItem[] {
  return toCodepoints(value).map((ch) => dictateChar(ch, locale));
}

/** Все однозначные формы — для теста полноты (ПР-18.1). */
export function dictationTable(locale: 'ru' | 'en'): Map<string, string> {
  const m = new Map<string, string>();
  for (let c = 0x20; c <= 0x7e; c++) {
    const ch = String.fromCharCode(c);
    m.set(ch, dictateChar(ch, locale).text);
  }
  return m;
}
