import { InvalidOptionsError } from './errors';

/**
 * Строка Wi-Fi для QR (ФТ-21.1): `WIFI:T:<тип>;S:<ssid>;P:<пароль>;H:<true|false>;;`
 * Экранирование `\ ; , : "` обратной косой чертой (формат ZXing «Wi-Fi Network config»).
 */
export type WifiSecurity = 'WPA' | 'WEP' | 'nopass';

export interface WifiConfig {
  ssid: string;
  security: WifiSecurity;
  password?: string;
  hidden: boolean;
}

export function escapeWifi(value: string): string {
  return value.replace(/([\\;,:"])/g, '\\$1');
}

/** WPA/WPA2/WPA3-PSK: парольная фраза 8–63 печатных ASCII (IEEE 802.11, пресет Wi-Fi). */
export function isValidWpaPassphrase(value: string): boolean {
  return /^[\x20-\x7E]{8,63}$/.test(value);
}

export function wifiQrString(c: WifiConfig): string {
  if (
    typeof c.ssid !== 'string' ||
    c.ssid.length === 0 ||
    new TextEncoder().encode(c.ssid).length > 32
  ) {
    throw new InvalidOptionsError('wifi-bad-ssid', 'SSID must be 1–32 bytes');
  }
  if (!['WPA', 'WEP', 'nopass'].includes(c.security)) {
    throw new InvalidOptionsError('wifi-bad-security', 'unknown security type');
  }
  let out = `WIFI:T:${c.security};S:${escapeWifi(c.ssid)};`;
  if (c.security !== 'nopass') {
    if (!c.password) throw new InvalidOptionsError('wifi-no-password', 'password is required');
    out += `P:${escapeWifi(c.password)};`;
  }
  if (c.hidden) out += 'H:true;';
  return out + ';';
}
