import { useId } from 'react';
import { LIMITS, PASSPHRASE_SYMBOLS } from '@gp/generator-core';
import { GeneratorScreen } from '../components/GeneratorScreen';
import { LengthControl } from '../components/LengthControl';
import { Toggle } from '../components/ui';
import { useSettings } from '../app/state';
import { useI18n, type MessageKey } from '../i18n';
import { contributionText } from './PasswordPage';
import { usePageMeta } from './meta';

const SEPARATORS = ['-', ' ', '.', '_', ''] as const;

function PassphrasePanel() {
  const { t } = useI18n();
  const { settings, update } = useSettings();
  const ph = settings.passphrase;
  const set = (patch: Partial<typeof ph>) => update('passphrase', patch);
  const lid = useId();
  const sid = useId();
  const custom = !SEPARATORS.includes(ph.separator as (typeof SEPARATORS)[number]);
  return (
    <>
      <LengthControl
        knob
        label={t('ph.words')}
        value={ph.words}
        min={LIMITS.words.min}
        max={LIMITS.words.max}
        sliderMax={12}
        onChange={(words) => set({ words })}
      />
      <div className="field">
        <label htmlFor={lid}>{t('ph.lang')}</label>
        <select
          id={lid}
          value={ph.lang}
          onChange={(e) => set({ lang: e.target.value as 'en' | 'ru' })}
        >
          <option value="en">{t('ph.lang.en')}</option>
          <option value="ru">{t('ph.lang.ru')}</option>
        </select>
      </div>
      <div className="field">
        <label htmlFor={sid}>{t('ph.separator')}</label>
        <select
          id={sid}
          value={custom ? 'custom' : ph.separator}
          onChange={(e) => set({ separator: e.target.value === 'custom' ? '+' : e.target.value })}
        >
          {SEPARATORS.map((s) => (
            <option key={s} value={s}>
              {t(
                `ph.sep.${s === '' ? 'none' : s === ' ' ? 'space' : s === '-' ? 'dash' : s === '.' ? 'dot' : 'underscore'}` as MessageKey,
              )}
            </option>
          ))}
          <option value="custom">{t('ph.sep.custom')}</option>
        </select>
        {custom ? (
          <input
            aria-label={t('ph.sep.customLabel')}
            maxLength={2}
            value={ph.separator}
            onChange={(e) => set({ separator: [...e.target.value].slice(-1).join('') })}
          />
        ) : null}
      </div>
      <fieldset>
        <legend>{t('ph.case')}</legend>
        <div className="seg" role="radiogroup" aria-label={t('ph.case')}>
          {(['none', 'first', 'random'] as const).map((c) => (
            <button
              type="button"
              key={c}
              role="radio"
              aria-checked={ph.capitalization === c}
              className={ph.capitalization === c ? 'on' : undefined}
              onClick={() => set({ capitalization: c })}
            >
              {t(`ph.case.${c}` as MessageKey)}
            </button>
          ))}
        </div>
        <p className="hint">{t(`ph.caseHint.${ph.capitalization}` as MessageKey)}</p>
      </fieldset>
      <div className="opts col">
        <Toggle checked={ph.digit} onChange={(digit) => set({ digit })} label={t('ph.digit')} />
        <Toggle
          checked={ph.symbol}
          onChange={(symbol) => set({ symbol })}
          label={t('ph.symbol', { list: PASSPHRASE_SYMBOLS.join('') })}
        />
        {ph.lang === 'ru' ? (
          <Toggle checked={ph.yoToE} onChange={(yoToE) => set({ yoToE })} label={t('ph.yo')} />
        ) : null}
      </div>
      {ph.separator === '' && ph.capitalization === 'none' ? (
        <p className="note warn">{t('ph.noSepHint')}</p>
      ) : null}
      <p className="note">{t('ph.ambiguousNote')}</p>
    </>
  );
}

export default function PassphrasePage() {
  const { t } = useI18n();
  usePageMeta('page.passphrase', true);
  return (
    <GeneratorScreen
      mode="passphrase"
      title={t('page.passphrase')}
      intro={t('ph.intro')}
      panel={<PassphrasePanel />}
      contributions={(codes) => contributionText(t, codes)}
    />
  );
}
