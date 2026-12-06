# ADR-034. Веб-сервер staging/prod: Caddy, заголовки, CSP, журналы, rate limit, админка

- Статус: **Предложено, ждёт решения владельца** (домен — О-01; IP в журналах — О-14)
- Этап: Э8 (Э8.3, Э8.4)
- Дата: 2026-12-06

## Контекст

ДЕП-10…12, ДЕП-17, НФТ-БЕЗ-02…06/09, ИНВ-14, ТЗ §16.3. В Э7 был черновой прод-шаблон Caddy
(ADR-031); нужен готовый к выкатке конфиг без привязки к провайдеру.

## Решение (предложение)

1. **Caddy 2.11** с плагином `github.com/mholt/caddy-ratelimit` (закреплён коммитом
   `5625512f24f6f59d6f64fb3aafe5eecff0b286db`), собирается в образ `deploy/docker/web.Dockerfile`
   вместе с пререндером и статикой админки. Один шаблон `deploy/Caddyfile.prod.template`; различия
   окружений — `deploy/caddy/{prod,staging}.caddy`. Админ-API Caddy выключен.
2. **TLS** — автоматический ACME Caddy; HSTS `max-age=31536000; includeSubDomains`; `preload` — только
   после проверки домена и поддоменов (runbook «HSTS»).
3. **Заголовки** (сниппет `security_headers`, в т. ч. на страницах ошибок): CSP без `unsafe-*`,
   `connect-src 'self' https://api.pwnedpasswords.com` (аналитика — путь своего origin, ADR-032),
   `report-uri /api/v1/csp-report/`; `Referrer-Policy: no-referrer`, `nosniff`, `X-Frame-Options: DENY`,
   COOP/CORP `same-origin`, `Permissions-Policy` (camera, microphone, geolocation, payment, usb — `()`);
   заголовок `Server` убирается.
4. **CSP сначала Report-Only** — имя заголовка задаётся `GP_CSP_HEADER`: на первом выкате staging —
   `Content-Security-Policy-Report-Only`, после недели без отчётов — `Content-Security-Policy`; prod —
   только принудительная (проверяет `deploy/check_env.py`).
5. **Маршруты** — явный список файлов пререндера, без SPA-fallback; остальное — HTTP 404 со страницей
   RU/EN и `noindex`. `/s/*`, `/en/s/*`, `/api/v1/secure-links/*` — `no-store`, `noindex, nofollow`;
   `/assets/*` — `immutable`; HTML — `no-cache`.
6. **Access-лог** — JSON в файл, ротация 50 МиБ, хранение **14 дней** (в диапазоне ДЕП-12 7–30); из
   записи удаляются query, заголовки запроса и ответа, порт клиента и TLS-детали; **IP обрезается до
   /24 (IPv4) и /48 (IPv6)**. Это предложение до юридической оценки (О-14): при решении «IP не
   хранить» фильтр меняется на `delete`. Gunicorn пишет только метод, путь без query, статус и время.
7. **Rate limit на веб-сервере** поверх лимитов Django (ADR-019): POST создания ссылок —
   `GP_RL_LINKS_PER_MIN` (30/мин на IP), весь `/api/*` — `GP_RL_API_PER_MIN` (600/мин); счётчики только
   в памяти.
8. **Админка** — секретный путь `DJANGO_ADMIN_PATH` + `ADMIN_ALLOW_CIDRS` (VPN/офис); остальным —
   обычная 404. Пустой список закрывает админку для всех (fail closed). 2FA — отдельное решение
   (зависимость `django-otp` или аналог; не добавлена до решения владельца, ЛИЦ-09).
9. **Staging** — basic auth (bcrypt-хеш) и `X-Robots-Tag: noindex, nofollow` на всём.
10. **Аналитика** — блок прокси закомментирован до О-04.

## Проверка

`backend/tests/test_deploy.py`: инварианты шаблона, `caddy adapt/validate` для prod и staging
(`GP_CADDY_BIN`). Вручную на живом домене — securityheaders.com/Observatory (DoD Э8, после О-01).
