import { toCodepoints } from './charsets';
import { log2BigInt, strengthLevel, type Estimate, type Generated } from './entropy';
import { InvalidOptionsError, LimitError } from './errors';
import { LIMITS, assertIntInRange } from './limits';
import { Random, type RandomSource } from './rng';

/**
 * Словарь фраз. Сами словари (EFF Large Wordlist для EN, RU — по О-03) подключаются в Э6
 * отдельными чанками (ДТ-01); ядро принимает словарь как данные.
 */
export interface Wordlist {
  readonly id: string;
  readonly language: 'en' | 'ru';
  readonly words: readonly string[];
}

export type Capitalization = 'none' | 'first' | 'random';

export interface PassphraseOptions {
  words: number;
  wordlist: Wordlist;
  /** '-', ' ', '.', '_', '' или произвольный символ (ФТ-06.3). */
  separator: string;
  /** `first` — детерминированная «декорация» (0 бит); `random` — случайный регистр, +1 бит на слово. */
  capitalization: Capitalization;
  /** Случайная цифра после случайного слова: +log₂10 + log₂(n) бит. */
  addDigit: boolean;
  /** Случайный символ из `PASSPHRASE_SYMBOLS` после случайного слова: +log₂|S| + log₂(n) бит. */
  addSymbol: boolean;
  /** Для RU: заменять «ё» на «е» (словарь дедуплицируется, M пересчитывается). */
  yoToE?: boolean;
}

/** Алфавит добавляемого символа (предложение; утверждается владельцем вместе с ФТ-06). */
export const PASSPHRASE_SYMBOLS: readonly string[] = Object.freeze(toCodepoints('!@#$%^&*-_=+?'));

const DIGITS = '0123456789';

function prepareWords(o: PassphraseOptions): string[] {
  const list = o.wordlist;
  if (!list || !Array.isArray(list.words as unknown) || list.words.length < 2) {
    throw new InvalidOptionsError('wordlist-empty', 'wordlist must contain at least 2 words');
  }
  if (list.words.length > LIMITS.wordlist.maxWords) {
    throw new LimitError('wordlist-too-large', 'wordlist is too large', {
      max: LIMITS.wordlist.maxWords,
    });
  }
  const mapped = list.words.map((w) => {
    if (typeof w !== 'string' || w.length === 0 || /\s/u.test(w)) {
      throw new InvalidOptionsError('wordlist-bad-word', 'wordlist contains an invalid word');
    }
    const lower = w.toLowerCase();
    return o.yoToE ? lower.replace(/ё/g, 'е') : lower;
  });
  // Дубли (в т.ч. после «ё→е») схлопываются: энтропия считается по реальному размеру M (ФТ-06.2, О-03).
  return [...new Set(mapped)];
}

interface PhrasePlan {
  n: number;
  words: string[];
  bits: number;
  count: bigint;
  contributions: string[];
  warnings: string[];
}

function plan(o: PassphraseOptions): PhrasePlan {
  if (o === null || typeof o !== 'object') {
    throw new InvalidOptionsError('bad-options', 'options object is required');
  }
  const n = assertIntInRange(o.words, LIMITS.words.min, LIMITS.words.max, 'words');
  if (typeof o.separator !== 'string' || toCodepoints(o.separator).length > 1) {
    throw new InvalidOptionsError('bad-separator', 'separator must be empty or one character');
  }
  if (!['none', 'first', 'random'].includes(o.capitalization)) {
    throw new InvalidOptionsError('bad-capitalization', 'unknown capitalization mode');
  }
  const words = prepareWords(o);
  if (o.capitalization === 'random') {
    const caseless = words.some((w) => {
      const first = toCodepoints(w)[0] as string;
      return first.toUpperCase() === first;
    });
    if (caseless) {
      throw new InvalidOptionsError(
        'random-case-unsupported',
        'random capitalization requires every word to start with a cased letter',
      );
    }
  }
  const M = words.length;
  // Точное число равновероятных исходов (при непустом разделителе разные выборы дают разные строки).
  const N = BigInt(n);
  let count = BigInt(M) ** N;
  const contributions = [`words:${n}`, `wordlist:${M}`];
  if (o.capitalization === 'random') {
    count *= 2n ** N;
    contributions.push(`random-case:${n}`);
  }
  if (o.addDigit) {
    count *= 10n * N;
    contributions.push('random-digit', `random-digit-position:${n}`);
  }
  if (o.addSymbol) {
    count *= BigInt(PASSPHRASE_SYMBOLS.length) * N;
    contributions.push(`random-symbol:${PASSPHRASE_SYMBOLS.length}`, `random-symbol-position:${n}`);
  }
  const bits = log2BigInt(count);
  if (o.capitalization === 'first') contributions.push('decoration:first-letter');
  const warnings: string[] = [];
  if (o.separator === '' && o.capitalization === 'none') warnings.push('no-separator-hint');
  const level = strengthLevel(bits);
  if (level === 'very-weak' || level === 'weak') warnings.push('low-entropy');
  return { n, words, bits, count, contributions, warnings };
}

/** Оценка фразы без генерации (ФТ-06.4). */
export function estimatePassphrase(o: PassphraseOptions): Estimate {
  const p = plan(o);
  return {
    entropyBits: p.bits,
    entropyNote: 'exact',
    level: strengthLevel(p.bits),
    count: p.count,
    contributions: p.contributions,
    warnings: p.warnings,
  };
}

function capitalize(word: string): string {
  const [first = '', ...rest] = toCodepoints(word);
  return first.toUpperCase() + rest.join('');
}

/** Генерация парольной фразы (ТЗ §9.3, п. 6). */
export function generatePassphrase(o: PassphraseOptions, source?: RandomSource): Generated {
  const p = plan(o);
  const rnd = new Random(source);
  const parts = Array.from({ length: p.n }, () => {
    const w = rnd.pick(p.words);
    if (o.capitalization === 'first') return capitalize(w);
    if (o.capitalization === 'random') return rnd.index(2) === 1 ? capitalize(w) : w;
    return w;
  });
  if (o.addDigit) {
    const at = rnd.index(p.n);
    parts[at] += DIGITS[rnd.index(10)] as string;
  }
  if (o.addSymbol) {
    const at = rnd.index(p.n);
    parts[at] += rnd.pick(PASSPHRASE_SYMBOLS);
  }
  return {
    value: parts.join(o.separator),
    entropyBits: p.bits,
    entropyNote: 'exact',
    contributions: p.contributions,
    warnings: p.warnings,
  };
}
