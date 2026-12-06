import { useLocation } from 'react-router';
import { Card } from '../components/ui';
import { RichText } from '../components/RichText';
import LICENSES from '../data/licenses.json';
import { useI18n, type MessageKey } from '../i18n';
import { usePageMeta } from './meta';

type InfoId = 'howItWorks' | 'dictionaries' | 'privacy' | 'licenses';

/** Разделы страниц ФТ-24; тексты — в i18n (`info.<страница>.<раздел>.h|p`). */
export const SECTIONS: Record<InfoId, readonly string[]> = {
  howItWorks: [
    'local',
    'verify',
    'code',
    'random',
    'entropy',
    'scenarios',
    'ritual',
    'scenes',
    'clipboard',
    'storage',
    'share',
    'hibp',
    'never',
  ],
  dictionaries: ['en', 'ru', 'lists', 'layouts', 'dictation'],
  privacy: ['draft', 'nothing', 'storage', 'hibp', 'share', 'logs', 'analytics', 'rights'],
  licenses: ['code', 'data', 'libs'],
};

interface LicenseRow {
  name: string;
  version: string;
  license: string;
}

function idFromPath(path: string): InfoId {
  if (path.endsWith('/dictionaries')) return 'dictionaries';
  if (path.endsWith('/privacy')) return 'privacy';
  if (path.endsWith('/licenses')) return 'licenses';
  return 'howItWorks';
}

function LicenseTable() {
  const { t } = useI18n();
  return (
    <Card title={t('info.licenses.table')} className="info wide">
      <div className="tablewrap">
        <table className="lic" data-testid="licenses-table">
          <thead>
            <tr>
              <th scope="col">{t('info.licenses.col.name')}</th>
              <th scope="col">{t('info.licenses.col.version')}</th>
              <th scope="col">{t('info.licenses.col.license')}</th>
            </tr>
          </thead>
          <tbody>
            {(LICENSES as LicenseRow[]).map((p) => (
              <tr key={p.name}>
                <td>{p.name}</td>
                <td>{p.version}</td>
                <td>{p.license}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

/** Статические страницы ТЗ §5.1 / ФТ-24. Политика — черновик до решения О-14 (ADR-028). */
export default function InfoPage() {
  const { t } = useI18n();
  const id = idFromPath(useLocation().pathname);
  usePageMeta(`page.${id}` as MessageKey, true);
  return (
    <>
      <h1 className="pagetitle">
        {t(`page.${id}` as MessageKey)}
        {id === 'privacy' ? (
          <span className="badge draft" data-testid="draft-badge">
            {t('info.draftBadge')}
          </span>
        ) : null}
      </h1>
      <div className="grid">
        {SECTIONS[id].map((s) => (
          <Card key={s} title={t(`info.${id}.${s}.h` as MessageKey)} className="info">
            <RichText text={t(`info.${id}.${s}.p` as MessageKey)} />
          </Card>
        ))}
        {id === 'licenses' ? <LicenseTable /> : null}
      </div>
    </>
  );
}
