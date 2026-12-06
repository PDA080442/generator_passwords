import { useId } from 'react';
import { CoreError, LIMITS, estimatePassword, parseCustomCharset } from '@gp/generator-core';
import { GeneratorScreen } from '../components/GeneratorScreen';
import { LengthControl } from '../components/LengthControl';
import { Toggle } from '../components/ui';
import { useSession, useSettings } from '../app/state';
import { formatNumber, useI18n, type MessageKey } from '../i18n';
import { passwordSets } from '../lib/engine';
import { usePageMeta } from './meta';

function PasswordPanel() {
  const { t, locale } = useI18n();
  const { settings, update } = useSettings();
  const { rules } = useSession();
  const p = settings.password;
  const cid = useId();
  const xid = useId();
  const set = (patch: Partial<typeof p>) => update('password', patch);

  let rejected = 0;
  if (p.custom) {
    try {
      rejected = parseCustomCharset('custom', 'custom', p.custom).rejected.length;
    } catch {
      rejected = -1;
    }
  }
  // ФТ-17.4: насколько снижает энтропию опция «общие символы RU/EN».
  let layoutDrop: number | null = null;
  try {
    const base = {
      length: p.length,
      sets: passwordSets(p),
      requireEachSet: p.eachSet,
      excludeAmbiguous: p.ambiguous,
      excludeChars: p.exclude,
    };
    layoutDrop =
      estimatePassword(base).entropyBits -
      estimatePassword({ ...base, layoutSafe: true }).entropyBits;
  } catch (e) {
    if (!(e instanceof CoreError)) throw e;
  }
  const min = Math.max(rules?.constraints.minLength ?? LIMITS.password.min, LIMITS.password.min);
  const max = Math.min(rules?.constraints.maxLength ?? LIMITS.password.max, LIMITS.password.max);
  return (
    <>
      <LengthControl
        label={t('pw.length')}
        value={p.length}
        min={min}
        max={max}
        onChange={(length) => set({ length })}
      />
      <fieldset>
        <legend>{t('pw.sets')}</legend>
        <div className="opts">
          <Toggle chip checked={p.upper} onChange={(upper) => set({ upper })} label="A–Z" />
          <Toggle chip checked={p.lower} onChange={(lower) => set({ lower })} label="a–z" />
          <Toggle chip checked={p.digits} onChange={(digits) => set({ digits })} label="0–9" />
          <Toggle
            chip
            checked={p.special}
            onChange={(special) => set({ special })}
            label={rules?.specials ? t('pw.specialsPreset') : '!@#$%'}
          />
        </div>
      </fieldset>
      <div className="field">
        <label htmlFor={cid}>{t('pw.custom')}</label>
        <input
          id={cid}
          value={p.custom}
          spellCheck={false}
          maxLength={LIMITS.customSet.maxChars}
          placeholder={t('pw.customPlaceholder')}
          onChange={(e) => set({ custom: e.target.value })}
        />
        {rejected > 0 ? (
          <p className="field-msg">{t('pw.customRejected', { n: rejected })}</p>
        ) : null}
        <p className="hint">{t('pw.customHint')}</p>
      </div>
      <div className="field">
        <label htmlFor={xid}>{t('pw.exclude')}</label>
        <input
          id={xid}
          value={p.exclude}
          spellCheck={false}
          maxLength={LIMITS.customSet.maxChars}
          onChange={(e) => set({ exclude: e.target.value })}
        />
      </div>
      <div className="opts col">
        <Toggle
          checked={p.ambiguous}
          onChange={(ambiguous) => set({ ambiguous })}
          label={t('pw.ambiguous')}
        />
        <Toggle
          checked={p.eachSet}
          onChange={(eachSet) => set({ eachSet })}
          label={t('pw.eachSet')}
        />
        <Toggle
          checked={p.layoutSafe}
          onChange={(layoutSafe) => set({ layoutSafe })}
          label={t('pw.layoutSafe')}
          hint={
            layoutDrop !== null && Number.isFinite(layoutDrop)
              ? t('pw.layoutSafeHint', { bits: formatNumber(locale, layoutDrop, 1) })
              : t('pw.layoutSafeWhy')
          }
        />
      </div>
    </>
  );
}

export function contributionText(
  t: (k: MessageKey, v?: Record<string, string | number>) => string,
  codes: readonly string[],
): string {
  const parts = codes.map((c) => {
    const [k, v] = c.split(':');
    return t(`contrib.${k}` as MessageKey, { n: v ?? '' });
  });
  return t('contrib.prefix', { list: parts.filter((x) => !x.startsWith('contrib.')).join(' · ') });
}

export default function PasswordPage() {
  const { t } = useI18n();
  usePageMeta('page.home', true);
  return (
    <GeneratorScreen
      mode="password"
      title={t('page.home')}
      panel={<PasswordPanel />}
      contributions={(codes) => contributionText(t, codes)}
    />
  );
}
