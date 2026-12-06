import { lazy, Suspense, type ComponentType, type LazyExoticComponent } from 'react';
import type { RouteObject } from 'react-router';
import type { MessageKey } from './i18n';
import { Layout } from './Layout';
import { NotFound } from './pages/NotFound';

/** Каждая страница — отдельный ленивый чанк (НФТ-ПР-04). */
const P = {
  password: lazy(() => import('./pages/PasswordPage')),
  passphrase: lazy(() => import('./pages/PassphrasePage')),
  pin: lazy(() => import('./pages/PinPage')),
  template: lazy(() => import('./pages/TemplatePage')),
  check: lazy(() => import('./pages/CheckPage')),
  wifi: lazy(() => import('./pages/WifiPage')),
  share: lazy(() => import('./pages/SharePage')),
  open: lazy(() => import('./pages/OpenLinkPage')),
  siteRules: lazy(() => import('./pages/SiteRulesPage')),
  info: lazy(() => import('./pages/InfoPage')),
};

export interface RouteSpec {
  /** Путь без языкового префикса. */
  path: string;
  titleKey: MessageKey;
  /** Индексируется поисковиками (ТЗ §5.1). */
  indexable: boolean;
  page: LazyExoticComponent<ComponentType>;
}

/** Таблица маршрутов ТЗ §5.1. EN-версия получает префикс `/en`. */
export const ROUTE_TABLE: readonly RouteSpec[] = [
  { path: '/', titleKey: 'page.home', indexable: true, page: P.password },
  { path: '/passphrase', titleKey: 'page.passphrase', indexable: true, page: P.passphrase },
  { path: '/pin', titleKey: 'page.pin', indexable: true, page: P.pin },
  { path: '/template', titleKey: 'page.template', indexable: true, page: P.template },
  { path: '/check', titleKey: 'page.check', indexable: true, page: P.check },
  { path: '/wifi', titleKey: 'page.wifi', indexable: true, page: P.wifi },
  { path: '/share', titleKey: 'page.share', indexable: true, page: P.share },
  { path: '/s/:id', titleKey: 'page.secureLinkOpen', indexable: false, page: P.open },
  { path: '/site-rules', titleKey: 'page.siteRules', indexable: true, page: P.siteRules },
  { path: '/how-it-works', titleKey: 'page.howItWorks', indexable: true, page: P.info },
  { path: '/dictionaries', titleKey: 'page.dictionaries', indexable: true, page: P.info },
  { path: '/privacy', titleKey: 'page.privacy', indexable: true, page: P.info },
  { path: '/licenses', titleKey: 'page.licenses', indexable: true, page: P.info },
];

function withPrefix(prefix: string, path: string): string {
  if (!prefix) return path;
  return path === '/' ? `${prefix}/` : `${prefix}${path}`;
}

function children(prefix: string): RouteObject[] {
  return ROUTE_TABLE.map((r) => ({
    path: withPrefix(prefix, r.path),
    element: (
      <Suspense fallback={null}>
        <r.page />
      </Suspense>
    ),
  }));
}

export const routes: RouteObject[] = [
  {
    element: <Layout />,
    children: [...children(''), ...children('/en'), { path: '*', element: <NotFound /> }],
  },
];
