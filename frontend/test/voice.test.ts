import { afterEach, describe, expect, it, vi } from 'vitest';
import { localVoice } from '../src/components/LayoutCard';

/** ИНВ-08 / ПР-18.3 (Э9.4): озвучка выбирает только локальный голос; облачный — никогда. */
function voices(list: Partial<SpeechSynthesisVoice>[]) {
  vi.stubGlobal('speechSynthesis', { getVoices: () => list as SpeechSynthesisVoice[] });
}

afterEach(() => vi.unstubAllGlobals());

describe('localVoice', () => {
  it('skips network voices even when they come first', () => {
    voices([
      { name: 'Cloud RU', lang: 'ru-RU', localService: false },
      { name: 'Local EN', lang: 'en-US', localService: true },
      { name: 'Local RU', lang: 'ru-RU', localService: true },
    ]);
    expect(localVoice('ru')?.name).toBe('Local RU');
    expect(localVoice('en')?.name).toBe('Local EN');
  });

  it('returns null when only network voices exist — no fallback to the cloud', () => {
    voices([{ name: 'Cloud RU', lang: 'ru-RU', localService: false }]);
    expect(localVoice('ru')).toBeNull();
  });

  it('returns null without the Speech API', () => {
    vi.stubGlobal('speechSynthesis', undefined);
    expect(localVoice('en')).toBeNull();
  });
});
