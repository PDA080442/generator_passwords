import { useLocation } from 'react-router';
import { Card } from '../components/ui';
import { useI18n, type MessageKey } from '../i18n';
import { usePageMeta } from './meta';

type InfoId = 'howItWorks' | 'dictionaries' | 'privacy' | 'licenses';

const SECTIONS: Record<InfoId, readonly string[]> = {
  howItWorks: ['local', 'random', 'entropy', 'scenarios', 'clipboard', 'storage', 'share', 'hibp'],
  dictionaries: ['en', 'ru', 'check'],
  privacy: ['draft', 'nothing', 'storage', 'hibp', 'share', 'logs'],
  licenses: ['code', 'eff', 'fonts', 'qr', 'libs'],
};

function idFromPath(path: string): InfoId {
  if (path.endsWith('/dictionaries')) return 'dictionaries';
  if (path.endsWith('/privacy')) return 'privacy';
  if (path.endsWith('/licenses')) return 'licenses';
  return 'howItWorks';
}

/** Статические страницы ТЗ §5.1. Тексты — в словарях i18n; политика — черновик до Э8. */
export default function InfoPage() {
  const { t } = useI18n();
  const id = idFromPath(useLocation().pathname);
  usePageMeta(`page.${id}` as MessageKey, true);
  return (
    <>
      <h1 className="pagetitle">{t(`page.${id}` as MessageKey)}</h1>
      <div className="grid">
        {SECTIONS[id].map((s) => (
          <Card key={s} title={t(`info.${id}.${s}.h` as MessageKey)} className="info">
            <p>{t(`info.${id}.${s}.p` as MessageKey)}</p>
          </Card>
        ))}
      </div>
    </>
  );
}
