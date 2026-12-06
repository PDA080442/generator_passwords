import { describe, expect, it } from 'vitest';
import {
  CLIPBOARD_CHOICES,
  DEFAULTS,
  LINK_MAX,
  STORAGE_KEY,
  SettingsLinkError,
  clearSiteData,
  decodeSettingsLink,
  encodeSettingsLink,
  loadSettings,
  sanitize,
  saveSettings,
  type LinkMode,
} from '../src/app/settings';

function memoryStorage(): Storage {
  const m = new Map<string, string>();
  return {
    get length() {
      return m.size;
    },
    clear: () => m.clear(),
    getItem: (k) => m.get(k) ?? null,
    key: (i) => [...m.keys()][i] ?? null,
    removeItem: (k) => void m.delete(k),
    setItem: (k, v) => void m.set(k, String(v)),
  };
}

describe('settings (Р-01, ФТ-10, ДТ-03)', () => {
  it('clipboard auto-clear defaults to 60 s and is adjustable', () => {
    expect(DEFAULTS.ui.clipboardSeconds).toBe(60);
    expect(CLIPBOARD_CHOICES).toContain(60);
    expect(CLIPBOARD_CHOICES).toContain(0);
    const st = memoryStorage();
    saveSettings({ ...DEFAULTS, ui: { ...DEFAULTS.ui, clipboardSeconds: 120 } }, st);
    expect(loadSettings(st).ui.clipboardSeconds).toBe(120);
  });

  it('stores only whitelisted settings, never values', () => {
    const st = memoryStorage();
    saveSettings({ ...DEFAULTS, password: { ...DEFAULTS.password, length: 33 } }, st);
    const raw = JSON.parse(st.getItem(STORAGE_KEY) ?? '{}');
    expect(Object.keys(raw).sort()).toEqual(Object.keys(DEFAULTS).sort());
    expect(JSON.stringify(raw)).not.toMatch(/history|value|password":"/);
    expect(loadSettings(st).password.length).toBe(33);
  });

  it('sanitizes garbage and unknown keys to defaults', () => {
    expect(sanitize(null)).toEqual(DEFAULTS);
    expect(sanitize('x')).toEqual(DEFAULTS);
    const s = sanitize({
      password: { length: 'big', lower: 1, evil: '<script>' },
      ui: { clipboardSeconds: 7 },
    });
    expect(s.password.length).toBe(DEFAULTS.password.length);
    expect(s.ui.clipboardSeconds).toBe(DEFAULTS.ui.clipboardSeconds);
    expect('evil' in s.password).toBe(false);
    const st = memoryStorage();
    st.setItem(STORAGE_KEY, '{not json');
    expect(loadSettings(st)).toEqual(DEFAULTS);
  });

  it('reset removes stored settings', () => {
    const st = memoryStorage();
    saveSettings(DEFAULTS, st);
    clearSiteData(st);
    expect(st.getItem(STORAGE_KEY)).toBeNull();
  });

  it('settings link round-trips for every mode and contains no secret field', () => {
    const s = {
      ...DEFAULTS,
      password: { ...DEFAULTS.password, length: 24, exclude: 'abc', custom: 'äö' },
      passphrase: { ...DEFAULTS.passphrase, words: 7, separator: ' ' },
      pin: { ...DEFAULTS.pin, length: 8 },
      template: { ...DEFAULTS.template, pattern: 'W-dd' },
    };
    for (const mode of ['password', 'passphrase', 'pin', 'template'] as LinkMode[]) {
      const hash = encodeSettingsLink(mode, s);
      expect(hash.startsWith('#s=v1.')).toBe(true);
      const back = decodeSettingsLink(hash);
      expect(back.mode).toBe(mode);
      expect(back.options).toEqual(s[mode]);
    }
  });

  it('rejects malformed, unknown-key, bad-value and too long links', () => {
    const enc = (o: unknown) =>
      '#s=v1.' + btoa(JSON.stringify(o)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    const code = (h: string) => {
      try {
        decodeSettingsLink(h);
        return 'ok';
      } catch (e) {
        expect(e).toBeInstanceOf(SettingsLinkError);
        return (e as SettingsLinkError).code;
      }
    };
    expect(code('#s=v2.abc')).toBe('version');
    expect(code('#x')).toBe('format');
    expect(code('#s=v1.@@@')).not.toBe('ok');
    expect(code(enc({ m: 'pin', o: { ...DEFAULTS.pin, value: '1234' } }))).toBe('unknown-key');
    expect(code(enc({ m: 'pin', o: { ...DEFAULTS.pin, length: 999 } }))).toBe('bad-value');
    expect(code(enc({ m: 'nope', o: {} }))).not.toBe('ok');
    expect(code('#s=v1.' + 'A'.repeat(LINK_MAX))).toBe('too-long');
  });

  it('fuzz: random hashes never throw anything but SettingsLinkError', () => {
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_.=%{}"';
    const buf = new Uint32Array(64);
    for (let i = 0; i < 500; i++) {
      crypto.getRandomValues(buf);
      const body = Array.from(buf, (x) => alphabet[x % alphabet.length])
        .join('')
        .slice(0, buf[0]! % 64);
      try {
        decodeSettingsLink('#s=v1.' + body);
      } catch (e) {
        expect(e).toBeInstanceOf(SettingsLinkError);
      }
    }
  });
});
