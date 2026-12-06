import { StrictMode, useEffect, type ReactNode } from 'react';
import { createRoot, hydrateRoot } from 'react-dom/client';
import { RouterProvider, createBrowserRouter } from 'react-router';
import '@fontsource/tektur/cyrillic-500.css';
import '@fontsource/tektur/cyrillic-700.css';
import '@fontsource/tektur/latin-500.css';
import '@fontsource/tektur/latin-700.css';
import '@fontsource/onest/cyrillic-400.css';
import '@fontsource/onest/cyrillic-600.css';
import '@fontsource/onest/latin-400.css';
import '@fontsource/onest/latin-600.css';
import '@fontsource/jetbrains-mono/cyrillic-500.css';
import '@fontsource/jetbrains-mono/latin-500.css';
import { preloadRoute, routes } from './routes';
import './theme/tokens.css';
import './theme/app.css';

const root = document.getElementById('root');
if (root) {
  const app = (
    <StrictMode>
      <RouterProvider router={createBrowserRouter(routes)} />
      <HydratedMark />
    </StrictMode>
  );
  // Пререндеренная страница (ФТ-25.1) гидратируется; оболочка `/s/:id` и dev-сервер — обычный рендер.
  if (root.hasChildNodes()) {
    // Сначала чанк текущей страницы, затем гидратация — без подмены HTML на fallback (CLS).
    void preloadRoute(window.location.pathname)
      .catch(() => undefined)
      .then(() => hydrate(root, app));
  } else {
    createRoot(root).render(app);
  }
}

function hydrate(root: HTMLElement, app: ReactNode) {
  hydrateRoot(root, app, {
    // Расхождение (например, сохранённые настройки или ссылка #s=) React чинит клиентским
    // рендером; это не ошибка страницы. Текст ошибки не выводим — только код (ИНВ-04).
    onRecoverableError: () => {
      document.documentElement.dataset.hydrationRecovered = '1';
    },
  });
}

/** `html[data-hydrated]` — страница интерактивна (для e2e и ручного QA; данных не несёт). */
function HydratedMark() {
  useEffect(() => {
    document.documentElement.dataset.hydrated = '1';
  }, []);
  return null;
}
