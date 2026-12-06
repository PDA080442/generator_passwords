# deploy/

Шаблоны конфигураций без секретов. Хостинг и домен — открытый вопрос О-01 (Э8).

- `Caddyfile.dev` — обратный прокси dev-стенда (`docker compose up`), один origin `http://localhost:8080`.
- `Caddyfile.prod.template` — эскиз продакшн-конфига: CSP (`connect-src` — только `'self'` и Pwned Passwords), HSTS, `Referrer-Policy: no-referrer`; логи без query; пререндеренный фронт с явным списком маршрутов, HTTP 404 (`404.html` / `en/404.html`) и оболочкой `/s/*`, `/en/s/*` с `X-Robots-Tag: noindex` (ADR-031); закомментированный прокси аналитики `/stats/api/event` (ADR-032). Проверен `caddy validate` 2.10.
- `env.example` — переменные окружения backend.

## Переменные сборки фронтенда

Задаются при `npm run build -w frontend` (в бандл попадают только `VITE_*`; секретов среди них нет).

| Переменная | Назначение | По умолчанию |
|---|---|---|
| `GP_SITE_URL` | Origin сайта для canonical, hreflang, OG, sitemap, robots (О-01) | `https://example.invalid` + предупреждение |
| `GP_REQUIRE_SITE_URL=1` | Падать, если `GP_SITE_URL` не задан (продакшн) | выкл. |
| `VITE_ANALYTICS_ENDPOINT` | Путь приёмника аналитики на своём origin, например `/stats/api/event` | не задан → аналитика выключена |
| `VITE_ANALYTICS_DOMAIN` | Имя сайта в инструменте аналитики | не задан → аналитика выключена |

Caddy: `SITE_DOMAIN`, `DJANGO_ADMIN_PATH`, при включённой аналитике — `ANALYTICS_UPSTREAM`
(адрес Plausible CE, например `plausible:8000`). `npm run preview -w frontend` поднимает
`scripts/serve-dist.mjs` с теми же правилами маршрутов и CSP.
