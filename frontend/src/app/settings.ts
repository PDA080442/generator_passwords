import { LIMITS } from '@gp/generator-core';

/**
 * Настройки (ФТ-23.1, Р-01): только в браузере, ключ `pg.settings.v1`, белый список полей, проверка
 * при загрузке. **Секретов здесь нет и быть не может**: ни пароля, ни фраз, ни SSID, ни текста правил,
 * ни истории. Единственный модуль фронта, которому разрешён доступ к localStorage (ESLint).
 */
export const STORAGE_KEY = 'pg.settings.v1';

export interface PasswordSettings {
  length: number;
  lower: boolean;
  upper: boolean;
  digits: boolean;
  special: boolean;
  /** Свой набор символов (не секрет: это алфавит, а не пароль). */
  custom: string;
  exclude: string;
  ambiguous: boolean;
  eachSet: boolean;
  layoutSafe: boolean;
}

export interface PassphraseSettings {
  words: number;
  separator: string;
  capitalization: 'none' | 'first' | 'random';
  digit: boolean;
  symbol: boolean;
  lang: 'en' | 'ru';
  yoToE: boolean;
}

export interface PinSettings {
  length: number;
  excludeWeak: boolean;
  ambiguous: boolean;
}

export interface TemplateSettings {
  pattern: string;
  ambiguous: boolean;
  layoutSafe: boolean;
}

export interface UiSettings {
  theme: 'system' | 'light' | 'dark';
  /** Эффекты сцен (ФТ-16.7): 'auto' = включены, если нет `prefers-reduced-motion`. */
  effects: 'auto' | 'on' | 'off';
  /** Графический пресет сцен (ФТ-16.8): ручной выбор имеет приоритет над автоопределением. */
  graphics: 'auto' | 'low' | 'medium' | 'high';
  /** 0 — автоочистка выключена (ФТ-10.1). По умолчанию 60 с (Р-10). */
  clipboardSeconds: number;
  speechRate: number;
  noSpeech: boolean;
  bulkCount: number;
  bulkFormat: 'txt' | 'csv';
}

export interface Settings {
  password: PasswordSettings;
  passphrase: PassphraseSettings;
  pin: PinSettings;
  template: TemplateSettings;
  ui: UiSettings;
}

export const CLIPBOARD_CHOICES = [0, 15, 30, 60, 120, 300] as const;

export const DEFAULTS: Settings = Object.freeze({
  password: {
    length: 16,
    lower: true,
    upper: true,
    digits: true,
    special: true,
    custom: '',
    exclude: '',
    ambiguous: false,
    eachSet: true,
    layoutSafe: false,
  },
  passphrase: {
    words: 5,
    separator: '-',
    capitalization: 'first',
    digit: false,
    symbol: false,
    lang: 'en',
    yoToE: true,
  },
  pin: { length: 6, excludeWeak: true, ambiguous: false },
  template: { pattern: 'W-W-W-dd-s', ambiguous: false, layoutSafe: false },
  ui: {
    theme: 'system',
    effects: 'auto',
    graphics: 'auto',
    clipboardSeconds: 60,
    speechRate: 1,
    noSpeech: false,
    bulkCount: 20,
    bulkFormat: 'txt',
  },
}) as Settings;

type Validator = (v: unknown) => boolean;
const bool: Validator = (v) => typeof v === 'boolean';
const int =
  (min: number, max: number): Validator =>
  (v) =>
    typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;
const num =
  (min: number, max: number): Validator =>
  (v) =>
    typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
const str =
  (max: number): Validator =>
  (v) =>
    typeof v === 'string' && [...v].length <= max;
const oneOf =
  (...vals: readonly unknown[]): Validator =>
  (v) =>
    vals.includes(v);

export const SCHEMA: { [S in keyof Settings]: { [K in keyof Settings[S]]: Validator } } = {
  password: {
    length: int(LIMITS.password.min, LIMITS.password.max),
    lower: bool,
    upper: bool,
    digits: bool,
    special: bool,
    custom: str(LIMITS.customSet.maxChars),
    exclude: str(LIMITS.customSet.maxChars),
    ambiguous: bool,
    eachSet: bool,
    layoutSafe: bool,
  },
  passphrase: {
    words: int(LIMITS.words.min, LIMITS.words.max),
    separator: str(1),
    capitalization: oneOf('none', 'first', 'random'),
    digit: bool,
    symbol: bool,
    lang: oneOf('en', 'ru'),
    yoToE: bool,
  },
  pin: { length: int(LIMITS.pin.min, LIMITS.pin.max), excludeWeak: bool, ambiguous: bool },
  template: { pattern: str(LIMITS.template.maxLength), ambiguous: bool, layoutSafe: bool },
  ui: {
    theme: oneOf('system', 'light', 'dark'),
    effects: oneOf('auto', 'on', 'off'),
    graphics: oneOf('auto', 'low', 'medium', 'high'),
    clipboardSeconds: oneOf(...CLIPBOARD_CHOICES),
    speechRate: num(0.5, 2),
    noSpeech: bool,
    bulkCount: int(LIMITS.bulk.min, LIMITS.bulk.max),
    bulkFormat: oneOf('txt', 'csv'),
  },
};

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** Мягкая проверка для localStorage: неверные поля → значения по умолчанию (ФТ-23.2). */
export function sanitize(input: unknown): Settings {
  const raw: unknown = input;
  const out = structuredClone(DEFAULTS) as unknown as Record<string, Record<string, unknown>>;
  if (!isObject(raw)) return out as unknown as Settings;
  let obj: Record<string, unknown> = raw;
  // Миграция Э4 → Э5: `ui.effects` был boolean (false → 'off', true → 'auto').
  if (isObject(obj.ui) && typeof obj.ui.effects === 'boolean') {
    obj = { ...obj, ui: { ...obj.ui, effects: obj.ui.effects ? 'auto' : 'off' } };
  }
  for (const section of Object.keys(SCHEMA) as (keyof Settings)[]) {
    const src = obj[section];
    if (!isObject(src)) continue;
    const rules = SCHEMA[section] as Record<string, Validator>;
    for (const [key, ok] of Object.entries(rules)) {
      if (key in src && ok(src[key])) (out[section] as Record<string, unknown>)[key] = src[key];
    }
  }
  return out as unknown as Settings;
}

export function loadSettings(storage: Storage | undefined = safeStorage()): Settings {
  try {
    const text = storage?.getItem(STORAGE_KEY);
    return text ? sanitize(JSON.parse(text)) : sanitize(undefined);
  } catch {
    return sanitize(undefined);
  }
}

export function saveSettings(s: Settings, storage: Storage | undefined = safeStorage()): void {
  try {
    storage?.setItem(STORAGE_KEY, JSON.stringify(sanitize(s)));
  } catch {
    /* хранилище недоступно (приватный режим) — настройки живут до перезагрузки */
  }
}

/** «Сбросить все данные сайта» (Э4.12). */
export function clearSiteData(storage: Storage | undefined = safeStorage()): void {
  try {
    storage?.removeItem(STORAGE_KEY);
  } catch {
    /* ignore */
  }
}

function safeStorage(): Storage | undefined {
  try {
    return typeof localStorage === 'undefined' ? undefined : localStorage;
  } catch {
    return undefined;
  }
}

// --- Ссылка на настройки (ФТ-13, ДТ-03): `#s=v1.<base64url(JSON)>` ------------------------------

export type LinkMode = 'password' | 'passphrase' | 'pin' | 'template';
export const LINK_MAX = 2000;

export class SettingsLinkError extends Error {
  constructor(
    readonly code: 'format' | 'version' | 'json' | 'unknown-key' | 'bad-value' | 'too-long',
  ) {
    super(code);
  }
}

function b64urlEncode(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  bytes.forEach((b) => (bin += String.fromCharCode(b)));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function b64urlDecode(text: string): string {
  if (!/^[A-Za-z0-9_-]*$/.test(text)) throw new SettingsLinkError('format');
  const pad = text.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((text.length + 3) % 4);
  let bin: string;
  try {
    bin = atob(pad);
  } catch {
    throw new SettingsLinkError('format');
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(
      Uint8Array.from(bin, (c) => c.charCodeAt(0)),
    );
  } catch {
    throw new SettingsLinkError('format');
  }
}

/** Только настройки генератора (`ui` не входит; паролей, SSID, правил сайтов в схеме нет — ФТ-13.2). */
export function encodeSettingsLink(mode: LinkMode, s: Settings): string {
  const payload = { m: mode, o: s[mode] };
  const hash = `#s=v1.${b64urlEncode(JSON.stringify(payload))}`;
  if (hash.length > LINK_MAX) throw new SettingsLinkError('too-long');
  return hash;
}

/** Строгая проверка: неизвестные ключи и значения вне пределов отвергаются (ФТ-13.3). */
export function decodeSettingsLink(hash: string): { mode: LinkMode; options: Settings[LinkMode] } {
  if (hash.length > LINK_MAX) throw new SettingsLinkError('too-long');
  const m = /^#s=(v\d+)\.(.*)$/s.exec(hash);
  if (!m) throw new SettingsLinkError('format');
  if (m[1] !== 'v1') throw new SettingsLinkError('version');
  let data: unknown;
  try {
    data = JSON.parse(b64urlDecode(m[2] as string));
  } catch (e) {
    if (e instanceof SettingsLinkError) throw e;
    throw new SettingsLinkError('json');
  }
  if (!isObject(data) || Object.keys(data).some((k) => k !== 'm' && k !== 'o')) {
    throw new SettingsLinkError('unknown-key');
  }
  const mode = data.m;
  if (mode !== 'password' && mode !== 'passphrase' && mode !== 'pin' && mode !== 'template') {
    throw new SettingsLinkError('bad-value');
  }
  const o = data.o;
  if (!isObject(o)) throw new SettingsLinkError('bad-value');
  const rules = SCHEMA[mode] as Record<string, Validator>;
  for (const key of Object.keys(o)) if (!(key in rules)) throw new SettingsLinkError('unknown-key');
  for (const [key, ok] of Object.entries(rules)) {
    if (!(key in o) || !ok(o[key])) throw new SettingsLinkError('bad-value');
  }
  return { mode, options: o as unknown as Settings[LinkMode] };
}
