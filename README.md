# Генератор паролей — веб-сервис «Пульт»

Веб-сервис для генерации паролей, парольных фраз, PIN и паролей по шаблонам. **Генерация выполняется только
в браузере** (`crypto.getRandomValues` + rejection sampling); открытые пароли на сервер не отправляются.

Состояние: идёт разработка по плану [`ПЛАН.md`](ПЛАН.md) (этапы Э0–Э10, один полный запуск).
Спецификация — [`ТЗ.md`](ТЗ.md), исходный чеклист — [`CHECKLIST.md`](CHECKLIST.md), выбранный дизайн «Пульт» — [`design/`](design/).

## Структура

```
packages/generator-core/  TS-ядро: CSPRNG, наборы символов, пароль, PIN, фразы, точная энтропия (без DOM)
frontend/                 React SPA на Vite + TypeScript
backend/                  Django + DRF + PostgreSQL (справочник правил сайтов, одноразовые ссылки, health)
docs/                     ADR (docs/adr), спецификации, инвентаризация данных, runbook
deploy/                   прод-шаблоны: Caddy, compose, Dockerfile, бэкапы, env-шаблоны (без секретов)
legacy/                   старое Tkinter-приложение — не развивается
```

## Быстрый старт (разработка)

Требования: Node.js (версия в `.nvmrc`), npm, Python (версия в `.python-version`), [uv](https://docs.astral.sh/uv/), Docker (для стенда).

```bash
npm ci                      # JS-зависимости всех рабочих областей
npm run lint                # ESLint + проверка формулировок + проверка дерева
npm run typecheck           # tsc --strict
npm test                    # юнит-тесты (Vitest)
npm run dev -w frontend     # dev-сервер фронта
npm run build -w frontend && npm run e2e -w frontend   # E2E: Playwright + axe + сетевой инвариант (PW_CHANNEL=chrome — системный Chrome)

cd backend && uv sync && uv run pytest     # тесты Django (нужен PostgreSQL или DATABASE_URL)
docker compose up --build                  # стенд: PostgreSQL + Django + фронт за одним origin
```

## Безопасность

См. [`SECURITY.md`](SECURITY.md): что сервис никогда не делает, модель угроз, как сообщить об уязвимости.
Пароли из удалённого `password_history.json` и из истории git считаются скомпрометированными.

## Лицензия

[MIT](LICENSE) © 2026 Popravkin Danil. Сторонние компоненты и данные — [`THIRD_PARTY_LICENSES.md`](THIRD_PARTY_LICENSES.md).
