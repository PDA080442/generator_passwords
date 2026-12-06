import { InvalidOptionsError } from './errors';
import { LIMITS } from './limits';

/**
 * Точный подсчёт числа допустимых строк (ТЗ §9.3, п. 4–5).
 *
 * Строка длины `length` над пулом `pool` допустима, если содержит ≥ 1 символ из каждой группы `groups`
 * (группы могут пересекаться) и, если задан `maxConsecutive`, не содержит серии одинаковых символов длиннее него.
 */
export interface CountInput {
  readonly pool: readonly string[];
  readonly groups: readonly ReadonlySet<string>[];
  readonly length: number;
  readonly maxConsecutive?: number | undefined;
}

export interface CountResult {
  readonly count: bigint;
  /** false — значение является нижней границей (ФТ-02.4). */
  readonly exact: boolean;
}

/** Бюджет элементарных операций ДП, после которого используется нижняя граница. */
export const DP_BUDGET = 20_000_000;

interface MaskClass {
  mask: number;
  size: bigint;
}

function maskClasses(pool: readonly string[], groups: readonly ReadonlySet<string>[]): MaskClass[] {
  const byMask = new Map<number, number>();
  for (const ch of pool) {
    let mask = 0;
    groups.forEach((g, i) => {
      if (g.has(ch)) mask |= 1 << i;
    });
    byMask.set(mask, (byMask.get(mask) ?? 0) + 1);
  }
  return [...byMask].map(([mask, size]) => ({ mask, size: BigInt(size) }));
}

function popcount(x: number): number {
  let c = 0;
  while (x) {
    x &= x - 1;
    c++;
  }
  return c;
}

/** Включения-исключения через zeta-преобразование: O(k·2^k) + 2^k возведений в степень. */
function inclusionExclusion(classes: MaskClass[], k: number, length: number): bigint {
  const full = (1 << k) - 1;
  // f[S] = число символов, маска которых ⊆ S.
  const f = new Array<bigint>(1 << k).fill(0n);
  for (const c of classes) f[c.mask] = (f[c.mask] as bigint) + c.size;
  for (let bit = 0; bit < k; bit++) {
    for (let s = 0; s <= full; s++) {
      if (s & (1 << bit)) f[s] = (f[s] as bigint) + (f[s ^ (1 << bit)] as bigint);
    }
  }
  const len = BigInt(length);
  let total = 0n;
  for (let j = 0; j <= full; j++) {
    // Символы вне ⋃_{i∈J} S_i — те, чья маска ⊆ дополнения J.
    const term = (f[full & ~j] as bigint) ** len;
    total += popcount(j) % 2 === 0 ? term : -term;
  }
  return total;
}

/** ДП по (класс последнего символа, длина серии, маска выполненных групп). */
function dpMaxRun(classes: MaskClass[], k: number, length: number, maxRun: number): bigint {
  const G = classes.length;
  const S = 1 << k;
  const full = S - 1;
  const idx = (g: number, r: number, s: number) => (g * maxRun + (r - 1)) * S + s;
  let cur = new Array<bigint>(G * maxRun * S).fill(0n);
  classes.forEach((c, g) => {
    cur[idx(g, 1, c.mask)] = c.size;
  });
  for (let pos = 1; pos < length; pos++) {
    const next = new Array<bigint>(G * maxRun * S).fill(0n);
    for (let g = 0; g < G; g++) {
      for (let r = 1; r <= maxRun; r++) {
        for (let s = 0; s < S; s++) {
          const v = cur[idx(g, r, s)] as bigint;
          if (v === 0n) continue;
          if (r < maxRun) next[idx(g, r + 1, s)] = (next[idx(g, r + 1, s)] as bigint) + v;
          for (let h = 0; h < G; h++) {
            const c = classes[h] as MaskClass;
            const ways = h === g ? c.size - 1n : c.size;
            if (ways <= 0n) continue;
            const t = idx(h, 1, s | c.mask);
            next[t] = (next[t] as bigint) + v * ways;
          }
        }
      }
    }
    cur = next;
  }
  let total = 0n;
  for (let g = 0; g < G; g++) {
    for (let r = 1; r <= maxRun; r++) total += cur[idx(g, r, full)] as bigint;
  }
  return total;
}

export function countAllowed(input: CountInput): CountResult {
  const { pool, groups, length, maxConsecutive } = input;
  const k = groups.length;
  if (k > LIMITS.sets.max) {
    throw new InvalidOptionsError('too-many-sets', 'too many required sets', {
      max: LIMITS.sets.max,
    });
  }
  if (!Number.isInteger(length) || length < 0) {
    throw new InvalidOptionsError('bad-length', 'length must be a non-negative integer');
  }
  if (pool.length === 0) return { count: length === 0 && k === 0 ? 1n : 0n, exact: true };
  if (length === 0) return { count: k === 0 ? 1n : 0n, exact: true };

  const classes = maskClasses(pool, groups);
  if (maxConsecutive === undefined || maxConsecutive >= length) {
    return { count: inclusionExclusion(classes, k, length), exact: true };
  }
  if (!Number.isInteger(maxConsecutive) || maxConsecutive < 1) {
    throw new InvalidOptionsError('bad-max-consecutive', 'maxConsecutive must be an integer ≥ 1');
  }
  const G = classes.length;
  const cost = (run: number) => length * G * run * (1 << k) * G;
  if (cost(maxConsecutive) <= DP_BUDGET) {
    return { count: dpMaxRun(classes, k, length, maxConsecutive), exact: true };
  }
  // Строки без повторов подряд (серия 1) допустимы при любом maxConsecutive ≥ 1 — нижняя граница.
  if (cost(1) <= DP_BUDGET) return { count: dpMaxRun(classes, k, length, 1), exact: false };
  throw new InvalidOptionsError('too-complex', 'constraint combination is too complex to evaluate');
}
