import { Link } from 'react-router';
import { useI18n } from '../i18n';

export function NotFound() {
  const { t, prefix } = useI18n();
  return (
    <>
      <h1>{t('page.notFound')}</h1>
      <Link to={prefix || '/'}>{t('notFound.back')}</Link>
    </>
  );
}
