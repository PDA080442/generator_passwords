import { InvalidOptionsError, LimitError } from './errors';
import { LIMITS } from './limits';

/** Набор символов; единица — кодпоинт Unicode (ФТ-05.4). */
export interface CharSet {
  readonly id: string;
  readonly label: string;
  readonly chars: readonly string[];
}

/** Разбивает строку на кодпоинты (не UTF-16 единицы). */
export function toCodepoints(text: string): string[] {
  return Array.from(text);
}

/** Удаляет повторы, сохраняя порядок первого появления (дубли не увеличивают вес — ФТ-05.4). */
export function uniqueChars(chars: Iterable<string>): string[] {
  return [...new Set(chars)];
}

function range(from: string, to: string): string[] {
  const out: string[] = [];
  for (let c = from.codePointAt(0) as number; c <= (to.codePointAt(0) as number); c++) {
    out.push(String.fromCodePoint(c));
  }
  return out;
}

function makeSet(id: string, label: string, chars: readonly string[]): CharSet {
  return Object.freeze({ id, label, chars: Object.freeze(uniqueChars(chars)) });
}

/** Спецсимволы старого приложения — набор `special` по умолчанию (ТЗ §14.3). */
export const LEGACY_SPECIALS = '!@#$%^&*()-_=+[]{}|;:,.<>?/';

/** Стандартные наборы (ТЗ §14.3): строчные, заглавные, цифры, спецсимволы. */
export const STANDARD_SETS = Object.freeze({
  lower: makeSet('lower', 'a–z', range('a', 'z')),
  upper: makeSet('upper', 'A–Z', range('A', 'Z')),
  digits: makeSet('digits', '0–9', range('0', '9')),
  special: makeSet('special', LEGACY_SPECIALS, toCodepoints(LEGACY_SPECIALS)),
});

export type StandardSetId = keyof typeof STANDARD_SETS;

/**
 * «Похожие» символы (ФТ-04.1; список — docs/spec/ambiguous.md, ждёт утверждения владельцем).
 * Минимум по ТЗ: I l 1 | O 0 o.
 */
export const AMBIGUOUS_CHARS: readonly string[] = Object.freeze([
  'I',
  'l',
  '1',
  '|',
  'O',
  '0',
  'o',
]);

export interface RejectedChar {
  readonly char: string;
  readonly reason: 'control' | 'format' | 'combining' | 'whitespace' | 'astral' | 'surrogate';
}

export interface CustomCharsetResult {
  readonly set: CharSet;
  /** Отвергнутые кодпоинты с причиной — UI показывает предупреждение (ФТ-05.4). */
  readonly rejected: readonly RejectedChar[];
  /** Сколько повторов схлопнуто. */
  readonly duplicatesRemoved: number;
}

const RE_CONTROL = /^\p{Cc}$/u;
const RE_FORMAT = /^\p{Cf}$/u;
const RE_COMBINING = /^\p{M}$/u;
const RE_WHITESPACE = /^[\p{Z}\s]$/u;
const RE_SURROGATE = /^\p{Cs}$/u;

/**
 * Правило своих наборов (docs/spec/custom-charsets.md, предложение):
 * принимаются только видимые кодпоинты BMP; отвергаются управляющие (Cc), форматные/нулевой ширины (Cf),
 * комбинирующие (M), пробельные (Z, \s), одиночные суррогаты и символы вне BMP.
 * Повторы схлопываются. Пустой результат — `InvalidOptionsError` (ФТ-05.5).
 */
export function parseCustomCharset(id: string, label: string, input: string): CustomCharsetResult {
  const raw = toCodepoints(input);
  const rejected: RejectedChar[] = [];
  const accepted: string[] = [];
  for (const ch of raw) {
    const cp = ch.codePointAt(0) as number;
    let reason: RejectedChar['reason'] | undefined;
    if (RE_SURROGATE.test(ch)) reason = 'surrogate';
    else if (cp > 0xffff) reason = 'astral';
    else if (RE_CONTROL.test(ch)) reason = 'control';
    else if (RE_FORMAT.test(ch)) reason = 'format';
    else if (RE_COMBINING.test(ch)) reason = 'combining';
    else if (RE_WHITESPACE.test(ch)) reason = 'whitespace';
    if (reason) rejected.push({ char: ch, reason });
    else accepted.push(ch);
  }
  const unique = uniqueChars(accepted);
  if (unique.length > LIMITS.customSet.maxChars) {
    throw new LimitError('custom-set-too-large', 'custom charset is too large', {
      field: id,
      max: LIMITS.customSet.maxChars,
    });
  }
  if (unique.length === 0) {
    throw new InvalidOptionsError('custom-set-empty', 'custom charset is empty', { set: id });
  }
  return {
    set: makeSet(id, label, unique),
    rejected,
    duplicatesRemoved: accepted.length - unique.length,
  };
}

/** Создаёт набор из строки без фильтрации (для внутренних/доверенных данных). */
export function defineCharSet(
  id: string,
  label: string,
  chars: string | readonly string[],
): CharSet {
  return makeSet(id, label, typeof chars === 'string' ? toCodepoints(chars) : chars);
}
