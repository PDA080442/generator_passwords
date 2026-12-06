import { useEffect, useId, useRef, useState } from 'react';
import { track } from '../app/analytics';
import { useParams } from 'react-router';
import { useClipboard } from '../app/clipboard';
import { Card, Colorized, Notice } from '../components/ui';
import { useI18n, type MessageKey } from '../i18n';
import { ApiError, api } from '../lib/api';
import { decryptSecret, parseSeparateKey, readFragmentKey } from '../lib/secureLink';
import { usePageMeta } from './meta';

type State =
  | { s: 'loading' }
  | { s: 'ready'; burn: boolean; expiresAt: string }
  | { s: 'opening' }
  | { s: 'opened'; secret: string; burn: boolean }
  | { s: 'gone'; code: string };

/** Открытие одноразовой ссылки (ФТ-22.6–22.9). noindex; ключ из фрагмента убирается из адресной строки. */
export default function OpenLinkPage() {
  const { t, locale } = useI18n();
  usePageMeta('page.secureLinkOpen', false);
  const { id = '' } = useParams();
  const { copySecret } = useClipboard();
  // Ключ из `#k=` читается один раз при входе; адресная строка очищается в эффекте ниже.
  const [fragmentKey] = useState(() => readFragmentKey(window.location.hash));
  const keyRef = useRef<string | null>(fragmentKey);
  const needKey = fragmentKey === null;
  const [keyInput, setKeyInput] = useState('');
  const [keyError, setKeyError] = useState(false);
  const [state, setState] = useState<State>({ s: 'loading' });
  const [visible, setVisible] = useState(false);
  const kid = useId();

  useEffect(() => {
    if (window.location.hash) history.replaceState(history.state, '', window.location.pathname);
    let alive = true;
    api
      .linkMeta(id)
      .then((m) => {
        if (!alive) return;
        setState(
          m.status === 'active'
            ? { s: 'ready', burn: m.burn_after_read, expiresAt: m.expires_at }
            : { s: 'gone', code: 'already_opened' },
        );
      })
      .catch(
        (e: unknown) =>
          alive && setState({ s: 'gone', code: e instanceof ApiError ? e.code : 'network' }),
      );
    return () => {
      alive = false;
    };
  }, [id]);

  const open = async () => {
    let key = keyRef.current;
    if (!key) {
      key = await parseSeparateKey(keyInput);
      if (!key) {
        setKeyError(true);
        return;
      }
    }
    setState({ s: 'opening' });
    try {
      const r = await api.openLink(id);
      const secret = await decryptSecret(key, r.iv, r.ciphertext);
      keyRef.current = null;
      setState({ s: 'opened', secret, burn: r.burn_after_read });
      track('secure_link_opened', {});
    } catch (e) {
      setState({ s: 'gone', code: e instanceof ApiError ? e.code : 'decrypt' });
    }
  };

  const goneKey = (code: string): MessageKey =>
    (['not_found_or_expired', 'already_opened', 'throttled', 'decrypt', 'network'].includes(code)
      ? `open.gone.${code}`
      : 'open.gone.other') as MessageKey;

  return (
    <>
      <h1 className="pagetitle">{t('page.secureLinkOpen')}</h1>
      <div className="grid">
        <Card title={t('open.title')} className="openlink">
          {state.s === 'loading' ? <p role="status">{t('open.loading')}</p> : null}
          {state.s === 'ready' ? (
            <>
              <p>
                {t(state.burn ? 'open.burnWarn' : 'open.reusable', {
                  date: new Date(state.expiresAt).toLocaleString(locale),
                })}
              </p>
              {needKey ? (
                <div className="field">
                  <label htmlFor={kid}>{t('open.keyLabel')}</label>
                  <input
                    id={kid}
                    className="mono"
                    value={keyInput}
                    autoComplete="off"
                    spellCheck={false}
                    onChange={(e) => {
                      setKeyInput(e.target.value);
                      setKeyError(false);
                    }}
                  />
                  {keyError ? <p className="field-msg">{t('open.keyBad')}</p> : null}
                </div>
              ) : null}
              <button type="button" className="btn primary wide" onClick={() => void open()}>
                {t('open.button')}
              </button>
            </>
          ) : null}
          {state.s === 'opening' ? <p role="status">{t('open.opening')}</p> : null}
          {state.s === 'opened' ? (
            <div data-testid="opened">
              <div className="lcd">
                <output className="pw" aria-label={t('open.secret')}>
                  <Colorized value={state.secret} hidden={!visible} />
                </output>
              </div>
              <div className="acts-row">
                <button
                  type="button"
                  className="btn primary"
                  onClick={() => void copySecret(state.secret)}
                >
                  {t('result.copy')}
                </button>
                <button
                  type="button"
                  className="btn"
                  aria-pressed={visible}
                  onClick={() => setVisible((v) => !v)}
                >
                  {visible ? t('result.hide') : t('result.show')}
                </button>
              </div>
              <Notice kind="info">{t(state.burn ? 'open.burned' : 'open.notBurned')}</Notice>
            </div>
          ) : null}
          {state.s === 'gone' ? <Notice kind="error">{t(goneKey(state.code))}</Notice> : null}
        </Card>
      </div>
    </>
  );
}
