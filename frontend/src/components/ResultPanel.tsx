import { useEffect, useId, useState } from 'react';
import { strengthLevel, type CoreError, type Estimate, type Generated } from '@gp/generator-core';
import { useClipboard } from '../app/clipboard';
import { formatNumber, useI18n, type MessageKey } from '../i18n';
import { useCheck } from '../lib/checkLazy';
import { errorText } from '../lib/errors';
import { Colorized, LevelIcon, Meter } from './ui';
import { ClipboardStatus } from './ClipboardStatus';

export interface Shown {
  bits: number;
  note: 'exact' | 'lower-bound' | 'own';
}

/**
 * Панель результата (ТЗ §5.2 п.2): пароль DOM-текстом моноширинным шрифтом, «Скопировать»,
 * «Скрыть/показать», «Ещё», энтропия и уровень. Ручная правка переключает оценку на «свой пароль»
 * (ФТ-09.6). Значение не дублируется в aria-live (ФТ-18.5).
 */
export function ResultPanel({
  result,
  error,
  estimate,
  onRegenerate,
  onCopy,
  caption,
  onShown,
  onValue,
}: {
  result: Generated | null;
  error: CoreError | null;
  estimate: Estimate | null;
  onRegenerate: () => void;
  /** Только для аналитики (событие `copy` без значения). */
  onCopy?: () => void;
  caption?: string;
  onShown?: (s: Shown | null) => void;
  /** Текущее значение (в т.ч. отредактированное) — для блоков раскладки, экспорта, передачи. */
  onValue?: (v: string | null) => void;
}) {
  const { t, locale } = useI18n();
  const { copySecret } = useClipboard();
  const [hidden, setHidden] = useState(false);
  const [edited, setEdited] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const editId = useId();

  const [prevResult, setPrevResult] = useState(result);
  if (result !== prevResult) {
    // Новое значение генератора сбрасывает ручную правку.
    setPrevResult(result);
    setEdited(null);
    setEditing(false);
  }

  const value = edited ?? result?.value ?? null;
  const check = useCheck(editing || edited !== null);
  const own = edited !== null && edited !== result?.value && check ? check(edited) : null;
  const shown: Shown | null = own
    ? { bits: own.entropyBits, note: 'own' }
    : result
      ? { bits: result.entropyBits, note: result.entropyNote }
      : estimate
        ? { bits: estimate.entropyBits, note: estimate.entropyNote }
        : null;
  useEffect(() => onShown?.(shown), [shown?.bits, shown?.note]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => onValue?.(value), [value]); // eslint-disable-line react-hooks/exhaustive-deps

  const level = shown ? strengthLevel(shown.bits) : null;
  return (
    <section className="card result" aria-label={t('result.title')}>
      <div className="lcd">
        <div className="pwbox">
          {error ? (
            <p className="pw-error" role="alert">
              {errorText(t, error)}
            </p>
          ) : editing && value !== null ? (
            <>
              <label className="vh" htmlFor={editId}>
                {t('result.editLabel')}
              </label>
              <input
                id={editId}
                className="pw pw-input"
                value={value}
                spellCheck={false}
                autoComplete="off"
                autoCapitalize="off"
                onChange={(e) => setEdited(e.target.value)}
              />
            </>
          ) : value !== null ? (
            <output
              className="pw"
              data-testid="result"
              aria-label={hidden ? t('result.hiddenLabel') : t('result.valueLabel')}
            >
              <Colorized value={value} hidden={hidden} />
            </output>
          ) : (
            <p className="pw-error">{t('result.loading')}</p>
          )}
        </div>
        <div className="lcdside">
          {shown && level ? (
            <>
              <div className="bits">
                <b data-testid="bits">{formatNumber(locale, shown.bits, 1)}</b>
                <span>{t('result.bits')}</span>
              </div>
              <div className="level" data-testid="level">
                <LevelIcon level={level} />
                {t(`level.${level}` as MessageKey)}
              </div>
              <Meter bits={shown.bits} />
            </>
          ) : null}
        </div>
      </div>
      <div className="acts-row">
        <button
          type="button"
          className="btn primary"
          disabled={value === null}
          onClick={() => {
            if (value === null) return;
            void copySecret(value);
            onCopy?.();
          }}
        >
          <svg className="ic" width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
            <rect
              x="6"
              y="6"
              width="9"
              height="10"
              rx="2"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
            />
            <path d="M3 12V3h8" fill="none" stroke="currentColor" strokeWidth="1.8" />
          </svg>
          {t('result.copy')}
        </button>
        <button
          type="button"
          className="btn"
          aria-pressed={hidden}
          onClick={() => setHidden((h) => !h)}
        >
          {hidden ? t('result.show') : t('result.hide')}
        </button>
        <button type="button" className="btn" onClick={() => onRegenerate()}>
          {t('result.more')}
        </button>
        <button
          type="button"
          className="btn"
          aria-pressed={editing}
          disabled={value === null || hidden}
          onClick={() => setEditing((e) => !e)}
        >
          {editing ? t('result.editDone') : t('result.edit')}
        </button>
        <ClipboardStatus />
      </div>
      <p className="note" data-testid="estimate-note">
        {shown?.note === 'own'
          ? t('result.ownNote')
          : shown?.note === 'lower-bound'
            ? t('result.lowerBound')
            : (caption ?? t('result.modelNote'))}
      </p>
      {level === 'very-weak' || level === 'weak' ? (
        <p className="note warn">{t('result.lowWarning')}</p>
      ) : null}
      {!own && estimate?.warnings.includes('few-variants') ? (
        <p className="note warn">{t('result.fewVariants')}</p>
      ) : null}
    </section>
  );
}
