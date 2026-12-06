import { AMBIGUOUS_CHARS, LEGACY_SPECIALS, STANDARD_SETS, toCodepoints } from './charsets';
import { log2BigInt, strengthLevel, type Estimate, type Generated } from './entropy';
import { InvalidOptionsError, LimitError } from './errors';
import { LAYOUT_SAFE_CHARS } from './layout';
import { LIMITS } from './limits';
import type { Wordlist } from './passphrase';
import { Random, type RandomSource } from './rng';

/**
 * Шаблоны (ФТ-08.1–08.4): `W` слово с заглавной, `w` слово строчными, `d` цифра, `s` символ,
 * `l` строчная латинская, `u` заглавная латинская, `a` латинская буква или цифра.
 * Прочие символы — литералы; `\` экранирует следующий символ. Энтропия — сумма log₂ алфавитов токенов.
 */
export type TemplateToken =
  { kind: 'literal'; value: string } | { kind: 'W' | 'w' | 'd' | 's' | 'l' | 'u' | 'a' };

export interface TemplateOptions {
  pattern: string;
  /** Для `W`/`w`. */
  wordlist?: Wordlist;
  /** Алфавит токена `s` (по умолчанию — спецсимволы старого приложения). */
  specials?: string;
  excludeAmbiguous?: boolean;
  excludeChars?: string;
  layoutSafe?: boolean;
}

export class TemplateError extends InvalidOptionsError {}

export function parseTemplate(pattern: string): TemplateToken[] {
  if (typeof pattern !== 'string' || pattern.length === 0) {
    throw new TemplateError('template-empty', 'template is empty', { position: 0 });
  }
  const chars = toCodepoints(pattern);
  if (chars.length > LIMITS.template.maxLength) {
    throw new LimitError('template-too-long', 'template is too long', {
      max: LIMITS.template.maxLength,
    });
  }
  const out: TemplateToken[] = [];
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i] as string;
    if (ch === '\\') {
      const next = chars[i + 1];
      if (next === undefined) {
        throw new TemplateError('template-dangling-escape', 'escape at the end of template', {
          position: i,
        });
      }
      out.push({ kind: 'literal', value: next });
      i++;
    } else if ('Wwdslua'.includes(ch)) out.push({ kind: ch as 'W' });
    else out.push({ kind: 'literal', value: ch });
  }
  if (!out.some((t) => t.kind !== 'literal')) {
    throw new TemplateError('template-no-tokens', 'template has no random tokens', { position: 0 });
  }
  return out;
}

interface Plan {
  tokens: TemplateToken[];
  alphabets: Partial<Record<'d' | 's' | 'l' | 'u' | 'a', string[]>>;
  words?: string[];
  bits: number;
  count: bigint;
  contributions: string[];
}

function plan(o: TemplateOptions): Plan {
  const tokens = parseTemplate(o.pattern);
  const excluded = new Set(toCodepoints(o.excludeChars ?? ''));
  if (o.excludeAmbiguous) AMBIGUOUS_CHARS.forEach((c) => excluded.add(c));
  const safe = new Set(LAYOUT_SAFE_CHARS);
  const filter = (chars: readonly string[], id: string): string[] => {
    const res = [...new Set(chars)].filter(
      (c) => !excluded.has(c) && (!o.layoutSafe || safe.has(c)),
    );
    if (res.length === 0)
      throw new InvalidOptionsError('set-empty', 'token alphabet is empty', { set: id });
    return res;
  };
  const base = {
    d: STANDARD_SETS.digits.chars,
    s: toCodepoints(o.specials ?? LEGACY_SPECIALS),
    l: STANDARD_SETS.lower.chars,
    u: STANDARD_SETS.upper.chars,
    a: [...STANDARD_SETS.lower.chars, ...STANDARD_SETS.upper.chars, ...STANDARD_SETS.digits.chars],
  };
  const alphabets: Plan['alphabets'] = {};
  let count = 1n;
  const contributions: string[] = [];
  let words: string[] | undefined;
  for (const t of tokens) {
    if (t.kind === 'literal') continue;
    if (t.kind === 'W' || t.kind === 'w') {
      if (!words) {
        const list = o.wordlist?.words;
        if (!list || list.length < 2) {
          throw new InvalidOptionsError('wordlist-required', 'template needs a wordlist');
        }
        words = [...new Set(list.map((w) => w.toLowerCase()))];
      }
      count *= BigInt(words.length);
      continue;
    }
    alphabets[t.kind] ??= filter(base[t.kind], t.kind);
    count *= BigInt((alphabets[t.kind] as string[]).length);
  }
  const counts = new Map<string, number>();
  for (const t of tokens)
    if (t.kind !== 'literal') counts.set(t.kind, (counts.get(t.kind) ?? 0) + 1);
  for (const [k, n] of counts) contributions.push(`token-${k}:${n}`);
  const bits = log2BigInt(count);
  return { tokens, alphabets, ...(words ? { words } : {}), bits, count, contributions };
}

export function estimateTemplate(o: TemplateOptions): Estimate {
  const p = plan(o);
  const level = strengthLevel(p.bits);
  return {
    entropyBits: p.bits,
    entropyNote: 'exact',
    level,
    count: p.count,
    contributions: p.contributions,
    warnings: level === 'very-weak' || level === 'weak' ? ['low-entropy'] : [],
  };
}

export function generateFromTemplate(o: TemplateOptions, source?: RandomSource): Generated {
  const p = plan(o);
  const rnd = new Random(source);
  const value = p.tokens
    .map((t) => {
      if (t.kind === 'literal') return t.value;
      if (t.kind === 'W' || t.kind === 'w') {
        const w = rnd.pick(p.words as string[]);
        if (t.kind === 'w') return w;
        const [first = '', ...rest] = toCodepoints(w);
        return first.toUpperCase() + rest.join('');
      }
      return rnd.pick(p.alphabets[t.kind] as string[]);
    })
    .join('');
  const level = strengthLevel(p.bits);
  return {
    value,
    entropyBits: p.bits,
    entropyNote: 'exact',
    contributions: p.contributions,
    warnings: level === 'very-weak' || level === 'weak' ? ['low-entropy'] : [],
  };
}
