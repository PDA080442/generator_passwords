/**
 * Пресеты ФТ-08.5 (ДТ-04): ограничения, источник (URL документации) и дата проверки.
 * Пресет — только стартовые настройки; пользователь может изменить их после применения (ФТ-08.6).
 * Хранится в TS, а не YAML (ДТ-04 предлагал `*.yml`), чтобы не тянуть YAML-парсер в браузер; ADR-021.
 */
import type { SiteConstraints } from '../src/password';

export interface PasswordPreset {
  readonly id: 'wifi' | 'cisco' | 'ad';
  readonly mode: 'password';
  readonly length: number;
  readonly sets: { lower: boolean; upper: boolean; digits: boolean; special: boolean };
  /** Алфавит спецсимволов пресета (заменяет стандартный набор «спецсимволы»). */
  readonly specials: string;
  readonly requireEachSet: boolean;
  readonly constraints: SiteConstraints;
  readonly source: { readonly url: string; readonly quote: string };
  readonly verifiedOn: string;
  readonly notes: string;
}

export interface PinPreset {
  readonly id: 'pin';
  readonly mode: 'pin';
  readonly length: number;
  readonly excludeWeak: boolean;
  readonly source: { readonly url: string; readonly quote: string };
  readonly verifiedOn: string;
  readonly notes: string;
}

export type Preset = PasswordPreset | PinPreset;

export const PRESETS: readonly Preset[] = Object.freeze([
  {
    id: 'wifi',
    mode: 'password',
    length: 20,
    sets: { lower: true, upper: true, digits: true, special: true },
    specials: '!@#$%^&*()-_=+[]{}|;:,.<>?/',
    requireEachSet: false,
    constraints: { minLength: 8, maxLength: 63, asciiOnly: true },
    source: {
      url: 'https://learn.microsoft.com/en-us/windows/win32/nativewifi/wlan-profileschema-sharedkey-security-element',
      quote:
        'WPA2PSK / WPA3SAE passPhrase: a passphrase of 8 to 63 ASCII characters, that is, 8 to 63 ANSI characters in the range of 32 to 126. Key values must comply with the requirements specified by 802.11i.',
    },
    verifiedOn: '2026-12-06',
    notes:
      'IEEE 802.11i-2004, Annex H.4.1. Отдельные устройства могут не уметь вводить часть символов.',
  },
  {
    id: 'cisco',
    mode: 'password',
    length: 16,
    sets: { lower: true, upper: true, digits: true, special: true },
    specials: '!@#$%^&*()-_=+[]{}|;:,.<>/',
    requireEachSet: true,
    constraints: {
      minLength: 10,
      maxLength: 32,
      required: ['lower', 'upper', 'digit'],
      forbiddenChars: '? ',
    },
    source: {
      url: 'https://www.cisco.com/c/en/us/td/docs/switches/lan/catalyst9400/software/release/17-9/configuration_guide/sec/b_179_sec_9400_cg/controlling_switch_access_with_passwords_and_privilege_levels.html',
      quote:
        "The configured password must contain a minimum of 10 and a maximum of 32 characters. It must also include a minimum of one uppercase letter, one lowercase letter, and one numeral. Additionally, the term 'cisco' must not be part of the password. … It can contain the question mark (?) character if you precede the question mark with the key combination Crtl-v.",
    },
    verifiedOn: '2026-12-06',
    notes:
      'Cisco IOS XE 17.9 (enable secret). «?» исключён — CLI показывает справку; пробел исключён. Подстроку «cisco» проверьте сами.',
  },
  {
    id: 'ad',
    mode: 'password',
    length: 16,
    sets: { lower: true, upper: true, digits: true, special: true },
    specials: '\'-!"#$%&()*,./:;?@[]^_`{|}~+<=>',
    requireEachSet: true,
    constraints: { minLength: 7 },
    source: {
      url: 'https://learn.microsoft.com/en-us/previous-versions/windows/it-pro/windows-10/security/threat-protection/security-policy-settings/password-must-meet-complexity-requirements',
      quote:
        'The password contains characters from three of the following categories: Uppercase letters … Lowercase letters … Base 10 digits (0 through 9). Non-alphanumeric characters (special characters):\'-!"#$%&()*,./:;?@[]^_`{|}~+<=>',
    },
    verifiedOn: '2026-12-06',
    notes:
      'Политика сложности домена по умолчанию; минимальная длина Default domain policy — 7 символов. Генератор требует все 4 категории (строже, чем 3 из 4). Имя учётной записи в пароле не проверяется.',
  },
  {
    id: 'pin',
    mode: 'pin',
    length: 6,
    excludeWeak: true,
    source: {
      url: 'docs/spec/pin-weak.md',
      quote: 'Исключение слабых PIN по спецификации проекта (ФТ-07.2).',
    },
    verifiedOn: '2026-12-06',
    notes: 'Внутренняя спецификация, внешнего источника не требует.',
  },
]);
