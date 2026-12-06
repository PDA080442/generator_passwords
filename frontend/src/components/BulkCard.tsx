import { useEffect, useId, useRef, useState } from 'react';
import { CoreError, LIMITS, hasFormulaLikeValues, toCsv, toTxt } from '@gp/generator-core';
import { useClipboard } from '../app/clipboard';
import { useSettings } from '../app/state';
import { useI18n } from '../i18n';
import { downloadText, exportFileName } from '../lib/download';
import { errorText } from '../lib/errors';
import { Card, Colorized, Notice } from './ui';
import { countBucket, track } from '../app/analytics';

const CHUNK = 50;

/**
 * Массовая генерация 10–1000 (ФТ-12, Р-11): порциями, с прогрессом и отменой; TXT и CSV (UTF-8 с BOM,
 * только пароли). Список — только в памяти компонента; при отмене и уходе со страницы отбрасывается.
 */
export function BulkCard({
  generateOne,
  disabled,
}: {
  generateOne: () => string;
  disabled: boolean;
}) {
  const { t } = useI18n();
  const { settings, update } = useSettings();
  const { copySecret } = useClipboard();
  const [count, setCount] = useState(String(settings.ui.bulkCount));
  const [values, setValues] = useState<string[] | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const cancel = useRef(false);
  const timer = useRef<number | null>(null);
  const cid = useId();
  const format = settings.ui.bulkFormat;

  useEffect(
    () => () => {
      cancel.current = true;
      if (timer.current !== null) window.clearTimeout(timer.current);
    },
    [],
  );

  const n = Number(count);
  const valid =
    count.trim() !== '' && Number.isInteger(n) && n >= LIMITS.bulk.min && n <= LIMITS.bulk.max;

  const run = () => {
    if (!valid) return;
    update('ui', { bulkCount: n });
    cancel.current = false;
    setValues(null);
    setError(null);
    const out: string[] = [];
    setProgress(0);
    const step = () => {
      if (cancel.current) {
        out.length = 0;
        setProgress(null);
        return;
      }
      try {
        for (let i = 0; i < CHUNK && out.length < n; i++) out.push(generateOne());
      } catch (e) {
        out.length = 0;
        setProgress(null);
        setError(e instanceof CoreError ? errorText(t, e) : t('error.unknown'));
        return;
      }
      setProgress(out.length);
      if (out.length < n) timer.current = window.setTimeout(step, 0);
      else {
        setValues(out.slice());
        setProgress(null);
      }
    };
    timer.current = window.setTimeout(step, 0);
  };

  const formula = values !== null && format === 'csv' && hasFormulaLikeValues(values);
  return (
    <Card title={t('bulk.title')} className="bulk">
      <div className="brow">
        <label htmlFor={cid}>{t('bulk.count')}</label>
        <input
          id={cid}
          className="num"
          type="number"
          min={LIMITS.bulk.min}
          max={LIMITS.bulk.max}
          value={count}
          onChange={(e) => setCount(e.target.value)}
          aria-invalid={!valid}
          aria-describedby={`${cid}-hint`}
        />
        <div className="seg" role="radiogroup" aria-label={t('bulk.format')}>
          {(['txt', 'csv'] as const).map((f) => (
            <button
              type="button"
              key={f}
              role="radio"
              aria-checked={format === f}
              className={format === f ? 'on' : undefined}
              onClick={() => update('ui', { bulkFormat: f })}
            >
              {f.toUpperCase()}
            </button>
          ))}
        </div>
        {progress === null ? (
          <button type="button" className="btn" onClick={run} disabled={!valid || disabled}>
            {t('bulk.generate')}
          </button>
        ) : (
          <button type="button" className="btn" onClick={() => (cancel.current = true)}>
            {t('bulk.cancel')}
          </button>
        )}
      </div>
      <p className={`note${valid ? '' : ' warn'}`} id={`${cid}-hint`}>
        {t('bulk.range', { min: LIMITS.bulk.min, max: LIMITS.bulk.max })}
      </p>
      {progress !== null ? (
        <progress
          max={n}
          value={progress}
          aria-label={t('bulk.progress', { done: progress, total: n })}
        >
          {progress}
        </progress>
      ) : null}
      {error ? <Notice kind="error">{error}</Notice> : null}
      {values ? (
        <>
          <div className="prev" data-testid="bulk-preview">
            {values.slice(0, 3).map((v, i) => (
              <span key={i}>
                <Colorized value={v} />
              </span>
            ))}
            {values.length > 3 ? (
              <span className="more">{t('bulk.more', { n: values.length - 3 })}</span>
            ) : null}
          </div>
          <Notice kind="warn">{t('bulk.secretWarning')}</Notice>
          {formula ? <Notice kind="warn">{t('bulk.formulaWarning')}</Notice> : null}
          <div className="chips">
            <button
              type="button"
              className="btn small"
              onClick={() => void copySecret(values.join('\n'))}
            >
              {t('bulk.copy')}
            </button>
            <button
              type="button"
              className="btn small"
              data-testid="bulk-download"
              onClick={() => {
                if (format === 'csv')
                  downloadText(exportFileName('csv'), toCsv(values), 'text/csv;charset=utf-8');
                else downloadText(exportFileName('txt'), toTxt(values), 'text/plain;charset=utf-8');
                track('bulk_export', { format, count: countBucket(values.length) });
              }}
            >
              {t('bulk.download', { f: format.toUpperCase() })}
            </button>
            <button type="button" className="btn small" onClick={() => setValues(null)}>
              {t('bulk.discard')}
            </button>
          </div>
        </>
      ) : (
        <p className="note">{t('bulk.csvHint')}</p>
      )}
    </Card>
  );
}
