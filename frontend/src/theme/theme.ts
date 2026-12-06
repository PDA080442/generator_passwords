export type Theme = 'light' | 'dark';
export type ThemeChoice = Theme | 'system';

/** Итоговая тема: ручной выбор или системная настройка (ФТ-23). */
export function resolveTheme(
  choice: ThemeChoice,
  media: Pick<MediaQueryList, 'matches'> | undefined,
): Theme {
  if (choice === 'light' || choice === 'dark') return choice;
  return media?.matches ? 'dark' : 'light';
}

export function applyTheme(
  root: HTMLElement,
  choice: ThemeChoice,
  media: Pick<MediaQueryList, 'matches'> | undefined,
): Theme {
  const theme = resolveTheme(choice, media);
  root.dataset.theme = theme;
  return theme;
}

/** Совместимость с Э2: тема по системной настройке. */
export function applyInitialTheme(root: HTMLElement, media: MediaQueryList | undefined): Theme {
  return applyTheme(root, 'system', media);
}
