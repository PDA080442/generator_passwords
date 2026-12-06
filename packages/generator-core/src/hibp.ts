import { CoreError, InvalidOptionsError, UnsupportedEnvironmentError } from './errors';
import { LIMITS } from './limits';

/**
 * Проверка утечек по k-анонимности Pwned Passwords (ФТ-15, Р-07, ADR-005).
 * Браузерный модуль: `fetch` и `crypto.subtle` внедряются. Вызывается **только по явному действию**.
 * В сеть уходят только 5 hex-символов SHA-1; суффикс сравнивается локально.
 */
export const HIBP_RANGE_URL = 'https://api.pwnedpasswords.com/range/';

export type FetchLike = (
  url: string,
  init: {
    method: 'GET';
    headers: Record<string, string>;
    credentials: 'omit';
    referrerPolicy: 'no-referrer';
    cache: 'no-store';
    signal?: AbortSignal;
  },
) => Promise<{ ok: boolean; status: number; text(): Promise<string> }>;

export interface SubtleLike {
  digest(algorithm: 'SHA-1', data: Uint8Array): Promise<ArrayBuffer>;
}

export class HibpError extends CoreError {}

function toHex(buf: ArrayBuffer): string {
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** SHA-1 (UPPERCASE hex), префикс 5 символов и суффикс 35 символов (ТЗ §9.3, п. 11). */
export async function hibpHashParts(
  password: string,
  subtle: SubtleLike,
): Promise<{ prefix: string; suffix: string }> {
  const hex = toHex(await subtle.digest('SHA-1', new TextEncoder().encode(password))).toUpperCase();
  return { prefix: hex.slice(0, 5), suffix: hex.slice(5) };
}

/** Разбор ответа `SUFFIX:COUNT`; записи с COUNT = 0 (паддинг) игнорируются; сравнение без учёта регистра. */
export function parseRangeResponse(body: string, suffix: string): number {
  const want = suffix.toUpperCase();
  for (const line of body.split(/\r?\n/)) {
    const sep = line.indexOf(':');
    if (sep < 0) continue;
    const count = Number.parseInt(line.slice(sep + 1).trim(), 10);
    if (!Number.isFinite(count) || count <= 0) continue;
    if (line.slice(0, sep).trim().toUpperCase() === want) return count;
  }
  return 0;
}

export interface HibpDeps {
  fetch: FetchLike;
  subtle?: SubtleLike;
  signal?: AbortSignal;
}

/**
 * Возвращает число появлений пароля в утечках (0 — не найден; это не означает безопасность — ФТ-15.4).
 * Сохраняется только число; ответ API не логируется (ФТ-15.10).
 */
export async function checkPwnedPassword(password: string, deps: HibpDeps): Promise<number> {
  if (typeof password !== 'string' || password.length === 0) {
    throw new InvalidOptionsError('empty-input', 'password is empty');
  }
  if ([...password].length > LIMITS.checkInput.maxLength) {
    throw new InvalidOptionsError('input-too-long', 'password is too long to check', {
      max: LIMITS.checkInput.maxLength,
    });
  }
  const subtle = deps.subtle ?? (globalThis as { crypto?: { subtle?: SubtleLike } }).crypto?.subtle;
  if (!subtle) {
    throw new UnsupportedEnvironmentError('no-subtle', 'crypto.subtle is unavailable');
  }
  const { prefix, suffix } = await hibpHashParts(password, subtle);
  let res;
  try {
    res = await deps.fetch(HIBP_RANGE_URL + prefix, {
      method: 'GET',
      headers: { 'Add-Padding': 'true' },
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      cache: 'no-store',
      ...(deps.signal ? { signal: deps.signal } : {}),
    });
  } catch {
    throw new HibpError('network', 'Pwned Passwords is unreachable');
  }
  if (!res.ok)
    throw new HibpError('http', 'Pwned Passwords returned an error', { status: res.status });
  return parseRangeResponse(await res.text(), suffix);
}
