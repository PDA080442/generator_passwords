import { WIN_RU_US, type KeyChars } from '../data/layouts/win-ru-us';
import { toCodepoints } from './charsets';

/**
 * Раскладка (ФТ-17): как строка выглядит, если набрать её теми же клавишами на другой раскладке.
 * Символы без клавиши на исходной раскладке не искажаются и помечаются (ФТ-17.2).
 */
export type LayoutId = 'us' | 'ru';

export interface ConvertedChar {
  readonly from: string;
  /** Символ на другой раскладке; `undefined` — у символа нет клавиши на исходной раскладке. */
  readonly to: string | undefined;
}

function index(layout: LayoutId): Map<string, { key: KeyChars; shift: 0 | 1 }> {
  const map = new Map<string, { key: KeyChars; shift: 0 | 1 }>();
  for (const key of WIN_RU_US) {
    for (const shift of [0, 1] as const) {
      const ch = key[layout][shift];
      if (!map.has(ch)) map.set(ch, { key, shift });
    }
  }
  return map;
}

const INDEX: Record<LayoutId, Map<string, { key: KeyChars; shift: 0 | 1 }>> = {
  us: index('us'),
  ru: index('ru'),
};

/** Посимвольное преобразование «набрано на `from`, а включена `to`». */
export function convertLayoutChars(text: string, from: LayoutId, to: LayoutId): ConvertedChar[] {
  return toCodepoints(text).map((ch) => {
    const hit = INDEX[from].get(ch);
    return { from: ch, to: hit ? hit.key[to][hit.shift] : undefined };
  });
}

/** Строка на другой раскладке; несопоставимые символы остаются как есть. */
export function convertLayout(text: string, from: LayoutId, to: LayoutId): string {
  return convertLayoutChars(text, from, to)
    .map((c) => c.to ?? c.from)
    .join('');
}

/** Угадать исходную раскладку строки: кириллица → ru, иначе us. */
export function detectLayout(text: string): LayoutId {
  return /[\u0400-\u04FF]/u.test(text) ? 'ru' : 'us';
}

/**
 * Символы, которые на одной и той же физической клавише (с тем же Shift) дают одинаковый символ на обеих
 * раскладках (ФТ-17.3). Вычисляется из таблицы; пробел не включается в генерацию.
 */
export const LAYOUT_SAFE_CHARS: readonly string[] = Object.freeze(
  [
    ...new Set(
      WIN_RU_US.flatMap((k) => [0, 1].filter((s) => k.us[s] === k.ru[s]).map((s) => k.us[s])),
    ),
  ].filter((ch): ch is string => ch !== undefined && ch !== ' '),
);
