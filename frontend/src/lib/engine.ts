import {
  CoreError,
  STANDARD_SETS,
  estimatePassphrase,
  estimatePassword,
  estimatePin,
  estimateTemplate,
  generateFromTemplate,
  generatePassphrase,
  generatePassword,
  generatePin,
  parseCustomCharset,
  defineCharSet,
  type CharSet,
  type Estimate,
  type Generated,
  type RandomSource,
  type SiteConstraints,
  type Wordlist,
} from '@gp/generator-core';
import type { Settings } from '../app/settings';

/**
 * Связка настроек UI → опции ядра. Вся генерация — в ядре на `crypto.getRandomValues` (ФТ-01).
 */
export type Mode = 'password' | 'passphrase' | 'pin' | 'template';

export interface Engine {
  estimate: Estimate | null;
  error: CoreError | null;
  /** `source` — только для ритуала (ФТ-20): crypto.getRandomValues ⊕ поток ритуала. */
  generate: (source?: RandomSource) => Generated;
  /** Нужен словарь, который ещё не загружен. */
  needsWordlist: boolean;
}

let enWordlist: Wordlist | null = null;
let enLoading: Promise<Wordlist> | null = null;

/** Словарь EN — отдельный ленивый чанк (ДТ-01, ФТ-06.6). RU — ждёт решения О-03. */
export function loadWordlist(lang: 'en' | 'ru'): Promise<Wordlist> {
  if (lang === 'ru')
    return Promise.reject(new CoreError('wordlist-ru-pending', 'RU wordlist is pending О-03'));
  if (enWordlist) return Promise.resolve(enWordlist);
  enLoading ??= import('@gp/generator-core/wordlists/en-eff-large').then(
    (m) => (enWordlist = m.EN_EFF_LARGE),
  );
  return enLoading;
}

export function cachedWordlist(lang: 'en' | 'ru'): Wordlist | null {
  return lang === 'en' ? enWordlist : null;
}

export function passwordSets(p: Settings['password'], specials?: string): CharSet[] {
  const sets: CharSet[] = [];
  if (p.lower) sets.push(STANDARD_SETS.lower);
  if (p.upper) sets.push(STANDARD_SETS.upper);
  if (p.digits) sets.push(STANDARD_SETS.digits);
  if (p.special)
    sets.push(specials ? defineCharSet('special', 'special', specials) : STANDARD_SETS.special);
  if (p.custom.trim()) sets.push(parseCustomCharset('custom', 'custom', p.custom).set);
  return sets;
}

function wrap<T>(fn: () => T): { value: T | null; error: CoreError | null } {
  try {
    return { value: fn(), error: null };
  } catch (e) {
    if (e instanceof CoreError) return { value: null, error: e };
    throw e;
  }
}

export function buildEngine(
  mode: Mode,
  s: Settings,
  // `wordlist: null` — явно «словаря нет» (гидратация должна совпасть с пререндером); без ключа —
  // взять уже загруженный из кэша.
  extra: { constraints?: SiteConstraints; specials?: string; wordlist?: Wordlist | null } = {},
): Engine {
  const fail = (error: CoreError): Engine => ({
    estimate: null,
    error,
    generate: () => {
      throw error;
    },
    needsWordlist: false,
  });
  if (mode === 'password') {
    const p = s.password;
    const built = wrap(() => ({
      length: p.length,
      sets: passwordSets(p, extra.specials),
      requireEachSet: p.eachSet,
      excludeAmbiguous: p.ambiguous,
      excludeChars: p.exclude,
      layoutSafe: p.layoutSafe,
      ...(extra.constraints ? { constraints: extra.constraints } : {}),
    }));
    if (built.error || !built.value) return fail(built.error as CoreError);
    const opts = built.value;
    const est = wrap(() => estimatePassword(opts));
    if (est.error) return fail(est.error);
    return {
      estimate: est.value,
      error: null,
      generate: (src) => generatePassword(opts, src),
      needsWordlist: false,
    };
  }
  if (mode === 'pin') {
    const o = {
      length: s.pin.length,
      excludeWeak: s.pin.excludeWeak,
      excludeAmbiguous: s.pin.ambiguous,
    };
    const est = wrap(() => estimatePin(o));
    if (est.error) return fail(est.error);
    return {
      estimate: est.value,
      error: null,
      generate: (src) => generatePin(o, src),
      needsWordlist: false,
    };
  }
  if (mode === 'passphrase') {
    const ph = s.passphrase;
    const wl = extra.wordlist !== undefined ? extra.wordlist : cachedWordlist(ph.lang);
    if (!wl) {
      if (ph.lang === 'ru')
        return fail(new CoreError('wordlist-ru-pending', 'RU wordlist is pending'));
      return {
        estimate: null,
        error: null,
        generate: () => {
          throw new CoreError('wordlist-loading', 'loading');
        },
        needsWordlist: true,
      };
    }
    const o = {
      words: ph.words,
      wordlist: wl,
      separator: ph.separator,
      capitalization: ph.capitalization,
      addDigit: ph.digit,
      addSymbol: ph.symbol,
      yoToE: ph.yoToE,
    };
    const est = wrap(() => estimatePassphrase(o));
    if (est.error) return fail(est.error);
    return {
      estimate: est.value,
      error: null,
      generate: (src) => generatePassphrase(o, src),
      needsWordlist: false,
    };
  }
  const tp = s.template;
  const needsWords = /(^|[^\\])[Ww]/.test(tp.pattern);
  const wl = extra.wordlist !== undefined ? extra.wordlist : cachedWordlist('en');
  if (needsWords && !wl) {
    return {
      estimate: null,
      error: null,
      generate: () => {
        throw new CoreError('wordlist-loading', 'loading');
      },
      needsWordlist: true,
    };
  }
  const o = {
    pattern: tp.pattern,
    ...(wl ? { wordlist: wl } : {}),
    excludeAmbiguous: tp.ambiguous,
    layoutSafe: tp.layoutSafe,
  };
  const est = wrap(() => estimateTemplate(o));
  if (est.error) return fail(est.error);
  return {
    estimate: est.value,
    error: null,
    generate: (src) => generateFromTemplate(o, src),
    needsWordlist: false,
  };
}
