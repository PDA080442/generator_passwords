import { useId, useMemo, useState } from 'react';
import { track } from '../app/analytics';
import {
  CoreError,
  PRESETS,
  defineCharSet,
  generatePassword,
  isValidWpaPassphrase,
  wifiQrString,
  STANDARD_SETS,
  type PasswordPreset,
  type WifiSecurity,
} from '@gp/generator-core';
import { useClipboard } from '../app/clipboard';
import { useSession } from '../app/state';
import { Dictation } from '../components/LayoutCard';
import { Card, Notice } from '../components/ui';
import { useI18n } from '../i18n';
import { errorText } from '../lib/errors';
import { qrMatrix } from '../lib/qr';
import { usePageMeta } from './meta';

const WIFI = PRESETS.find((p): p is PasswordPreset => p.id === 'wifi') as PasswordPreset;

function generateWifi(): string {
  return generatePassword({
    length: WIFI.length,
    sets: [
      STANDARD_SETS.lower,
      STANDARD_SETS.upper,
      STANDARD_SETS.digits,
      defineCharSet('special', 'special', WIFI.specials),
    ],
    requireEachSet: WIFI.requireEachSet,
    excludeAmbiguous: true,
    excludeChars: '',
    constraints: WIFI.constraints,
  }).value;
}

function Qr({ text, label }: { text: string; label: string }) {
  const m = useMemo(() => qrMatrix(text), [text]);
  const n = m.length + 8;
  return (
    <svg
      className="qr"
      viewBox={`0 0 ${n} ${n}`}
      role="img"
      aria-label={label}
      shapeRendering="crispEdges"
    >
      <rect width={n} height={n} fill="#fff" />
      {m.flatMap((row, r) =>
        row.map((dark, c) =>
          dark ? (
            <rect key={`${r}-${c}`} x={c + 4} y={r + 4} width={1} height={1} fill="#000" />
          ) : null,
        ),
      )}
    </svg>
  );
}

/** Wi-Fi QR-карточка (ФТ-21). SSID и пароль — только в памяти; не в URL и не в именах файлов. */
export default function WifiPage() {
  const { t } = useI18n();
  usePageMeta('page.wifi', true);
  const { handoff, setHandoff } = useSession();
  const { copySecret } = useClipboard();
  const [ssid, setSsid] = useState('');
  const [security, setSecurity] = useState<WifiSecurity>('WPA');
  const [password, setPassword] = useState(() => {
    const v = handoff ?? '';
    setHandoff(null);
    return v;
  });
  const [hidden, setHidden] = useState(false);
  const [show, setShow] = useState(false);
  const [printPassword, setPrintPassword] = useState(true);
  const ids = { s: useId(), t: useId(), p: useId() };

  let qrText: string | null = null;
  let error: string | null = null;
  try {
    if (ssid) qrText = wifiQrString({ ssid, security, password, hidden });
  } catch (e) {
    error = e instanceof CoreError ? errorText(t, e) : t('error.unknown');
  }
  const wpaBad = security === 'WPA' && password !== '' && !isValidWpaPassphrase(password);

  return (
    <>
      <h1 className="pagetitle">{t('page.wifi')}</h1>
      <div className="grid">
        <Card title={t('wifi.form')} className="wifiform noprint">
          <div className="field">
            <label htmlFor={ids.s}>{t('wifi.ssid')}</label>
            <input
              id={ids.s}
              value={ssid}
              autoComplete="off"
              spellCheck={false}
              onChange={(e) => setSsid(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor={ids.t}>{t('wifi.security')}</label>
            <select
              id={ids.t}
              value={security}
              onChange={(e) => setSecurity(e.target.value as WifiSecurity)}
            >
              <option value="WPA">WPA / WPA2 / WPA3-Personal</option>
              <option value="WEP">WEP</option>
              <option value="nopass">{t('wifi.open')}</option>
            </select>
          </div>
          {security !== 'nopass' ? (
            <div className="field">
              <label htmlFor={ids.p}>{t('wifi.password')}</label>
              <div className="lr">
                <input
                  id={ids.p}
                  className="mono"
                  type={show ? 'text' : 'password'}
                  value={password}
                  autoComplete="off"
                  spellCheck={false}
                  onChange={(e) => setPassword(e.target.value)}
                />
                <button
                  type="button"
                  className="btn small"
                  aria-pressed={show}
                  onClick={() => setShow((s) => !s)}
                >
                  {show ? t('result.hide') : t('result.show')}
                </button>
                <button
                  type="button"
                  className="btn small"
                  onClick={() => setPassword(generateWifi())}
                >
                  {t('wifi.generate')}
                </button>
              </div>
              {wpaBad ? <p className="field-msg">{t('wifi.wpaRule')}</p> : null}
            </div>
          ) : null}
          <div className="opts col">
            <label className="opt">
              <input
                type="checkbox"
                checked={hidden}
                onChange={(e) => setHidden(e.target.checked)}
              />
              <span className="box" aria-hidden="true" />
              <span>{t('wifi.hidden')}</span>
            </label>
            <label className="opt">
              <input
                type="checkbox"
                checked={printPassword}
                onChange={(e) => setPrintPassword(e.target.checked)}
              />
              <span className="box" aria-hidden="true" />
              <span>{t('wifi.printPassword')}</span>
            </label>
          </div>
          <Notice kind="warn">{t('wifi.warning')}</Notice>
          {error ? <Notice kind="error">{error}</Notice> : null}
        </Card>
        <section className="card wificard" aria-label={t('wifi.card')}>
          {qrText ? (
            <>
              <Qr text={qrText} label={t('wifi.qrLabel')} />
              <dl>
                <dt>{t('wifi.ssid')}</dt>
                <dd>{ssid}</dd>
                <dt>{t('wifi.security')}</dt>
                <dd>{security === 'nopass' ? t('wifi.open') : security}</dd>
                {security !== 'nopass' ? (
                  <>
                    <dt>{t('wifi.password')}</dt>
                    <dd className="mono" data-testid="wifi-password">
                      <span className="noprint">
                        {show ? password : '•'.repeat(Math.min(password.length, 63))}
                      </span>
                      <span className="printonly">{printPassword ? password : ''}</span>
                    </dd>
                  </>
                ) : null}
              </dl>
              <div className="chips noprint">
                <button
                  type="button"
                  className="btn small"
                  onClick={() => {
                    track('wifi_card_created', {});
                    window.print();
                  }}
                >
                  {t('wifi.print')}
                </button>
                {security !== 'nopass' && password ? (
                  <button
                    type="button"
                    className="btn small"
                    onClick={() => void copySecret(password)}
                  >
                    {t('result.copy')}
                  </button>
                ) : null}
              </div>
              {security !== 'nopass' && password && show ? (
                <div className="noprint">
                  <Dictation value={password} />
                </div>
              ) : null}
            </>
          ) : (
            <p className="note">{t('wifi.fillIn')}</p>
          )}
        </section>
      </div>
    </>
  );
}
