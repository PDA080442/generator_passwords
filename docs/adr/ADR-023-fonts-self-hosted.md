# ADR-023. Шрифты «Пульт»: Tektur, Onest, JetBrains Mono — self-hosted

- Статус: **Предложено, ждёт решения владельца**
- Дата: 2026-12-06
- Этап: Э4

## Решение
- Пакеты `@fontsource/tektur`, `@fontsource/onest`, `@fontsource/jetbrains-mono` 5.x (**SIL OFL 1.1**,
  с кириллицей). Подключаются только нужные начертания и подмножества (latin + cyrillic):
  Tektur 500/700, Onest 400/600, JetBrains Mono 500.
- Файлы собираются Vite в `dist/assets` и раздаются с **своего origin** (`font-src 'self'`, ИНВ-09):
  без Google Fonts и CDN.
- Фолбэки — системные шрифты (`--tek`, `--font`, `--mono` в `theme/tokens.css`).

## Последствия
- ≈ 150–200 КБ woff2 суммарно, грузятся браузером по `unicode-range` по мере надобности.
- Тексты лицензий — `THIRD_PARTY_LICENSES.md`.
