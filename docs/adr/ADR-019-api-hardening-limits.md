# ADR-019. Жёсткость публичного API: лимиты, ошибки, логи, отчёты CSP

- Статус: **Предложено, ждёт решения владельца** (числовые лимиты); принципы — по ТЗ (ИНВ, НФТ-БЕЗ)
- Дата: 2026-12-06
- Этап: Э3

## Решение
- **Rate limit** (ПР-22.7) — DRF, по IP клиента (`NUM_PROXIES`, по умолчанию 1 = один обратный прокси),
  общий кэш (`DatabaseCache`, таблица `gp_cache`, нужна `manage.py createcachetable`; в dev/test — LocMem).
  IP в БД/логах не сохраняется — только ключ счётчика с TTL окна.

  | Scope | Лимит по умолчанию | Переменная |
  |---|---|---|
  | создание ссылки | 10/мин и 300/сутки | `DJANGO_RATE_SECURE_LINK_CREATE_BURST`, `..._DAY` |
  | `open` | 30/мин | `DJANGO_RATE_SECURE_LINK_OPEN` |
  | `meta` | 60/мин | `DJANGO_RATE_SECURE_LINK_META` |
  | правила сайтов | 600/мин | `DJANGO_RATE_SITE_RULES` |
  | CSP-отчёты | 60/мин | `DJANGO_RATE_CSP_REPORT` |
  | health | 120/мин | `DJANGO_RATE_HEALTH` |

  Ответ — 429 `application/problem+json`, `code: throttled`, заголовок `Retry-After`.
- **Защита от DoS**: тело запроса создания ≤ 8 КБ (413), шифртекст 32–4096 байт, IV ровно 12 байт,
  `DATA_UPLOAD_MAX_MEMORY_SIZE = 16 КБ`; CHECK-ограничения в БД дублируют пределы.
- **Ошибки** — RFC 9457 problem+json, только коды полей (`errors: {field: [code]}`), без эха присланных
  значений. Неизвестные поля (например `key`, `password`) отклоняются (ИНВ-12).
  Неизвестный id, неверный формат id и истёкшая ссылка дают **одинаковый** 404 `not_found_or_expired`.
- **Заголовки**: на `/api/` cookie удаляются (ДТ-15), `X-Content-Type-Options: nosniff`, `X-Robots-Tag: noindex`,
  `Cache-Control: no-store` по умолчанию; `/api/v1/secure-links/*` — всегда `no-store` + `Referrer-Policy:
  no-referrer` (ФТ-22.11).
- **Логи**: фильтр `RedactingFilter` на всех обработчиках — удаляет query/fragment из сообщений и объект
  `request` из записи (тела, заголовки, cookie не логируются).
- **CSP-отчёты** `POST /api/v1/csp-report/`: не сохраняются в БД; пишутся в лог после санации — whitelist
  ключей, URL обрезаются до `scheme://host/path`, `script-sample` и прочие поля отбрасываются. Ответ 204.
- **Админка** — по секретному пути `DJANGO_ADMIN_PATH` (на staging/prod обязателен и ≠ `admin/`), `/admin/` → 404.

## Последствия
- Значения лимитов — стартовые, уточняются по нагрузке на стенде (Э8).
- При смене схемы прокси обязательно выставить `DJANGO_NUM_PROXIES`, иначе лимит считается по IP прокси.
