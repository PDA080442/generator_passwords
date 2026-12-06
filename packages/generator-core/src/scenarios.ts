/**
 * Сценарии перебора (ФТ-09.2–09.5). Значения — ориентир по конвенции zxcvbn
 * (online throttling 100/ч, online 10/с, offline slow hash 1e4/с, offline fast hash 1e10/с);
 * сверка с документацией zxcvbn и утверждение — docs/spec (Э0.5). Оценка при указанных допущениях, не гарантия.
 */
export interface Scenario {
  readonly id:
    'online-throttled' | 'online-unthrottled' | 'offline-slow-hash' | 'offline-fast-hash';
  readonly guessesPerSecond: number;
}

export const SCENARIOS: readonly Scenario[] = Object.freeze([
  { id: 'online-throttled', guessesPerSecond: 100 / 3600 },
  { id: 'online-unthrottled', guessesPerSecond: 10 },
  { id: 'offline-slow-hash', guessesPerSecond: 1e4 },
  { id: 'offline-fast-hash', guessesPerSecond: 1e10 },
]);

export interface ScenarioResult {
  readonly id: Scenario['id'];
  readonly guessesPerSecond: number;
  /** Среднее время: (2^H / 2) / скорость, в секундах; log10 — для сверхбольших значений. */
  readonly seconds: number;
  readonly log10Seconds: number;
}

export function estimateScenarios(bits: number): readonly ScenarioResult[] {
  if (!Number.isFinite(bits) || bits < 0) return [];
  return SCENARIOS.map((s) => {
    const log10Seconds = (bits - 1) * Math.LOG10E * Math.LN2 - Math.log10(s.guessesPerSecond);
    return {
      id: s.id,
      guessesPerSecond: s.guessesPerSecond,
      seconds: 10 ** log10Seconds,
      log10Seconds,
    };
  });
}

const UNITS = [
  { s: 1, ru: 'с', en: 's' },
  { s: 60, ru: 'мин', en: 'min' },
  { s: 3600, ru: 'ч', en: 'h' },
  { s: 86400, ru: 'дн.', en: 'd' },
  { s: 365.25 * 86400, ru: 'лет', en: 'years' },
] as const;

/** Форматирование времени (ФТ-09.4): < 1 с, единицы до лет, свыше 10⁶ лет — научная нотация. */
export function formatDuration(log10Seconds: number, locale: 'ru' | 'en'): string {
  if (log10Seconds < 0) return locale === 'ru' ? 'менее 1 с' : 'less than 1 s';
  const yearLog = Math.log10(365.25 * 86400);
  if (log10Seconds - yearLog >= 6) {
    const e = log10Seconds - yearLog;
    const exp = Math.floor(e);
    const mant = 10 ** (e - exp);
    const m = mant.toFixed(1).replace('.', locale === 'ru' ? ',' : '.');
    return locale === 'ru' ? `≈ ${m}·10^${exp} лет` : `≈ ${m}×10^${exp} years`;
  }
  const seconds = 10 ** log10Seconds;
  let unit: (typeof UNITS)[number] = UNITS[0];
  for (const u of UNITS) if (seconds >= u.s) unit = u;
  const value = Math.round(seconds / unit.s);
  return `${value.toLocaleString(locale === 'ru' ? 'ru-RU' : 'en-US')} ${unit[locale]}`;
}
