/** Канонические пути страницы для обоих языков (ФТ-25.3): RU без префикса, EN — `/en`. */
export function canonicalPaths(pathname: string): { ru: string; en: string } {
  const en = pathname === '/en' || pathname.startsWith('/en/');
  const bare = (en ? pathname.slice(3) : pathname).replace(/\/+$/, '') || '/';
  return { ru: bare, en: bare === '/' ? '/en/' : `/en${bare}` };
}

/** `<title>` страницы: «Страница — Сайт»; у главной (имя страницы = имя сайта) — «Сайт — слоган». */
export function pageTitle(page: string, site: string, tagline: string): string {
  return page === site ? `${site} — ${tagline}` : `${page} — ${site}`;
}
