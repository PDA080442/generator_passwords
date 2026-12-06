export type Theme = 'light' | 'dark';

/** Тема по системной настройке; ручной выбор и его хранение в localStorage — Э4 (ФТ-23). */
export function applyInitialTheme(root: HTMLElement, media: MediaQueryList | undefined): Theme {
  const theme: Theme = media?.matches ? 'dark' : 'light';
  root.dataset.theme = theme;
  return theme;
}
