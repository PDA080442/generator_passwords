import { COMMON_PASSWORDS, COMMON_WORDS } from '../data/common-passwords';
import { COMMON_PASSWORDS_XATO } from '../data/common-passwords-xato';
import { toCodepoints } from './charsets';
import { strengthLevel, type StrengthLevel } from './entropy';
import { convertLayout } from './layout';
import { LIMITS } from './limits';

/**
 * Оценка «своего пароля» (ФТ-14) в духе zxcvbn: поиск шаблонов, затем самое дешёвое для атакующего
 * разбиение (динамическое программирование по log₂ числа попыток). Только локально, без сети.
 * Списки: частые пароли набора Burnett/SecLists (ADR-027, предложение по О-07) + ручной seed проекта
 * (в т. ч. русские слова) + частые слова; источники — docs/dictionaries/README.md.
 */
export type WeaknessReason =
  | 'common-password'
  | 'dictionary-word'
  | 'reversed'
  | 'leet'
  | 'wrong-layout'
  | 'keyboard-walk'
  | 'sequence'
  | 'repeat'
  | 'date'
  | 'short';

export interface CheckMatch {
  readonly start: number;
  readonly end: number;
  readonly reason: WeaknessReason;
  readonly log2Guesses: number;
}

export interface CheckResult {
  readonly entropyBits: number;
  readonly level: StrengthLevel;
  readonly reasons: readonly WeaknessReason[];
  /** Наименьшее найденное разбиение (без самих символов — только позиции). */
  readonly matches: readonly CheckMatch[];
  /** Ввод длиннее предела анализа: хвост оценён консервативно по классам символов (ФТ-14.4). */
  readonly truncated: boolean;
  readonly length: number;
}

/** Предел детального анализа (ФТ-14.4, рекомендация 64–128). */
export const CHECK_ANALYZE_MAX = 128;

const RANK = new Map<string, { rank: number; common: boolean }>();
// Ручной seed проекта идёт первым (он короткий и содержит самые частые EN/RU), затем — внешний список.
for (const w of [...COMMON_PASSWORDS, ...COMMON_PASSWORDS_XATO]) {
  if (!RANK.has(w)) RANK.set(w, { rank: RANK.size + 1, common: true });
}
COMMON_WORDS.forEach((w) => {
  if (!RANK.has(w)) RANK.set(w, { rank: RANK.size + 1, common: false });
});

const LEET: Record<string, string> = {
  '@': 'a',
  '4': 'a',
  '8': 'b',
  '(': 'c',
  '3': 'e',
  '6': 'g',
  '1': 'i',
  '!': 'i',
  '|': 'l',
  '0': 'o',
  $: 's',
  '5': 's',
  '7': 't',
  '+': 't',
  '2': 'z',
};

const KEYBOARD_ROWS = [
  '`1234567890-=',
  'qwertyuiop[]\\',
  "asdfghjkl;'",
  'zxcvbnm,./',
  'ё1234567890-=',
  'йцукенгшщзхъ',
  'фывапролджэ',
  'ячсмитьбю.',
  'qazwsxedcrfvtgbyhnujmikolp',
  '1qaz2wsx3edc4rfv5tgb6yhn7ujm8ik9ol0p',
];

const SEQUENCES = [
  'abcdefghijklmnopqrstuvwxyz',
  '01234567890',
  'абвгдеёжзийклмнопрстуфхцчшщъыьэюя',
];

function cardinality(chars: string[]): number {
  let c = 0;
  if (chars.some((ch) => /[a-z]/.test(ch))) c += 26;
  if (chars.some((ch) => /[A-Z]/.test(ch))) c += 26;
  if (chars.some((ch) => /[0-9]/.test(ch))) c += 10;
  if (chars.some((ch) => /[\u0400-\u04FF]/u.test(ch))) c += 66;
  if (chars.some((ch) => /[\x20-\x2F\x3A-\x40\x5B-\x60\x7B-\x7E]/.test(ch))) c += 33;
  if (chars.some((ch) => /[^\x20-\x7E\u0400-\u04FF]/u.test(ch))) c += 100;
  return Math.max(c, 10);
}

function upperVariations(word: string): number {
  if (word === word.toLowerCase()) return 1;
  const chars = toCodepoints(word);
  const first = chars[0] ?? '';
  if (
    first === first.toUpperCase() &&
    chars.slice(1).join('') === chars.slice(1).join('').toLowerCase()
  )
    return 2;
  if (word === word.toUpperCase()) return 2;
  return 2 ** Math.min(chars.length, 10);
}

function findMatches(chars: string[]): CheckMatch[] {
  const out: CheckMatch[] = [];
  const n = chars.length;
  for (let i = 0; i < n; i++) {
    for (let j = i + 3; j <= Math.min(n, i + 24); j++) {
      const raw = chars.slice(i, j).join('');
      const lower = raw.toLowerCase();
      const variations = upperVariations(raw);
      const candidates: Array<[string, WeaknessReason | undefined, number]> = [
        [lower, undefined, 1],
        [[...lower].reverse().join(''), 'reversed', 2],
        [[...lower].map((c) => LEET[c] ?? c).join(''), 'leet', 4],
        [convertLayout(lower, 'us', 'ru'), 'wrong-layout', 2],
        [convertLayout(lower, 'ru', 'us'), 'wrong-layout', 2],
      ];
      for (const [word, extra, mult] of candidates) {
        if (extra === 'leet' && word === lower) continue;
        const hit = RANK.get(word);
        if (!hit) continue;
        out.push({
          start: i,
          end: j,
          reason: extra ?? (hit.common ? 'common-password' : 'dictionary-word'),
          log2Guesses: Math.log2(hit.rank * variations * mult),
        });
        if (extra)
          out.push({
            start: i,
            end: j,
            reason: hit.common ? 'common-password' : 'dictionary-word',
            log2Guesses: Math.log2(hit.rank * variations * mult) + 0.01,
          });
      }
    }
  }
  // Клавиатурные проходы и последовательности (в обе стороны), длина ≥ 4 / ≥ 3.
  const lowerAll = chars.map((c) => c.toLowerCase());
  const scan = (lines: string[], min: number, reason: WeaknessReason, base: number) => {
    for (let i = 0; i < n; i++) {
      for (const line of lines) {
        for (const dir of [1, -1]) {
          const l = dir === 1 ? line : [...line].reverse().join('');
          let best = 0;
          for (let j = i; j < n; j++) {
            const piece = lowerAll.slice(i, j + 1).join('');
            if (l.includes(piece)) best = j + 1 - i;
            else break;
          }
          if (best >= min)
            out.push({ start: i, end: i + best, reason, log2Guesses: Math.log2(base * best * 2) });
        }
      }
    }
  };
  scan(KEYBOARD_ROWS, 4, 'keyboard-walk', 40);
  scan(SEQUENCES, 3, 'sequence', 26);
  // Повторы одного символа и повтор фрагмента.
  for (let i = 0; i < n; i++) {
    let j = i + 1;
    while (j < n && chars[j] === chars[i]) j++;
    if (j - i >= 3)
      out.push({
        start: i,
        end: j,
        reason: 'repeat',
        log2Guesses: Math.log2(cardinality([chars[i] as string]) * (j - i)),
      });
    for (let len = 2; len <= 8 && i + len * 2 <= n; len++) {
      const chunk = chars.slice(i, i + len).join('');
      let k = i + len;
      let reps = 1;
      while (chars.slice(k, k + len).join('') === chunk) {
        k += len;
        reps++;
      }
      if (reps >= 2)
        out.push({
          start: i,
          end: k,
          reason: 'repeat',
          log2Guesses: len * Math.log2(cardinality(chars.slice(i, i + len))) + Math.log2(reps),
        });
    }
  }
  // Даты и годы.
  const text = chars.join('');
  const dateRes: Array<[RegExp, number]> = [
    [/(19|20)\d\d/g, Math.log2(200)],
    [/(0[1-9]|[12]\d|3[01])[./-]?(0[1-9]|1[0-2])[./-]?(19|20)\d\d/g, Math.log2(365 * 200)],
    [/(19|20)\d\d[./-]?(0[1-9]|1[0-2])[./-]?(0[1-9]|[12]\d|3[01])/g, Math.log2(365 * 200)],
    [/(0[1-9]|[12]\d|3[01])[./-]?(0[1-9]|1[0-2])[./-]?\d\d/g, Math.log2(365 * 100)],
  ];
  if (chars.length === text.length) {
    for (const [re, bits] of dateRes) {
      for (const m of text.matchAll(re)) {
        out.push({ start: m.index, end: m.index + m[0].length, reason: 'date', log2Guesses: bits });
      }
    }
  }
  return out;
}

export function checkPassword(input: string): CheckResult {
  const all = toCodepoints(typeof input === 'string' ? input : '').slice(
    0,
    LIMITS.checkInput.maxLength,
  );
  const chars = all.slice(0, CHECK_ANALYZE_MAX);
  const tail = all.slice(CHECK_ANALYZE_MAX);
  const n = chars.length;
  const card = Math.log2(cardinality(all.length ? all : ['a']));
  const matches = findMatches(chars);
  const byEnd = new Map<number, CheckMatch[]>();
  for (const m of matches) byEnd.set(m.end, [...(byEnd.get(m.end) ?? []), m]);
  const best = new Array<number>(n + 1).fill(Infinity);
  const prev = new Array<CheckMatch | null>(n + 1).fill(null);
  best[0] = 0;
  for (let k = 1; k <= n; k++) {
    best[k] = (best[k - 1] as number) + card;
    for (const m of byEnd.get(k) ?? []) {
      // Небольшая надбавка за каждый фрагмент — атакующий перебирает и структуру.
      const cost = (best[m.start] as number) + m.log2Guesses + 1;
      if (cost < (best[k] as number)) {
        best[k] = cost;
        prev[k] = m;
      }
    }
  }
  const path: CheckMatch[] = [];
  for (let k = n; k > 0;) {
    const m = prev[k];
    if (m && best[k] === (best[m.start] as number) + m.log2Guesses + 1) {
      path.unshift(m);
      k = m.start;
    } else k--;
  }
  let bits = n === 0 ? 0 : (best[n] as number) + tail.length * card;
  // Не больше, чем полный перебор по классам символов.
  bits = Math.min(bits, all.length * card);
  const reasons = [...new Set(path.map((m) => m.reason))];
  if (all.length > 0 && all.length < 8) reasons.push('short');
  return {
    entropyBits: Math.max(0, bits),
    level: strengthLevel(bits),
    reasons,
    matches: path,
    truncated: tail.length > 0 || toCodepoints(input ?? '').length > LIMITS.checkInput.maxLength,
    length: toCodepoints(input ?? '').length,
  };
}
