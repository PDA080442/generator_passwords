import { lazy, Suspense, type ComponentType } from 'react';
import { matchPath, type RouteObject } from 'react-router';
import type { MessageKey } from './i18n';
import { Layout } from './Layout';
import { NotFound } from './pages/NotFound';

export type LazyPage = ComponentType & { preload: () => Promise<unknown> };

/**
 * Ленивая страница (НФТ-ПР-04), которая после `preload()` рендерится синхронно. Пререндеренная
 * страница гидратируется только после загрузки своего чанка (main.tsx): иначе граница Suspense
 * ещё «обезвожена», получает обновление контекста и React заменяет HTML пустым fallback —
 * содержимое исчезает и появляется снова (CLS ≈ 0,6 в Lighthouse, Э9).
 */
function lazyPage(load: () => Promise<{ default: ComponentType }>): LazyPage {
  let loaded: ComponentType | undefined;
  let pending: Promise<unknown> | undefined;
  const preload = () =>
    (pending ??= load().then((m) => {
      loaded = m.default;
      return m;
    }));
  const Lazy = lazy(() => preload() as Promise<{ default: ComponentType }>);
  function Page() {
    const Loaded = loaded;
    return Loaded ? <Loaded /> : <Lazy />;
  }
  return Object.assign(Page, { preload });
}

const P = {
  password: lazyPage(() => import('./pages/PasswordPage')),
  // Словарь грузится параллельно с чанком страницы, а не после гидратации (LCP фразы, Э9).
  passphrase: lazyPage(() =>
    Promise.all([
      import('./pages/PassphrasePage'),
      import('./lib/engine').then((m) => m.loadWordlist('en')).catch(() => undefined),
    ]).then(([page]) => page),
  ),
  pin: lazyPage(() => import('./pages/PinPage')),
  template: lazyPage(() => import('./pages/TemplatePage')),
  check: lazyPage(() => import('./pages/CheckPage')),
  wifi: lazyPage(() => import('./pages/WifiPage')),
  share: lazyPage(() => import('./pages/SharePage')),
  open: lazyPage(() => import('./pages/OpenLinkPage')),
  siteRules: lazyPage(() => import('./pages/SiteRulesPage')),
  info: lazyPage(() => import('./pages/InfoPage')),
};

export interface RouteSpec {
  /** Путь без языкового префикса. */
  path: string;
  titleKey: MessageKey;
  /** Индексируется поисковиками (ТЗ §5.1). */
  indexable: boolean;
  page: LazyPage;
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

/** Загрузить чанк страницы для адреса (до гидратации); неизвестный адрес — ничего. */
export function preloadRoute(pathname: string): Promise<unknown> {
  const bare = pathname.replace(/^\/en(?=\/|$)/, '') || '/';
  const spec = ROUTE_TABLE.find((r) => matchPath({ path: r.path, end: true }, bare));
  return spec ? spec.page.preload() : Promise.resolve();
}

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
