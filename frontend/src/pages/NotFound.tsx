import { Link } from 'react-router';
import { useI18n } from '../i18n';
import { usePageMeta } from './meta';

export function NotFound() {
  const { t, prefix } = useI18n();
  usePageMeta('page.notFound', false);
  return (
    <>
      <h1 className="pagetitle">{t('page.notFound')}</h1>
      <p>
        <Link to={prefix ? `${prefix}/` : '/'}>{t('notFound.back')}</Link>
      </p>
    </>
  );
}
