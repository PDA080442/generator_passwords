import { render } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router';
import { ClipboardProvider } from '../src/app/clipboard';
import { DEFAULTS, type Settings } from '../src/app/settings';
import { AppStateProvider } from '../src/app/state';

export function withUi(patch: Partial<Settings['ui']>): Settings {
  return { ...DEFAULTS, ui: { ...DEFAULTS.ui, ...patch } };
}

/** Рендер компонента внутри роутера и провайдеров приложения (без localStorage по умолчанию). */
export function renderApp(ui: ReactNode, opts: { path?: string; settings?: Settings } = {}) {
  return render(
    <MemoryRouter initialEntries={[opts.path ?? '/']}>
      <AppStateProvider initial={opts.settings ?? DEFAULTS}>
        <ClipboardProvider>{ui}</ClipboardProvider>
      </AppStateProvider>
    </MemoryRouter>,
  );
}

export interface FakeClipboard {
  content: string;
  writeText: (v: string) => Promise<void>;
  readText?: () => Promise<string>;
  writes: string[];
}

export function installClipboard(
  mode: 'ok' | 'deny-read' | 'no-read' | 'deny-write' = 'ok',
): FakeClipboard {
  const cb: FakeClipboard = {
    content: '',
    writes: [],
    writeText: async (v: string) => {
      if (mode === 'deny-write') throw new Error('denied');
      cb.writes.push(v);
      cb.content = v;
    },
  };
  if (mode === 'ok') cb.readText = async () => cb.content;
  if (mode === 'deny-read')
    cb.readText = async () => {
      throw new Error('denied');
    };
  Object.defineProperty(navigator, 'clipboard', { value: cb, configurable: true });
  return cb;
}
