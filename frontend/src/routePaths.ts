/** Пути таблицы маршрутов §5.1 без языкового префикса (без React — для аналитики и тестов). */
export const ROUTE_PATHS = [
  '/',
  '/passphrase',
  '/pin',
  '/template',
  '/check',
  '/wifi',
  '/share',
  '/s/:id',
  '/site-rules',
  '/how-it-works',
  '/dictionaries',
  '/privacy',
  '/licenses',
] as const;

/**
 * Маршрут для аналитики: шаблон без query, fragment и параметров (`/s/AbC…` → `/s/:id`),
 * неизвестный путь → `/404`. Языковой префикс сохраняется.
 */
export function routePattern(pathname: string): string {
  const en = pathname === '/en' || pathname.startsWith('/en/');
  const bare = (en ? pathname.slice(3) : pathname).replace(/\/+$/, '') || '/';
  let pattern: string = '/404';
  if (/^\/s\/[^/]+$/.test(bare)) pattern = '/s/:id';
  else if ((ROUTE_PATHS as readonly string[]).includes(bare) && bare !== '/s/:id') pattern = bare;
  if (!en) return pattern;
  return pattern === '/' ? '/en/' : `/en${pattern}`;
}
