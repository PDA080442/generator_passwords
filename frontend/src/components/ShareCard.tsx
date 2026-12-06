import { useState } from 'react';
import { useNavigate } from 'react-router';
import { useClipboard } from '../app/clipboard';
import { useSession, useSettings } from '../app/state';
import { encodeSettingsLink, type LinkMode } from '../app/settings';
import { useI18n } from '../i18n';
import { Card } from './ui';

/** «Поделиться и сохранить»: ссылка на настройки (ФТ-13), Wi-Fi QR, одноразовая ссылка. */
export function ShareCard({ mode, value }: { mode: LinkMode; value: string | null }) {
  const { t, href } = useI18n();
  const { settings } = useSettings();
  const { setHandoff } = useSession();
  const { copyPlain } = useClipboard();
  const navigate = useNavigate();
  const [msg, setMsg] = useState<string | null>(null);

  const copyLink = async () => {
    try {
      const url = `${location.origin}${href(mode === 'password' ? '/' : `/${mode}`)}${encodeSettingsLink(mode, settings)}`;
      setMsg((await copyPlain(url)) ? t('share.linkCopied') : t('clip.copy-failed'));
    } catch {
      setMsg(t('share.linkTooLong'));
    }
  };
  const go = (path: string) => {
    setHandoff(value);
    void navigate(href(path));
  };
  return (
    <Card title={t('share.title')} className="acts">
      <button type="button" className="btn wide" onClick={() => void copyLink()}>
        {t('share.settingsLink')}
      </button>
      <button type="button" className="btn wide" onClick={() => go('/wifi')}>
        {t('share.wifi')}
      </button>
      <button type="button" className="btn wide" onClick={() => go('/share')}>
        {t('share.oneTime')}
      </button>
      <p className="note" role="status">
        {msg ?? t('share.note')}
      </p>
    </Card>
  );
}
