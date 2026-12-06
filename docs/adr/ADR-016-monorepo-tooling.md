# ADR-016. Инструменты монорепозитория и качества (Э1)

- Статус: **Принято при реализации** (ТЗ §3.4 — решения разработчика, не вопросы владельцу)
- Дата: 2026-12-06

## Решение
| Область | Выбор | Почему |
|---|---|---|
| JS-монорепозиторий | npm workspaces (`packages/generator-core`, `frontend`), один `package-lock.json` | Без дополнительных инструментов; РЕП-01 |
| Ядро | TypeScript `strict` (+ `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`), без сборки — потребляется исходниками через Vite | Меньше шагов; ядро тестируется в Node (Vitest) |
| Фронт | React 19, Vite, `react-router` (`createBrowserRouter`), каждая страница — ленивый чанк | Р-02, Р-03, НФТ-ПР-04 |
| i18n | Минимальный собственный каркас (`t(key)`, RU без префикса, EN с `/en`) | Библиотека выбирается в Э4; интерфейс сохраняется |
| Линт | ESLint 9 (flat) + typescript-eslint + react-hooks + jsx-a11y; Prettier | ESLint 9 — из-за совместимости `eslint-plugin-jsx-a11y` |
| Инварианты в линте | `Math.random` запрещён везде, в ядре также `Date.now`/`performance.now`, `localStorage`, `document`, `fetch`; `no-console`; `react/no-danger`; запрет `innerHTML` | ПР-01.1, ИНВ-03, ИНВ-04, НФТ-БЕЗ-08 |
| Свои проверки | `scripts/check-forbidden-phrases.mjs` (Приложение Б), `scripts/check-tree.mjs` (ИНВ-15), `scripts/check-dist.mjs` (нет inline-скриптов и внешних ресурсов) | ТЗ §15.2 |
| Тесты фронта | Vitest + Testing Library; Playwright с фикстурой сетевого инварианта; axe-core | ТСТ-04, ТСТ-05, ТСТ-09 |
| Python | uv (`pyproject.toml` + `uv.lock`), Ruff (lint + format), pytest-django | Быстро, lock-файл; ТЗ §8.3 |
| Бэкенд | Django + DRF + drf-spectacular, `dj-database-url`, psycopg 3, gunicorn | ТЗ §8.3 |
| CORS | Не подключается вовсе: в dev Vite проксирует `/api` на Django, на стенде — Caddy с одного origin | ДТ-16; минимальная поверхность |
| Обратный прокси | Caddy (`deploy/Caddyfile.*`) | ТЗ §8.3 допускает nginx или Caddy |
| CI | GitHub Actions: lint, typecheck, unit, django (PostgreSQL), build, e2e, deps, content, security (gitleaks) | ТЗ §15.2 |

## Не сделано в Э1 (перенесено)
- Lighthouse CI с бюджетами НФТ-ПР — в Э9, когда появятся реальные экраны.
- Защита ветки `main`, push protection, private vulnerability reporting — включает владелец в настройках GitHub.
- Пререндер (О-05) — Э7.
