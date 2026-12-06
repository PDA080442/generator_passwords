# deploy/

Переносимые артефакты staging/prod **без секретов** (Э8). Хостинг и домен не выбраны (О-01): всё
рассчитано на класс «VPS в ЦОД РФ + объектное хранилище в РФ» (ADR-014, предложение) и не привязано к
провайдеру. Порядок действий — [`docs/runbook.md`](../docs/runbook.md).

| Путь | Что | ADR |
|---|---|---|
| `Caddyfile.dev` | dev-стенд (`docker compose up` в корне), один origin `http://localhost:8080` | ДТ-16 |
| `Caddyfile.prod.template` | staging/prod: TLS, заголовки, CSP (Report-Only → принудительная), журнал без query и с обрезанным IP, rate limit, явные маршруты пререндера и HTTP 404, `/s/*` с `noindex`/`no-store`, админка за IP-allowlist, статика админки, закомментированный прокси аналитики | 031, 034 |
| `caddy/{prod,staging}.caddy` | различия окружений (staging: basic auth + `noindex`) | 034 |
| `compose.prod.yml` | Caddy → Django → PostgreSQL; внутренняя сеть БД; сервисы `migrate`, `backup`, `drill-db` | 014, 035, 036 |
| `docker/backend.Dockerfile` | Django без root и без dev-зависимостей, healthcheck, журнал gunicorn без IP | 035 |
| `docker/web.Dockerfile` | пререндер (`GP_REQUIRE_SITE_URL=1`) + статика админки + Caddy с caddy-ratelimit | 031, 033, 034 |
| `docker/backup.Dockerfile` | pg_dump/pg_restore 17, age, rclone | 015 |
| `env/*.env.example` | шаблоны `/etc/gp/<env>/*.env` с заглушками | 035 |
| `check_env.py` | проверка конфигурации перед выкаткой (значения не печатаются) | 035 |
| `postgres/roles.sql`, `10-gp-roles.sh`, `gen-tls.sh` | роли gp_owner/gp_app/gp_backup, `hostssl` + SCRAM, сертификат | 036 |
| `backup/gp-backup.sh` | дамп без данных ссылок/кэша/сессий → проверка → age → rclone → ротация | 015 |
| `backup/gp-restore.sh`, `gp-restore-host.sh` | восстановление + массовое истечение ссылок | 015 |
| `backup/gp-restore-drill.sh`, `gp-drill-host.sh` | учебное восстановление во временную БД | 015 |
| `systemd/`, `cron/gp.crontab` | purge каждые 5 мин, бэкап ежесуточно, алерт при сбое | 035 |
| `monitoring/` | внешняя проверка сайта, отправка алерта | 035 |
| `tests/backup-roundtrip.sh` | сквозная проверка ролей, бэкапа и восстановления на живом PostgreSQL | 015, 036 |
| `env.example` | переменные backend для запуска вне compose | — |

## Проверки

```sh
python3 deploy/check_env.py --examples deploy/env        # шаблоны: все ключи на месте
sudo python3 deploy/check_env.py /etc/gp/prod            # настоящая конфигурация на сервере
cd backend && DJANGO_ENV=test GP_CADDY_BIN=$(command -v caddy) uv run pytest tests/test_deploy.py
PGHOST=… PGUSER=<суперпользователь тестового кластера> deploy/tests/backup-roundtrip.sh   # age, PostgreSQL 16+
```

`caddy` для проверки должен быть собран с `github.com/mholt/caddy-ratelimit`.

## Переменные сборки фронтенда

Задаются при `npm run build -w frontend` (в бандл попадают только `VITE_*`; секретов среди них нет).

| Переменная | Назначение | По умолчанию |
|---|---|---|
| `GP_SITE_URL` | Origin сайта для canonical, hreflang, OG, sitemap, robots (О-01) | `https://example.invalid` + предупреждение |
| `GP_REQUIRE_SITE_URL=1` | Падать без настоящего публичного https-домена (включено в `docker/web.Dockerfile`) | выкл. |
| `VITE_ANALYTICS_ENDPOINT` | Путь приёмника аналитики на своём origin, например `/stats/api/event` | не задан → аналитика выключена |
| `VITE_ANALYTICS_DOMAIN` | Имя сайта в инструменте аналитики | не задан → аналитика выключена |

`npm run preview -w frontend` поднимает `scripts/serve-dist.mjs` с теми же правилами маршрутов и CSP.

## Что невозможно до решения владельца

Выбор провайдера и домена (О-01), сборка и публикация образов в реестр, развёртывание staging/prod,
выпуск сертификата, проверка заголовков на живом домене (securityheaders/Observatory), учебное
восстановление на сервере, сухой прогон runbook, аналитика (О-04), юридическая оценка и снятие
пометки «черновик» с политики (О-12, О-14).
