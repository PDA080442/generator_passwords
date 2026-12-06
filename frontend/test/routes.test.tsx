import { render, screen } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { localeFromPath } from '../src/i18n';
import { ROUTE_TABLE, routes } from '../src/routes';

function renderAt(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(<RouterProvider router={router} />);
}

describe('route table (ТЗ §5.1)', () => {
  it('contains all specified routes', () => {
    expect(ROUTE_TABLE.map((r) => r.path)).toEqual([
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
    ]);
    expect(ROUTE_TABLE.find((r) => r.path === '/s/:id')?.indexable).toBe(false);
  });

  it('renders RU page by default', async () => {
    renderAt('/pin');
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent('PIN-код');
  });

  it('renders EN page under /en prefix', async () => {
    renderAt('/en/passphrase');
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent('Passphrases');
  });

  it('marks one-time link page as noindex', async () => {
    renderAt('/s/abc');
    await screen.findByRole('heading', { level: 1 });
    expect(document.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe('noindex');
  });

  it('shows 404 for unknown route', async () => {
    renderAt('/nope');
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent(
      'Страница не найдена',
    );
  });

  it('detects locale from path', () => {
    expect(localeFromPath('/')).toBe('ru');
    expect(localeFromPath('/en')).toBe('en');
    expect(localeFromPath('/en/pin')).toBe('en');
    expect(localeFromPath('/english')).toBe('ru');
  });
});
