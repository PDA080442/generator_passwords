import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider, createBrowserRouter } from 'react-router';
import { routes } from './routes';
import './theme/tokens.css';
import { applyInitialTheme } from './theme/theme';

applyInitialTheme(document.documentElement, window.matchMedia?.('(prefers-color-scheme: dark)'));

const root = document.getElementById('root');
if (root) {
  createRoot(root).render(
    <StrictMode>
      <RouterProvider router={createBrowserRouter(routes)} />
    </StrictMode>,
  );
}
