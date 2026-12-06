import { LIMITS } from './limits';
import { InvalidOptionsError } from './errors';

/**
 * Экспорт массовой генерации (ФТ-12, Р-11): только пароли, без логинов и хешей.
 * О-13 (рекомендация): значения не меняются; UI предупреждает про формулы в Excel и рекомендует TXT.
 */
function check(values: readonly string[]): void {
  if (!Array.isArray(values as unknown) || values.length === 0 || values.length > LIMITS.bulk.max) {
    throw new InvalidOptionsError('bad-export', 'nothing to export or too many values', {
      max: LIMITS.bulk.max,
    });
  }
}

/** TXT: UTF-8, по одному значению в строке, LF, финальный перевод строки. */
export function toTxt(values: readonly string[]): string {
  check(values);
  return values.join('\n') + '\n';
}

function csvField(v: string): string {
  return /[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

/** CSV (RFC 4180): BOM + заголовок `password` + CRLF + строки + финальный CRLF (ТЗ §9.3, п. 12). */
export function toCsv(values: readonly string[]): string {
  check(values);
  return '\uFEFF' + ['password', ...values.map(csvField)].join('\r\n') + '\r\n';
}

/** Значения, которые Excel может интерпретировать как формулу (О-13) — для предупреждения в UI. */
export function hasFormulaLikeValues(values: readonly string[]): boolean {
  return values.some((v) => /^[=+\-@\t\r]/.test(v));
}
