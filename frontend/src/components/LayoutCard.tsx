import { useEffect, useState } from 'react';
import { convertLayoutChars, detectLayout, dictate } from '@gp/generator-core';
import { useSettings } from '../app/state';
import { useI18n } from '../i18n';
import { Card } from './ui';

/** Только локальные голоса нужного языка (ФТ-18.3, ИНВ-08): облачные не используются. */
export function localVoice(lang: 'ru' | 'en'): SpeechSynthesisVoice | null {
  if (typeof speechSynthesis === 'undefined') return null;
  return (
    speechSynthesis
      .getVoices()
      .find((v) => v.localService && v.lang.toLowerCase().startsWith(lang)) ?? null
  );
}

export function LayoutPreview({ value }: { value: string }) {
  const { t } = useI18n();
  const from = detectLayout(value);
  const to = from === 'ru' ? 'us' : 'ru';
  const chars = convertLayoutChars(value, from, to);
  return (
    <div className="kbrow">
      <p className="kbh">{from === 'us' ? t('layout.onRu') : t('layout.onEn')}</p>
      <p className="mono-sm" data-testid="layout-preview">
        {chars.map((c, i) =>
          c.to === undefined ? (
            <mark key={i} title={t('layout.noKey')}>
              {c.from}
            </mark>
          ) : (
            <span key={i}>{c.to}</span>
          ),
        )}
      </p>
      {chars.some((c) => c.to === undefined) ? (
        <p className="note">{t('layout.unmapped')}</p>
      ) : null}
      <p className="note">{t('layout.platform')}</p>
    </div>
  );
}

export function Dictation({ value }: { value: string }) {
  const { t, locale } = useI18n();
  const { settings, update } = useSettings();
  const [speaking, setSpeaking] = useState(false);
  const [voice, setVoice] = useState<SpeechSynthesisVoice | null>(null);
  const items = dictate(value, locale);
  const supported = typeof speechSynthesis !== 'undefined';

  useEffect(() => {
    if (!supported) return;
    const pick = () => setVoice(localVoice(locale));
    pick();
    speechSynthesis.addEventListener?.('voiceschanged', pick);
    return () => {
      speechSynthesis.removeEventListener?.('voiceschanged', pick);
      speechSynthesis.cancel();
    };
  }, [locale, supported]);
  const [prevValue, setPrevValue] = useState(value);
  if (value !== prevValue) {
    setPrevValue(value);
    setSpeaking(false);
  }
  useEffect(() => {
    // Новое значение — останавливаем чтение старого.
    if (supported) speechSynthesis.cancel();
  }, [value, supported]);

  const stop = () => {
    if (supported) speechSynthesis.cancel();
    setSpeaking(false);
  };
  const speak = () => {
    if (!voice || settings.ui.noSpeech) return;
    speechSynthesis.cancel();
    items.forEach((it, i) => {
      const u = new SpeechSynthesisUtterance(it.text);
      u.voice = voice;
      u.lang = voice.lang;
      u.rate = settings.ui.speechRate;
      if (i === items.length - 1) u.onend = () => setSpeaking(false);
      speechSynthesis.speak(u);
    });
    setSpeaking(true);
  };
  return (
    <div className="kbrow">
      <p className="kbh">{t('dict.title')}</p>
      <ol className="dict" data-testid="dictation">
        {items.map((it, i) => (
          <li key={i}>{it.text}</li>
        ))}
      </ol>
      <div className="chips">
        {voice && !settings.ui.noSpeech ? (
          speaking ? (
            <button type="button" className="btn small" onClick={stop}>
              {t('dict.stop')}
            </button>
          ) : (
            <button type="button" className="btn small" onClick={speak}>
              {t('dict.read')}
            </button>
          )
        ) : (
          <span className="note" data-testid="no-voice">
            {settings.ui.noSpeech ? t('dict.muted') : t('dict.noVoice')}
          </span>
        )}
        <label className="mini">
          <span>{t('dict.rate')}</span>
          <input
            type="range"
            min={0.5}
            max={2}
            step={0.1}
            value={settings.ui.speechRate}
            onChange={(e) => update('ui', { speechRate: Number(e.target.value) })}
          />
        </label>
        <label className="opt">
          <input
            type="checkbox"
            checked={settings.ui.noSpeech}
            onChange={(e) => update('ui', { noSpeech: e.target.checked })}
          />
          <span className="box" aria-hidden="true" />
          <span>{t('dict.noSpeech')}</span>
        </label>
      </div>
    </div>
  );
}

export function LayoutCard({ value }: { value: string | null }) {
  const { t } = useI18n();
  return (
    <Card title={t('layout.title')} className="kb">
      {value ? (
        <>
          <LayoutPreview value={value} />
          <Dictation value={value} />
        </>
      ) : (
        <p className="note">{t('layout.empty')}</p>
      )}
      <p className="note">{t('layout.why')}</p>
    </Card>
  );
}
