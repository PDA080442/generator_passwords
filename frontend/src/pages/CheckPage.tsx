import { useEffect, useId, useRef, useState } from 'react';
import { track } from '../app/analytics';
import { HibpError, LIMITS, checkPwnedPassword, type FetchLike } from '@gp/generator-core';
import { LayoutPreview } from '../components/LayoutCard';
import { Scenarios } from '../components/Scenarios';
import { Card, LevelIcon, Meter, Notice } from '../components/ui';
import { formatNumber, useI18n, type MessageKey } from '../i18n';
import { useCheck } from '../lib/checkLazy';
import { usePageMeta } from './meta';

/** Онлайн-статус браузера (ФТ-15.7). */
function useOnline(): boolean {
  const [online, setOnline] = useState(
    () => typeof navigator === 'undefined' || navigator.onLine !== false,
  );
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);
  return online;
}

type Hibp =
  | { state: 'idle' }
  | { state: 'busy' }
  | { state: 'found'; count: number }
  | { state: 'clean' }
  | { state: 'error'; code: string };

const MAX_HIBP_TRIES = 3;

/**
 * Проверка своего пароля (ФТ-14) — локально; утечки HIBP (ФТ-15) — только по кнопке, напрямую из
 * браузера, k-анонимность (5 hex SHA-1) и `Add-Padding: true`. Пароль и полный хеш не уходят никуда.
 */
export default function CheckPage() {
  const { t, locale } = useI18n();
  usePageMeta('page.check', true);
  const id = useId();
  const [value, setValue] = useState('');
  const [visible, setVisible] = useState(false);
  const [hibp, setHibp] = useState<Hibp>({ state: 'idle' });
  const [tries, setTries] = useState(0);
  const online = useOnline();
  const check = useCheck(true);
  const result = value && check ? check(value) : null;
  // Событие «проверка запущена» — один раз за визит, без значения и результата (Приложение В).
  const hasValue = value !== '';
  const sent = useRef(false);
  useEffect(() => {
    if (!hasValue || sent.current) return;
    sent.current = true;
    track('check_run', {});
  }, [hasValue]);

  const runHibp = async () => {
    if (!value || tries >= MAX_HIBP_TRIES) return;
    setTries((n) => n + 1);
    setHibp({ state: 'busy' });
    track('hibp_check_run', {});
    try {
      const count = await checkPwnedPassword(value, {
        fetch: window.fetch.bind(window) as unknown as FetchLike,
      });
      setHibp(count > 0 ? { state: 'found', count } : { state: 'clean' });
    } catch (e) {
      setHibp({ state: 'error', code: e instanceof HibpError ? e.code : 'unknown' });
    }
  };

  return (
    <>
      <h1 className="pagetitle">{t('page.check')}</h1>
      <div className="grid">
        <Card title={t('check.input')} className="checkin">
          <label htmlFor={id} className="lbl">
            {t('check.label')}
          </label>
          <div className="lr">
            <input
              id={id}
              className="pw-input mono"
              type={visible ? 'text' : 'password'}
              value={value}
              maxLength={LIMITS.checkInput.maxLength}
              autoComplete="off"
              autoCapitalize="off"
              spellCheck={false}
              onChange={(e) => {
                setValue(e.target.value);
                setHibp({ state: 'idle' });
                setTries(0);
              }}
            />
            <button
              type="button"
              className="btn small"
              aria-pressed={visible}
              onClick={() => setVisible((v) => !v)}
            >
              {visible ? t('result.hide') : t('result.show')}
            </button>
          </div>
          <p className="note">{t('check.local')}</p>
          {result?.truncated ? (
            <Notice kind="warn">{t('check.truncated', { max: 128 })}</Notice>
          ) : null}
          {result ? (
            <div className="lcd small" data-testid="check-result">
              <div className="bits">
                <b>{formatNumber(locale, result.entropyBits, 1)}</b>
                <span>{t('check.bits')}</span>
              </div>
              <div className="level">
                <LevelIcon level={result.level} />
                {t(`level.${result.level}` as MessageKey)}
              </div>
              <Meter bits={result.entropyBits} />
            </div>
          ) : null}
          {result && result.reasons.length ? (
            <ul className="reasons" data-testid="check-reasons">
              {result.reasons.map((r) => (
                <li key={r}>{t(`check.reason.${r}` as MessageKey)}</li>
              ))}
            </ul>
          ) : null}
          {value ? <LayoutPreview value={value} /> : null}
        </Card>
        <Card title={t('hibp.title')} className="hibp">
          <p className="note">{t('hibp.privacy')}</p>
          <button
            type="button"
            className="btn"
            disabled={!value || !online || hibp.state === 'busy' || tries >= MAX_HIBP_TRIES}
            onClick={() => void runHibp()}
          >
            {t('hibp.button')}
          </button>
          {!online ? <Notice kind="warn">{t('hibp.offline')}</Notice> : null}
          <div role="status" data-testid="hibp-status">
            {hibp.state === 'busy' ? t('hibp.busy') : null}
            {hibp.state === 'found' ? (
              <Notice kind="error">
                {t('hibp.found', { n: hibp.count.toLocaleString(locale) })}
              </Notice>
            ) : null}
            {hibp.state === 'clean' ? <Notice kind="info">{t('hibp.clean')}</Notice> : null}
            {hibp.state === 'error' ? (
              <Notice kind="error">
                {t('hibp.error')} {tries >= MAX_HIBP_TRIES ? t('hibp.noMoreTries') : ''}
              </Notice>
            ) : null}
          </div>
        </Card>
        <Scenarios bits={result ? result.entropyBits : null} />
      </div>
    </>
  );
}
