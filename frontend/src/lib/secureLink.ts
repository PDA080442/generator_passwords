/**
 * Шифрование одноразовых ссылок на клиенте (ФТ-22, ADR-009): AES-256-GCM, IV 96 бит, AAD `pg-sl-v1`,
 * паддинг до корзин 64/128/256/512/1024 байт. Ключ никогда не уходит на сервер: он в `#k=` или
 * передаётся отдельно с контрольной суммой (Р-16).
 */
export const AAD = new TextEncoder().encode('pg-sl-v1');
export const BUCKETS = [64, 128, 256, 512, 1024] as const;
/** Максимум байт секрета: последняя корзина минус 2 байта префикса длины. */
export const MAX_SECRET_BYTES = 1024 - 2;
export const CHECK_LEN = 4;

export function b64u(bytes: Uint8Array): string {
  let bin = '';
  bytes.forEach((b) => (bin += String.fromCharCode(b)));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function unb64u(text: string): Uint8Array {
  if (!/^[A-Za-z0-9_-]*$/.test(text)) throw new Error('bad-base64');
  const bin = atob(text.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((text.length + 3) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

export function pad(secret: string): Uint8Array {
  const data = new TextEncoder().encode(secret);
  if (data.length === 0) throw new Error('empty');
  if (data.length > MAX_SECRET_BYTES) throw new Error('too-long');
  const size = BUCKETS.find((b) => b >= data.length + 2) as number;
  const out = new Uint8Array(size);
  out[0] = data.length >> 8;
  out[1] = data.length & 0xff;
  out.set(data, 2);
  return out;
}

export function unpad(bytes: Uint8Array): string {
  const len = ((bytes[0] ?? 0) << 8) | (bytes[1] ?? 0);
  if (len + 2 > bytes.length) throw new Error('bad-padding');
  return new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(2, 2 + len));
}

async function importKey(raw: Uint8Array, usage: KeyUsage): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', raw as BufferSource, { name: 'AES-GCM' }, false, [usage]);
}

export async function keyChecksum(raw: Uint8Array): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', raw as BufferSource));
  return b64u(digest).slice(0, CHECK_LEN);
}

export interface Encrypted {
  key: string;
  check: string;
  iv: string;
  ciphertext: string;
}

export async function encryptSecret(secret: string): Promise<Encrypted> {
  const raw = crypto.getRandomValues(new Uint8Array(32));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await importKey(raw, 'encrypt');
  const ct = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv, additionalData: AAD },
      key,
      pad(secret) as BufferSource,
    ),
  );
  return { key: b64u(raw), check: await keyChecksum(raw), iv: b64u(iv), ciphertext: b64u(ct) };
}

export async function decryptSecret(
  keyText: string,
  ivText: string,
  ctText: string,
): Promise<string> {
  const key = await importKey(unb64u(keyText), 'decrypt');
  const plain = new Uint8Array(
    await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: unb64u(ivText) as BufferSource, additionalData: AAD },
      key,
      unb64u(ctText) as BufferSource,
    ),
  );
  return unpad(plain);
}

/** Ключ для режима «отдельно»: `<ключ>.<контрольная сумма>`. */
export function formatSeparateKey(e: Pick<Encrypted, 'key' | 'check'>): string {
  return `${e.key}.${e.check}`;
}

/** Проверка ключа **до** запроса open (ПР-22.10): опечатка обнаруживается локально. */
export async function parseSeparateKey(text: string): Promise<string | null> {
  const m = /^([A-Za-z0-9_-]{43})\.([A-Za-z0-9_-]{4})$/.exec(text.trim());
  if (!m) return null;
  try {
    const raw = unb64u(m[1] as string);
    if (raw.length !== 32) return null;
    return (await keyChecksum(raw)) === m[2] ? (m[1] as string) : null;
  } catch {
    return null;
  }
}

export function readFragmentKey(hash: string): string | null {
  const m = /^#k=([A-Za-z0-9_-]{43})$/.exec(hash);
  return m ? (m[1] as string) : null;
}
