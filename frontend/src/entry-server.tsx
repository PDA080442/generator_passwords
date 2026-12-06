/**
 * Пререндер при сборке (ФТ-25.1, ADR-004/ADR-031): React-дерево маршрута → статический HTML.
 * Запускается только из scripts/prerender.mjs, в браузер не попадает. Генерация паролей при
 * пререндере запрещена (ИНВ-16): `crypto.getRandomValues` подменяется функцией, которая бросает
 * исключение, — любая попытка сгенерировать значение валит сборку.
 */
import { StrictMode } from 'react';
import { renderToString } from 'react-dom/server';
import { prerender } from 'react-dom/static';
import { StaticRouterProvider, createStaticHandler, createStaticRouter } from 'react-router';
import { routes } from './routes';

export { ROUTE_TABLE } from './routes';
export { translate } from './i18n';
export { pageTitle } from './seo';

export class PrerenderRandomnessError extends Error {}

async function streamToString(stream: ReadableStream<Uint8Array>): Promise<string> {
  const reader = stream.getReader();
  const dec = new TextDecoder();
  let out = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    out += dec.decode(value, { stream: true });
  }
  return out + dec.decode();
}

/** HTML содержимого `#root` для пути `url` (путь без домена, например `/en/pin`). */
export async function renderRoute(url: string): Promise<string> {
  const handler = createStaticHandler(routes);
  const context = await handler.query(new Request(`http://prerender.local${url}`));
  if (context instanceof Response) throw new Error(`prerender: redirect for ${url}`);
  const router = createStaticRouter(handler.dataRoutes, context);
  const cryptoObj = globalThis.crypto;
  const original = cryptoObj.getRandomValues.bind(cryptoObj);
  let attempts = 0;
  cryptoObj.getRandomValues = (() => {
    attempts++;
    throw new PrerenderRandomnessError(`ИНВ-16: генерация при пререндере (${url})`);
  }) as typeof cryptoObj.getRandomValues;
  try {
    const tree = (
      <StrictMode>
        <StaticRouterProvider router={router} context={context} hydrate={false} />
      </StrictMode>
    );
    // 1-й проход дожидается ленивых чанков страниц (React.lazy), 2-й рендерит уже без приостановок:
    // HTML идёт по порядку, без inline-скриптов React для подстановки границ Suspense (строгая CSP).
    const { prelude } = await prerender(tree, {
      onError(err) {
        throw err;
      },
    });
    await streamToString(prelude);
    const html = renderToString(tree);
    if (/<script\b/i.test(html)) throw new Error(`prerender: inline <script> в HTML (${url})`);
    // Ошибку могли перехватить внутри приложения (например, показать «что-то пошло не так») —
    // поэтому считаем попытки отдельно.
    if (attempts > 0)
      throw new PrerenderRandomnessError(`ИНВ-16: генерация при пререндере (${url})`);
    return html;
  } finally {
    cryptoObj.getRandomValues = original;
  }
}
