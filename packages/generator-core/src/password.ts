import { AMBIGUOUS_CHARS, toCodepoints, type CharSet } from './charsets';
import { countAllowed } from './count';
import { log2BigInt, strengthLevel, type Estimate, type Generated } from './entropy';
import { ConstraintTooStrictError, InvalidOptionsError } from './errors';
import { LIMITS, assertIntInRange } from './limits';
import { Random, type RandomSource } from './rng';
import { LAYOUT_SAFE_CHARS } from './layout';

const LAYOUT_SAFE = new Set(LAYOUT_SAFE_CHARS);

/** Ограничения правил сайта (ФТ-11; заполняются парсером правил в Э2.7). */
export interface SiteConstraints {
  minLength?: number;
  maxLength?: number;
  required?: ReadonlyArray<'lower' | 'upper' | 'digit' | 'special'>;
  /** Если задано — из «спецсимволов» (не буквы и не цифры) допустимы только эти. */
  allowedSpecials?: string;
  forbiddenChars?: string;
  /** Максимальная длина серии одинаковых символов подряд. */
  maxConsecutive?: number;
  noSpaces?: boolean;
  /** Только печатные ASCII (U+0020…U+007E). */
  asciiOnly?: boolean;
}

export interface PasswordOptions {
  length: number;
  /** Включённые стандартные и свои наборы. */
  sets: readonly CharSet[];
  /** «Хотя бы один символ из каждого выбранного набора» (ФТ-02). */
  requireEachSet: boolean;
  excludeAmbiguous: boolean;
  /** Пользовательский список исключаемых символов (ФТ-05.2). */
  excludeChars: string;
  /** Только символы, одинаковые на RU/EN раскладках (ФТ-17.3, `LAYOUT_SAFE_CHARS`). */
  layoutSafe?: boolean;
  constraints?: SiteConstraints;
}

/**
 * Минимальная вероятность принятия строки при отбраковке (ADR-008, предложение).
 * Ниже — `ConstraintTooStrictError`, чтобы генерация не «зависала».
 */
export const MIN_ACCEPTANCE = 1e-4;

const CLASS_TESTS = {
  lower: /^\p{Ll}$/u,
  upper: /^\p{Lu}$/u,
  digit: /^\p{Nd}$/u,
  special: /^[^\p{L}\p{N}]$/u,
} as const;
const RE_SPACE = /^[\p{Z}\s]$/u;

interface Plan {
  pool: string[];
  groups: Set<string>[];
  length: number;
  maxConsecutive: number | undefined;
  count: bigint;
  exact: boolean;
  bits: number;
  acceptance: number;
  contributions: string[];
}

function buildPlan(o: PasswordOptions): Plan {
  if (o === null || typeof o !== 'object') {
    throw new InvalidOptionsError('bad-options', 'options object is required');
  }
  const length = assertIntInRange(o.length, LIMITS.password.min, LIMITS.password.max, 'length');
  if (!Array.isArray(o.sets as unknown) || o.sets.length === 0) {
    throw new InvalidOptionsError('no-sets', 'at least one character set must be selected');
  }
  if (o.sets.length > LIMITS.sets.max) {
    throw new InvalidOptionsError('too-many-sets', 'too many character sets', {
      max: LIMITS.sets.max,
    });
  }
  const c = o.constraints ?? {};
  if (
    (c.minLength !== undefined && length < c.minLength) ||
    (c.maxLength !== undefined && length > c.maxLength)
  ) {
    throw new InvalidOptionsError('length-outside-site-rules', 'length violates site rules', {
      min: c.minLength ?? LIMITS.password.min,
      max: c.maxLength ?? LIMITS.password.max,
    });
  }

  const excluded = new Set<string>(toCodepoints(o.excludeChars ?? ''));
  if (o.excludeAmbiguous) AMBIGUOUS_CHARS.forEach((ch) => excluded.add(ch));
  toCodepoints(c.forbiddenChars ?? '').forEach((ch) => excluded.add(ch));
  const allowedSpecials =
    c.allowedSpecials !== undefined ? new Set(toCodepoints(c.allowedSpecials)) : undefined;

  const keep = (ch: string): boolean => {
    if (excluded.has(ch)) return false;
    if (o.layoutSafe && !LAYOUT_SAFE.has(ch)) return false;
    if (c.noSpaces && RE_SPACE.test(ch)) return false;
    if (c.asciiOnly) {
      const cp = ch.codePointAt(0) as number;
      if (cp < 0x20 || cp > 0x7e) return false;
    }
    if (allowedSpecials && CLASS_TESTS.special.test(ch) && !allowedSpecials.has(ch)) return false;
    return true;
  };

  const poolSet = new Set<string>();
  const filteredSets: Set<string>[] = [];
  for (const set of o.sets) {
    const chars = [...new Set(set.chars)].filter(keep);
    if (chars.length === 0) {
      // ФТ-04.3: набор, ставший пустым после исключений, не пропускается молча.
      throw new InvalidOptionsError('set-empty', 'character set is empty after exclusions', {
        set: set.id,
      });
    }
    chars.forEach((ch) => poolSet.add(ch));
    filteredSets.push(new Set(chars));
  }
  const pool = [...poolSet];

  const groups: Set<string>[] = o.requireEachSet ? filteredSets.slice() : [];
  for (const cls of c.required ?? []) {
    const group = new Set(pool.filter((ch) => CLASS_TESTS[cls].test(ch)));
    if (group.size === 0) {
      throw new InvalidOptionsError('required-class-missing', 'required class has no characters', {
        class: cls,
      });
    }
    groups.push(group);
  }

  const maxConsecutive = c.maxConsecutive;
  if (maxConsecutive !== undefined)
    assertIntInRange(maxConsecutive, 1, LIMITS.password.max, 'maxConsecutive');

  const { count, exact } = countAllowed({ pool, groups, length, maxConsecutive });
  if (count === 0n) {
    if (length < groups.length) {
      throw new InvalidOptionsError('length-below-required', 'length is less than required sets', {
        min: groups.length,
      });
    }
    throw new ConstraintTooStrictError('no-valid-strings', 'no string satisfies the constraints');
  }
  const bits = log2BigInt(count);
  const acceptance = 2 ** (bits - length * Math.log2(pool.length));

  const contributions = [`pool:${pool.length}`, `length:${length}`];
  if (o.requireEachSet) contributions.push(`require-each-set:${filteredSets.length}`);
  if (o.excludeAmbiguous) contributions.push('exclude-ambiguous');
  if (o.layoutSafe) contributions.push('layout-safe');
  if (excluded.size > 0) contributions.push(`excluded:${excluded.size}`);
  if (c.required?.length) contributions.push(`site-required:${c.required.length}`);
  if (maxConsecutive !== undefined) contributions.push(`max-consecutive:${maxConsecutive}`);

  return { pool, groups, length, maxConsecutive, count, exact, bits, acceptance, contributions };
}

function warningsFor(bits: number): string[] {
  const level = strengthLevel(bits);
  return level === 'very-weak' || level === 'weak' ? ['low-entropy'] : [];
}

/** Оценка энтропии без генерации (ФТ-03.4). Не использует случайность. */
export function estimatePassword(o: PasswordOptions): Estimate {
  const p = buildPlan(o);
  return {
    entropyBits: p.bits,
    entropyNote: p.exact ? 'exact' : 'lower-bound',
    level: strengthLevel(p.bits),
    count: p.count,
    contributions: p.contributions,
    warnings: warningsFor(p.bits),
  };
}

function satisfies(chars: string[], p: Plan): boolean {
  for (const g of p.groups) {
    if (!chars.some((ch) => g.has(ch))) return false;
  }
  if (p.maxConsecutive !== undefined) {
    let run = 1;
    for (let i = 1; i < chars.length; i++) {
      run = chars[i] === chars[i - 1] ? run + 1 : 1;
      if (run > p.maxConsecutive) return false;
    }
  }
  return true;
}

function generateWithPlan(p: Plan, rnd: Random): string {
  const needsCheck = p.groups.length > 0 || p.maxConsecutive !== undefined;
  if (needsCheck && p.acceptance < MIN_ACCEPTANCE) {
    throw new ConstraintTooStrictError('acceptance-too-low', 'constraints are too strict', {
      acceptance: p.acceptance,
    });
  }
  const maxAttempts = needsCheck ? Math.max(100, Math.ceil(50 / p.acceptance)) : 1;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const chars = new Array<string>(p.length);
    for (let i = 0; i < p.length; i++) chars[i] = p.pool[rnd.index(p.pool.length)] as string;
    // ФТ-02.2: отбраковывается вся строка — распределение равномерно на допустимых строках.
    if (!needsCheck || satisfies(chars, p)) return chars.join('');
  }
  throw new ConstraintTooStrictError('attempts-exhausted', 'could not satisfy constraints');
}

/** Генерация пароля (ФТ-01…ФТ-05). Значение существует только в возвращённом объекте. */
export function generatePassword(o: PasswordOptions, source?: RandomSource): Generated {
  const p = buildPlan(o);
  const value = generateWithPlan(p, new Random(source));
  return {
    value,
    entropyBits: p.bits,
    entropyNote: p.exact ? 'exact' : 'lower-bound',
    contributions: p.contributions,
    warnings: warningsFor(p.bits),
  };
}

/** Массовая генерация 10–1000 паролей (Р-11, ФТ-12) с одним планом и одним источником. */
export function generatePasswords(
  o: PasswordOptions,
  count: number,
  source?: RandomSource,
): Generated[] {
  assertIntInRange(count, LIMITS.bulk.min, LIMITS.bulk.max, 'count');
  const p = buildPlan(o);
  const rnd = new Random(source);
  const base = {
    entropyBits: p.bits,
    entropyNote: p.exact ? ('exact' as const) : ('lower-bound' as const),
    contributions: p.contributions,
    warnings: warningsFor(p.bits),
  };
  return Array.from({ length: count }, () => ({ value: generateWithPlan(p, rnd), ...base }));
}
