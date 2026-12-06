import { Link, Outlet } from 'react-router';
import { useI18n, type MessageKey } from './i18n';

const NAV: ReadonlyArray<readonly [string, MessageKey]> = [
  ['/', 'nav.password'],
  ['/passphrase', 'nav.passphrase'],
  ['/pin', 'nav.pin'],
  ['/template', 'nav.template'],
  ['/check', 'nav.check'],
  ['/wifi', 'nav.wifi'],
  ['/share', 'nav.share'],
  ['/site-rules', 'nav.siteRules'],
];

export function Layout() {
  const { t, prefix, locale } = useI18n();
  return (
    <div className="shell">
      <header>
        <span className="brand">{t('app.title')}</span>
        <nav aria-label={t('app.title')}>
          <ul>
            {NAV.map(([path, key]) => (
              <li key={path}>
                <Link to={prefix + (path === '/' && prefix ? '/' : path)}>{t(key)}</Link>
              </li>
            ))}
            <li>
              <Link to={locale === 'en' ? '/' : '/en/'} lang={locale === 'en' ? 'ru' : 'en'}>
                {t('lang.switch')}
              </Link>
            </li>
          </ul>
        </nav>
      </header>
      <main className="plate">
        <Outlet />
      </main>
    </div>
  );
}
