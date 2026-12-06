import { describe, expect, it, vi } from 'vitest';
import {
  BUCKETS,
  MAX_SECRET_BYTES,
  decryptSecret,
  encryptSecret,
  formatSeparateKey,
  pad,
  parseSeparateKey,
  readFragmentKey,
  unpad,
} from '../src/lib/secureLink';
import { downloadText, exportFileName } from '../src/lib/download';
import { toCsv } from '@gp/generator-core';

describe('one-time link crypto (ФТ-22)', () => {
  it('round-trips through AES-256-GCM and hides the length in buckets', async () => {
    for (const secret of ['a', 'пароль-ёЁ-🔑', 'x'.repeat(MAX_SECRET_BYTES)]) {
      const e = await encryptSecret(secret);
      expect(e.key).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect(await decryptSecret(e.key, e.iv, e.ciphertext)).toBe(secret);
      if (secret.length > 4) expect(e.ciphertext.includes(secret)).toBe(false);
    }
    expect(pad('a').length).toBe(BUCKETS[0]);
    expect(unpad(pad('тест'))).toBe('тест');
    expect(() => pad('x'.repeat(MAX_SECRET_BYTES + 1))).toThrow();
  });

  it('a wrong key fails to decrypt', async () => {
    const a = await encryptSecret('one');
    const b = await encryptSecret('two');
    await expect(decryptSecret(b.key, a.iv, a.ciphertext)).rejects.toBeTruthy();
  });

  it('separate key carries a checksum that catches typos before open', async () => {
    const e = await encryptSecret('s');
    const k = formatSeparateKey(e);
    expect(await parseSeparateKey(k)).toBe(e.key);
    const typo = (k[0] === 'A' ? 'B' : 'A') + k.slice(1);
    expect(await parseSeparateKey(typo)).toBeNull();
    expect(await parseSeparateKey('garbage')).toBeNull();
  });

  it('reads the key only from an exact #k= fragment', () => {
    const key = 'A'.repeat(43);
    expect(readFragmentKey(`#k=${key}`)).toBe(key);
    expect(readFragmentKey(`#k=${key}&x=1`)).toBeNull();
    expect(readFragmentKey('')).toBeNull();
  });
});

describe('export (ФТ-12)', () => {
  it('CSV download is UTF-8 with BOM, header password, values only', async () => {
    let blob: Blob | null = null;
    const create = vi.fn((b: Blob) => {
      blob = b;
      return 'blob:x';
    });
    Object.assign(URL, { createObjectURL: create, revokeObjectURL: vi.fn() });
    downloadText(
      exportFileName('csv', new Date(2026, 11, 6)),
      toCsv(['=a', 'пароль']),
      'text/csv;charset=utf-8',
    );
    expect(create).toHaveBeenCalled();
    const bytes = new Uint8Array(await (blob as unknown as Blob).arrayBuffer());
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    const text = new TextDecoder().decode(bytes.slice(3));
    expect(text).toBe('password\r\n=a\r\nпароль\r\n');
    expect(exportFileName('csv', new Date(2026, 11, 6))).toBe('passwords-20261206.csv');
  });
});
