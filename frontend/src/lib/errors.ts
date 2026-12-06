import type { CoreError } from '@gp/generator-core';
import type { MessageKey, Vars } from '../i18n';
import { ru } from '../i18n/ru';

/** Код ошибки ядра → локализованный текст (ошибки не содержат секретов — ИНВ-05). */
export function errorText(t: (k: MessageKey, v?: Vars) => string, e: CoreError | Error): string {
  const code = 'code' in e ? String((e as CoreError).code) : 'unknown';
  const key = `error.${code}` as MessageKey;
  const details = 'details' in e ? ((e as CoreError).details as Vars) : {};
  return key in ru ? t(key, details) : t('error.unknown');
}
