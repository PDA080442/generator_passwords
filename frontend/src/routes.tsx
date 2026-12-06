import { lazy, Suspense } from 'react';
import type { RouteObject } from 'react-router';
import type { MessageKey } from './i18n';
import { Layout } from './Layout';
import { NotFound } from './pages/NotFound';

/** Каждая страница — отдельный ленивый чанк (НФТ-ПР-04). Содержимое экранов — Э4. */
const Page = lazy(() => import('./pages/Page'));

export interface RouteSpec {
  /** Путь без языкового префикса. */
  path: string;
  titleKey: MessageKey;
  /** Индексируется поисковиками (ТЗ §5.1). */
  indexable: boolean;
}

/** Таблица маршрутов ТЗ §5.1. EN-версия получает префикс `/en`. */
export const ROUTE_TABLE: readonly RouteSpec[] = [
  { path: '/', titleKey: 'page.home', indexable: true },
  { path: '/passphrase', titleKey: 'page.passphrase', indexable: true },
  { path: '/pin', titleKey: 'page.pin', indexable: true },
  { path: '/template', titleKey: 'page.template', indexable: true },
  { path: '/check', titleKey: 'page.check', indexable: true },
  { path: '/wifi', titleKey: 'page.wifi', indexable: true },
  { path: '/share', titleKey: 'page.share', indexable: true },
  { path: '/s/:id', titleKey: 'page.secureLinkOpen', indexable: false },
  { path: '/site-rules', titleKey: 'page.siteRules', indexable: true },
  { path: '/how-it-works', titleKey: 'page.howItWorks', indexable: true },
  { path: '/dictionaries', titleKey: 'page.dictionaries', indexable: true },
  { path: '/privacy', titleKey: 'page.privacy', indexable: true },
  { path: '/licenses', titleKey: 'page.licenses', indexable: true },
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
        <Page titleKey={r.titleKey} indexable={r.indexable} />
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
