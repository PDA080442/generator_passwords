# deploy/

Шаблоны конфигураций без секретов. Хостинг и домен — открытый вопрос О-01 (Э8).

- `Caddyfile.dev` — обратный прокси dev-стенда (`docker compose up`), один origin `http://localhost:8080`.
- `Caddyfile.prod.template` — эскиз продакшн-заголовков: CSP (`connect-src` — только `'self'` и Pwned Passwords), HSTS, `Referrer-Policy: no-referrer`; логи без query.
- `env.example` — переменные окружения backend.
