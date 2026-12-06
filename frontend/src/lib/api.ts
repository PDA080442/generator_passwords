/**
 * Обращения к своему API (тот же origin, ДТ-16). Без cookie (`credentials: 'omit'`, ДТ-15), без Referer.
 * Никакие секреты сюда не передаются, кроме шифртекста одноразовых ссылок.
 */
const BASE = '/api/v1';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(code);
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(BASE + path, {
      ...init,
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      cache: 'no-store',
      headers: {
        Accept: 'application/json',
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      },
    });
  } catch {
    throw new ApiError(0, 'network');
  }
  const type = res.headers.get('Content-Type') ?? '';
  const json = type.includes('json') ? ((await res.json().catch(() => null)) as unknown) : null;
  if (!res.ok) {
    const code = (json as { code?: string } | null)?.code ?? 'http';
    throw new ApiError(res.status, code);
  }
  if (json === null) throw new ApiError(res.status, 'bad-response');
  return json as T;
}

export interface SiteRuleDto {
  slug: string;
  service_name_ru: string;
  service_name_en: string;
  service_url: string;
  rule: {
    minLength?: number;
    maxLength?: number;
    required?: Array<'lower' | 'upper' | 'digit' | 'special'>;
    allowedSpecials?: string;
    forbiddenChars?: string;
    maxConsecutive?: number;
    noSpaces?: boolean;
    asciiOnly?: boolean;
    notes?: string;
  };
  source_url: string;
  source_quote: string;
  verified_on: string;
}

export const api = {
  siteRules: () => request<SiteRuleDto[]>('/site-rules/'),
  createLink: (body: {
    v: 1;
    alg: 'A256GCM';
    iv: string;
    ciphertext: string;
    ttl_seconds: number;
    burn_after_read: boolean;
  }) =>
    request<{ id: string; expires_at: string }>('/secure-links/', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  linkMeta: (id: string) =>
    request<{ status: 'active' | 'consumed'; expires_at: string; burn_after_read: boolean }>(
      `/secure-links/${encodeURIComponent(id)}/meta/`,
    ),
  openLink: (id: string) =>
    request<{
      v: number;
      alg: string;
      iv: string;
      ciphertext: string;
      burn_after_read: boolean;
      expires_at: string;
    }>(`/secure-links/${encodeURIComponent(id)}/open`, { method: 'POST' }),
};

/** Порог устаревания карточки правил (ФТ-19.4, рекомендация 180 дней; ждёт решения владельца). */
export const STALE_DAYS = 180;

export function isStale(verifiedOn: string, now = new Date()): boolean {
  const d = new Date(`${verifiedOn}T00:00:00Z`);
  return now.getTime() - d.getTime() > STALE_DAYS * 86400 * 1000;
}
