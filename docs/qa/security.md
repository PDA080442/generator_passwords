# Безопасность (Э9.4; ТСТ-12; НФТ-БЕЗ-10…12)

Всё ниже выполнено **локально на box** 2026-12-06 (Красноярск, UTC+7). Стенда и домена нет (О-01),
поэтому securityheaders.com / Mozilla Observatory по публичному адресу **не запускались**.

## Заголовки (НФТ-БЕЗ-10, ИНВ-14) — локальный аналог Observatory
`scripts/check-headers.mjs <base> [--hsts]` (`npm run check:headers -- <base>`): 10 маршрутов (`/`,
`/en/`, `/check`, `/how-it-works`, `/s/…`, `/en/s/…`, 404, `/api/v1/health/`, `/api/v1/secure-links/…/meta/`,
хешированный JS-чанк). Проверяет: CSP (`default/script/style-src 'self'`, `frame-ancestors/object-src/
base-uri 'none'`, `connect-src` только `'self'` и Pwned Passwords, без `unsafe-*`/`*`), `nosniff`,
`Referrer-Policy: no-referrer`, `X-Frame-Options: DENY`, COOP/CORP `same-origin`, Permissions-Policy,
HSTS ≥ 1 год (с `--hsts`), отсутствие `Server` с версией, `X-Powered-By`, `Set-Cookie`; Cache-Control
(`no-store` для `/s/*` и API ссылок, `immutable` для `/assets`, `no-cache` для HTML), `noindex`.

| Цель | Результат |
|---|---|
| `serve-dist` + Django (превью E2E) | 10/10 ✔ (после исправления: ответы `/api` через прокси шли без CSP/CORP/Permissions-Policy и с `Server: WSGIServer/… CPython/…`) |
| **Прод-шаблон Caddy** (`deploy/Caddyfile.prod.template`, caddy + caddy-ratelimit, `GP_ENV=prod`, http://localhost) — `deploy/tests/caddy-headers-local.sh` | 10/10 ✔ c `--hsts`; access.log без query и заголовков (запрос `?probe=…` не попал в журнал) |
| Стенд/прод по HTTPS, securityheaders.com, Observatory | **не выполнено** — нужен О-01; команда: `node scripts/check-headers.mjs https://<стенд>` (+ `PW_HTTP_USER/PASSWORD` для basic auth стенда) |

## Зависимости (НФТ-БЕЗ-12)
| Проверка | Результат |
|---|---|
| `npm audit` (все, включая dev; 936 строк дерева) | 0 уязвимостей |
| `npm audit --omit=dev` | 0 уязвимостей |
| `pip-audit` 2.10.1 по `uv export --frozen` (133 пакета, включая dev) | No known vulnerabilities |

## Секреты в репозитории (НФТ-БЕЗ-11, ИНВ-15)
- gitleaks 8.30.1: `gitleaks git` — 23 коммита, **утечек нет**; `gitleaks dir .` — утечек нет.
- `npm run lint:tree` (ИНВ-15): нет `password_history.json`, `__pycache__`, `.env`.
- Push protection / secret scanning GitHub — настройка репозитория, **проверить владельцу** в
  Settings → Code security (из box не меняется).

## Django `check --deploy`
`DJANGO_ENV=prod`, случайный `DJANGO_SECRET_KEY`, `DJANGO_ALLOWED_HOSTS=example.invalid`:
одно предупреждение — `security.W021` (нет `SECURE_HSTS_PRELOAD`). Это намеренно: preload только после
проверки домена и поддоменов (О-01, runbook «HSTS», `deploy/env/backend.env.example`). С
`DJANGO_HSTS_PRELOAD=1` предупреждений нет (тест `test_check_deploy_on_staging_config`).

## Журналы (ПР-22.3, ИНВ-02)
- `backend/tests/test_log_leakage.py`: все логгеры на DEBUG, сырые записи (строже прода, до фильтра
  `RedactingFilter`) — создание, meta, open, повторное open (410), неверные тела (alg, лишнее поле,
  неверный base64, слишком большое, битый JSON), несуществующая ссылка. Маркеры шифртекста, IV и
  значений полей в журнал **не попали**.
- Caddy: access.log без query/заголовков, IP обрезан (`caddy-headers-local.sh`, тест шаблона).
- PostgreSQL: `log_statement=none` (ADR-036).
- Логи **стенда** (nginx/Caddy/Django в реальной эксплуатации) — ожидает О-01.

## CSP-негатив (ПР-15.6)
`frontend/e2e/invariants.spec.ts`: fetch, `<script>`, `<img>`, `@font-face`, `<iframe>` на сторонний хост
блокируются (события `securitypolicyviolation` для connect/script/img/font/frame), запрос в сеть не
уходит — Chromium, Firefox, WebKit.
