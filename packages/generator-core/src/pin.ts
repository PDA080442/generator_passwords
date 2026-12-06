import { COMMON_PINS } from '../data/common-pins';
import { log2BigInt, strengthLevel, type Estimate, type Generated } from './entropy';
import { ConstraintTooStrictError, InvalidOptionsError } from './errors';
import { LIMITS, assertIntInRange } from './limits';
import { Random, type RandomSource } from './rng';

export interface PinOptions {
  length: number;
  /** Исключить слабые PIN по docs/spec/pin-weak.md (ФТ-07.2). */
  excludeWeak: boolean;
  /** Без похожих символов: убирает цифры 0 и 1 (ФТ-07.6). */
  excludeAmbiguous?: boolean;
  /** Внешний список частых PIN (для тестов и будущего источника О-07); по умолчанию — `COMMON_PINS`. */
  commonPins?: readonly string[];
}

/** Ниже этого числа вариантов выдаётся предупреждение `few-variants` (ФТ-07.5, предложение). */
export const PIN_FEW_VARIANTS = 1000;

const DIGITS = '0123456789';

function sequences(length: number): string[] {
  // (б) Строго возрастающие/убывающие с шагом 1 по всей длине, с переходом 9→0 / 0→9
  // (включая «…890», «0123», «8901», «1098») — определение из docs/spec/pin-weak.md (предложение).
  const out: string[] = [];
  for (let start = 0; start < 10; start++) {
    let up = '';
    let down = '';
    for (let i = 0; i < length; i++) {
      up += DIGITS[(start + i) % 10];
      down += DIGITS[(start - i + 100) % 10];
    }
    out.push(up, down);
  }
  return out;
}

/** Множество исключаемых PIN длины `length` (без учёта алфавита). */
export function weakPinSet(
  length: number,
  commonPins: readonly string[] = COMMON_PINS,
): Set<string> {
  const weak = new Set<string>();
  for (const d of DIGITS) weak.add(d.repeat(length)); // (а) все цифры одинаковы
  sequences(length).forEach((s) => weak.add(s)); // (б)
  if (length === 4) {
    for (let y = 1900; y <= 2099; y++) weak.add(String(y)); // (в) годы 1900–2099
  }
  for (const p of commonPins) if (p.length === length && /^\d+$/.test(p)) weak.add(p); // (г)
  return weak;
}

interface PinPlan {
  length: number;
  alphabet: string[];
  excluded: Set<string>;
  count: bigint;
  bits: number;
  contributions: string[];
  warnings: string[];
}

function plan(o: PinOptions): PinPlan {
  if (o === null || typeof o !== 'object') {
    throw new InvalidOptionsError('bad-options', 'options object is required');
  }
  const length = assertIntInRange(o.length, LIMITS.pin.min, LIMITS.pin.max, 'length');
  const alphabet = [...DIGITS].filter((d) => !(o.excludeAmbiguous && (d === '0' || d === '1')));
  const inAlphabet = (s: string) => [...s].every((ch) => alphabet.includes(ch));
  const excluded = new Set<string>();
  if (o.excludeWeak) {
    for (const s of weakPinSet(length, o.commonPins)) if (inAlphabet(s)) excluded.add(s);
  }
  const count = BigInt(alphabet.length) ** BigInt(length) - BigInt(excluded.size);
  if (count <= 0n) {
    throw new ConstraintTooStrictError('no-valid-strings', 'no PIN satisfies the filters');
  }
  const bits = log2BigInt(count);
  const contributions = [`digits:${alphabet.length}`, `length:${length}`];
  if (o.excludeWeak) contributions.push(`excluded-weak:${excluded.size}`);
  if (o.excludeAmbiguous) contributions.push('exclude-ambiguous');
  const warnings: string[] = [];
  if (count < BigInt(PIN_FEW_VARIANTS)) warnings.push('few-variants');
  const level = strengthLevel(bits);
  if (level === 'very-weak' || level === 'weak') warnings.push('low-entropy');
  return { length, alphabet, excluded, count, bits, contributions, warnings };
}

/** Оценка PIN без генерации: `C = |A|^L − |E|` (ФТ-07.4). */
export function estimatePin(o: PinOptions): Estimate {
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

/** Генерация PIN: равномерно по всем `|A|^L` с отбраковкой исключённых (ФТ-07.3). */
export function generatePin(o: PinOptions, source?: RandomSource): Generated {
  const p = plan(o);
  const rnd = new Random(source);
  // Доля исключённых ≤ 230 / 8^4 ≈ 5.6 % — ожидаемое число попыток близко к 1.
  for (let attempt = 0; attempt < 10_000; attempt++) {
    let value = '';
    for (let i = 0; i < p.length; i++) value += p.alphabet[rnd.index(p.alphabet.length)];
    if (!p.excluded.has(value)) {
      return {
        value,
        entropyBits: p.bits,
        entropyNote: 'exact',
        contributions: p.contributions,
        warnings: p.warnings,
      };
    }
  }
  throw new ConstraintTooStrictError('attempts-exhausted', 'could not generate a PIN');
}
