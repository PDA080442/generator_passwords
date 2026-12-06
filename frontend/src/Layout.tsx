import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router';
import { ClipboardProvider } from './app/clipboard';
import { CLIPBOARD_CHOICES, clearSiteData, DEFAULTS } from './app/settings';
import { AppStateProvider, useSession, useSettings } from './app/state';
import { useEffects } from './app/effects';
import { PageGuide } from './components/PageGuide';
import { track } from './app/analytics';
import { switchLocalePath, useI18n, type MessageKey } from './i18n';
import { applyTheme, type ThemeChoice } from './theme/theme';

const MODES: ReadonlyArray<readonly [string, MessageKey]> = [
  ['/', 'nav.password'],
  ['/passphrase', 'nav.passphrase'],
  ['/pin', 'nav.pin'],
  ['/template', 'nav.template'],
];
const PAGES: ReadonlyArray<readonly [string, MessageKey]> = [
  ['/check', 'nav.check'],
  ['/wifi', 'nav.wifi'],
  ['/share', 'nav.share'],
  ['/site-rules', 'nav.siteRules'],
];
const FOOTER: ReadonlyArray<readonly [string, MessageKey]> = [
  ['/how-it-works', 'nav.howItWorks'],
  ['/dictionaries', 'nav.dictionaries'],
  ['/privacy', 'nav.privacy'],
  ['/licenses', 'nav.licenses'],
];

function useApplyUi() {
  const { settings } = useSettings();
  const { theme } = settings.ui;
  const { enabled: effects } = useEffects();
  useEffect(() => {
    const media = window.matchMedia?.('(prefers-color-scheme: dark)');
    const root = document.documentElement;
    applyTheme(root, theme, media);
    root.dataset.effects = effects ? 'on' : 'off';
    if (theme !== 'system' || !media?.addEventListener) return;
    const on = () => applyTheme(root, 'system', media);
    media.addEventListener('change', on);
    return () => media.removeEventListener('change', on);
  }, [theme, effects]);
}

function Switches() {
  const { t, locale } = useI18n();
  const { pathname } = useLocation();
  const { settings, update, replace } = useSettings();
  const { historyEnabled, setHistoryEnabled, setRules } = useSession();
  const [confirmReset, setConfirmReset] = useState(false);
  const [resetDone, setResetDone] = useState(false);
  const ui = settings.ui;
  const effects = useEffects();
  return (
    <div className="switches" role="group" aria-label={t('switch.group')}>
      <NavLink
        className="lang"
        to={switchLocalePath(pathname, locale === 'en' ? 'ru' : 'en')}
        onClick={() => track('language_changed', { value: locale === 'en' ? 'ru' : 'en' })}
        lang={locale === 'en' ? 'ru' : 'en'}
      >
        {t('lang.switch')}
      </NavLink>
      <label className="sw">
        <span>{t('switch.theme')}</span>
        <select
          value={ui.theme}
          onChange={(e) => {
            const value = e.target.value as ThemeChoice;
            update('ui', { theme: value });
            track('theme_changed', { value });
          }}
        >
          <option value="system">{t('switch.theme.system')}</option>
          <option value="light">{t('switch.theme.light')}</option>
          <option value="dark">{t('switch.theme.dark')}</option>
        </select>
      </label>
      <label className="sw">
        <input
          type="checkbox"
          role="switch"
          checked={effects.enabled}
          data-testid="effects-switch"
          onChange={(e) => {
            effects.setEnabled(e.target.checked);
            track('effects_toggled', {
              state: e.target.checked ? 'on' : 'off',
              graphics: settings.ui.graphics,
            });
          }}
        />
        <span>{t('switch.effects')}</span>
      </label>
      <label className="sw">
        <span>{t('switch.clipboard')}</span>
        <select
          value={ui.clipboardSeconds}
          data-testid="clip-seconds"
          onChange={(e) => update('ui', { clipboardSeconds: Number(e.target.value) })}
        >
          {CLIPBOARD_CHOICES.map((s) => (
            <option key={s} value={s}>
              {s === 0 ? t('switch.clipboard.off') : t('switch.clipboard.sec', { n: s })}
            </option>
          ))}
        </select>
      </label>
      <label className="sw">
        <input
          type="checkbox"
          role="switch"
          checked={historyEnabled}
          data-testid="history-toggle"
          onChange={(e) => setHistoryEnabled(e.target.checked)}
        />
        <span>{t('switch.history')}</span>
      </label>
      {confirmReset ? (
        <span className="sw">
          <span>{t('switch.reset.confirm')}</span>
          <button
            type="button"
            className="btn small"
            onClick={() => {
              clearSiteData();
              replace(DEFAULTS);
              setHistoryEnabled(false);
              setRules(null);
              setConfirmReset(false);
              setResetDone(true);
            }}
          >
            {t('switch.reset.yes')}
          </button>
          <button type="button" className="btn small" onClick={() => setConfirmReset(false)}>
            {t('switch.reset.no')}
          </button>
        </span>
      ) : (
        <button
          type="button"
          className="btn small ghost"
          onClick={() => {
            setResetDone(false);
            setConfirmReset(true);
          }}
        >
          {t('switch.reset')}
        </button>
      )}
      <span role="status" className="vh">
        {resetDone ? t('switch.reset.done') : ''}
      </span>
    </div>
  );
}

function Shell() {
  const { t, href, locale } = useI18n();
  const { pathname } = useLocation();
  useApplyUi();
  // page_view: только шаблон маршрута и язык (routePattern убирает query, fragment и id ссылки).
  useEffect(() => {
    track('page_view', { lang: locale });
  }, [pathname, locale]);
  const link = (path: string, key: MessageKey) => (
    <li key={path}>
      <NavLink to={href(path)} end className={({ isActive }) => (isActive ? 'on' : undefined)}>
        {t(key)}
      </NavLink>
    </li>
  );
  return (
    <div className="wrap">
      <a className="skip" href="#main">
        {t('app.skip')}
      </a>
      <header className="top card">
        <div className="brand">
          <span className="logo" aria-hidden="true" />
          <span>
            <b>{t('app.title')}</b>
            <small>{t('app.tagline')}</small>
          </span>
        </div>
        <nav aria-label={t('nav.modes')}>
          <ul className="modes">{MODES.map(([p, k]) => link(p, k))}</ul>
        </nav>
        <nav aria-label={t('nav.tools')}>
          <ul className="pages">{PAGES.map(([p, k]) => link(p, k))}</ul>
        </nav>
        <Switches />
      </header>
      <main id="main" tabIndex={-1}>
        <Outlet />
        <PageGuide />
      </main>
      <footer className="foot">
        <nav aria-label={t('nav.info')}>
          <ul>{FOOTER.map(([p, k]) => link(p, k))}</ul>
        </nav>
        <p>{t('app.footer')}</p>
      </footer>
    </div>
  );
}

export function Layout() {
  return (
    <AppStateProvider>
      <ClipboardProvider>
        <Shell />
      </ClipboardProvider>
    </AppStateProvider>
  );
}
