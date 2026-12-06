import { useId, useState } from 'react';
import { track, ttlBucket } from '../app/analytics';
import { useClipboard } from '../app/clipboard';
import { useSession } from '../app/state';
import { Card, Notice } from '../components/ui';
import { useI18n, type MessageKey } from '../i18n';
import { ApiError, api } from '../lib/api';
import { MAX_SECRET_BYTES, encryptSecret, formatSeparateKey } from '../lib/secureLink';
import { usePageMeta } from './meta';

const TTLS = [3600, 86400, 604800] as const;
type Ttl = (typeof TTLS)[number];

interface Created {
  link: string;
  key: string | null;
  expiresAt: string;
}

/**
 * Одноразовая ссылка (ФТ-22). Шифрование AES-256-GCM в браузере; на сервер уходит только
 * шифртекст и IV. Ключ — во фрагменте `#k=` (не отправляется браузером) или отдельно.
 */
export default function SharePage() {
  const { t, href, locale } = useI18n();
  usePageMeta('page.share', true);
  const { handoff, setHandoff } = useSession();
  const { copySecret } = useClipboard();
  const [secret, setSecret] = useState(() => {
    const v = handoff ?? '';
    setHandoff(null);
    return v;
  });
  const [ttl, setTtl] = useState<Ttl>(86400);
  const [burn, setBurn] = useState(true);
  const [separate, setSeparate] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<Created | null>(null);
  const ids = { s: useId(), t: useId() };
  const bytes = new TextEncoder().encode(secret).length;
  const tooLong = bytes > MAX_SECRET_BYTES;

  const create = async () => {
    setBusy(true);
    setError(null);
    try {
      const enc = await encryptSecret(secret);
      const res = await api.createLink({
        v: 1,
        alg: 'A256GCM',
        iv: enc.iv,
        ciphertext: enc.ciphertext,
        ttl_seconds: ttl,
        burn_after_read: burn,
      });
      const base = `${window.location.origin}${href(`/s/${res.id}`)}`;
      setCreated({
        link: separate ? base : `${base}#k=${enc.key}`,
        key: separate ? formatSeparateKey(enc) : null,
        expiresAt: res.expires_at,
      });
      setSecret('');
      track('secure_link_created', {
        mode: separate ? 'separate-key' : 'one-link',
        ttl: ttlBucket(ttl),
      });
    } catch (e) {
      const code =
        e instanceof ApiError
          ? e.code === 'throttled' || e.status === 429
            ? 'throttled'
            : e.status === 0
              ? 'network'
              : 'server'
          : 'crypto';
      setError(t(`share.error.${code}` as MessageKey));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <h1 className="pagetitle">{t('page.share')}</h1>
      <div className="grid">
        <Card title={t('share.create')} className="shareform">
          {created ? (
            <div data-testid="share-created">
              <Notice kind="ok">
                {t('share.done', { date: new Date(created.expiresAt).toLocaleString(locale) })}
              </Notice>
              <p className="lbl">{t(created.key ? 'share.linkOnly' : 'share.link')}</p>
              <div className="lr">
                <input
                  readOnly
                  className="mono"
                  value={created.link}
                  aria-label={t('share.link')}
                  data-testid="share-link"
                />
                <button
                  type="button"
                  className="btn small"
                  onClick={() => void copySecret(created.link)}
                >
                  {t('result.copy')}
                </button>
              </div>
              {created.key ? (
                <>
                  <p className="lbl">{t('share.key')}</p>
                  <div className="lr">
                    <input
                      readOnly
                      className="mono"
                      value={created.key}
                      aria-label={t('share.key')}
                      data-testid="share-key"
                    />
                    <button
                      type="button"
                      className="btn small"
                      onClick={() => void copySecret(created.key ?? '')}
                    >
                      {t('result.copy')}
                    </button>
                  </div>
                  <p className="note warn">{t('share.keySeparately')}</p>
                </>
              ) : null}
              <button type="button" className="btn" onClick={() => setCreated(null)}>
                {t('share.another')}
              </button>
            </div>
          ) : (
            <>
              <div className="field">
                <label htmlFor={ids.s}>{t('share.secret')}</label>
                <textarea
                  id={ids.s}
                  className="ta mono"
                  rows={3}
                  value={secret}
                  spellCheck={false}
                  autoComplete="off"
                  onChange={(e) => setSecret(e.target.value)}
                />
                {tooLong ? (
                  <p className="field-msg">{t('share.tooLong', { max: MAX_SECRET_BYTES })}</p>
                ) : null}
              </div>
              <div className="field">
                <label htmlFor={ids.t}>{t('share.ttl')}</label>
                <select
                  id={ids.t}
                  value={ttl}
                  onChange={(e) => setTtl(Number(e.target.value) as Ttl)}
                >
                  {TTLS.map((s) => (
                    <option key={s} value={s}>
                      {t(`share.ttl.${s}` as MessageKey)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="opts col">
                <label className="opt">
                  <input
                    type="checkbox"
                    checked={burn}
                    onChange={(e) => setBurn(e.target.checked)}
                  />
                  <span className="box" aria-hidden="true" />
                  <span>{t('share.burn')}</span>
                </label>
              </div>
              <fieldset>
                <legend>{t('share.mode')}</legend>
                <div className="seg" role="radiogroup" aria-label={t('share.mode')}>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={!separate}
                    className={!separate ? 'on' : undefined}
                    onClick={() => setSeparate(false)}
                  >
                    {t('share.mode.one')}
                  </button>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={separate}
                    className={separate ? 'on' : undefined}
                    onClick={() => setSeparate(true)}
                  >
                    {t('share.mode.separate')}
                  </button>
                </div>
              </fieldset>
              <button
                type="button"
                className="btn primary wide"
                disabled={!secret || tooLong || busy}
                onClick={() => void create()}
              >
                {busy ? t('share.busy') : t('share.submit')}
              </button>
              {error ? <Notice kind="error">{error}</Notice> : null}
            </>
          )}
        </Card>
        <Card title={t('share.risks')} className="risks">
          <ul className="reasons">
            <li>{t('share.risk.preview')}</li>
            <li>{t('share.risk.channel')}</li>
            <li>{t('share.risk.recipient')}</li>
            <li>{t('share.risk.server')}</li>
          </ul>
        </Card>
      </div>
    </>
  );
}
