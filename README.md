# Генератор паролей — веб-сервис «Пульт»

Веб-сервис для генерации паролей, парольных фраз, PIN и паролей по шаблонам. **Генерация выполняется только
в браузере** (`crypto.getRandomValues` + rejection sampling); открытые пароли на сервер не отправляются.

Состояние: идёт разработка по плану [`ПЛАН.md`](ПЛАН.md) (этапы Э0–Э10, один полный запуск).
Спецификация — [`ТЗ.md`](ТЗ.md), исходный чеклист — [`CHECKLIST.md`](CHECKLIST.md), выбранный дизайн «Пульт» —
[`design/`](design/).

Как поднять проект у себя на машине — в разделе [«Как запустить локально»](#как-запустить-локально).

## Как запустить локально

Ниже — команды, которые реально есть в репозитории. Django **не читает** файл `.env` сам: переменные
нужно экспортировать в оболочке (или подключить файл через `set -a; source …; set +a`).

Два способа работы:

- **(а)** Docker Compose: Caddy + Django + Vite + PostgreSQL за одним origin `http://localhost:8080`.
- **(б)** Без Docker: свой PostgreSQL, Django на `:8000`, Vite на `:5173` (прокси `/api` на Django — тоже
  один origin).

Аналитика **выключена по умолчанию** (не заданы `VITE_ANALYTICS_ENDPOINT` и `VITE_ANALYTICS_DOMAIN`).
Включать её для разработки не нужно. `GP_SITE_URL` нужен только для прод-сборки (canonical, sitemap,
OG) и для выката; **для `npm run dev` и локального Django он не требуется**. Если собрать фронт без
него, пререндер предупредит и подставит `https://example.invalid`.

### Что установить

| Инструмент | Версия в репозитории | Зачем |
|---|---|---|
| Node.js + npm | **24** (файл [`.nvmrc`](.nvmrc); в `package.json` указано `>=22`) | фронт, тесты, линтер |
| Python | **3.13** (файлы [`.python-version`](.python-version) и [`backend/.python-version`](backend/.python-version); в `backend/pyproject.toml` — `>=3.12`) | Django |
| [uv](https://docs.astral.sh/uv/) | текущий стабильный | зависимости и запуск Python |
| PostgreSQL | **17** (как в `docker-compose.yml`: образ `postgres:17-alpine`) | база Django |
| Docker Desktop / Docker Engine + плагин Compose | для способа (а) | весь стенд одной командой |

#### macOS (Homebrew)

```bash
# Node 24: удобнее через nvm, чтобы подхватывался .nvmrc
brew install nvm
# дальше — инструкция установщика nvm (добавить его в ~/.zprofile), затем:
nvm install        # читает .nvmrc → Node 24
nvm use

# или пакет Homebrew (тогда версию нужно держать 24 самостоятельно):
# brew install node@24
# echo 'export PATH="$(brew --prefix node@24)/bin:$PATH"' >> ~/.zprofile

brew install uv
# Python 3.13 поставит сам uv при `uv sync` (`uv python install 3.13`),
# либо: brew install python@3.13
```

PostgreSQL 17, если идёте по способу (б):

```bash
brew install postgresql@17
brew services start postgresql@17
echo 'export PATH="$(brew --prefix postgresql@17)/bin:$PATH"' >> ~/.zprofile
source ~/.zprofile
```

Для способа (а) установите [Docker Desktop for Mac](https://www.docker.com/products/docker-desktop/).

#### Linux

- Node 24: [nvm](https://github.com/nvm-sh/nvm) и `nvm install` в корне клона (подхватит `.nvmrc`).
- uv: `curl -LsSf https://astral.sh/uv/install.sh | sh` (или пакет дистрибутива).
- PostgreSQL 17: пакеты дистрибутива (на Debian/Ubuntu удобен репозиторий PGDG) либо только Docker.
- Docker Engine и плагин `compose`, если нужен способ (а).

Нативные пакеты Windows в репозитории не проверялись. Если вы на Windows, работайте **в WSL 2** по
инструкции для Linux и клонируйте репозиторий в файловую систему Linux (не в `/mnt/c`).

### Клонирование и зависимости

```bash
git clone https://github.com/PDA080442/generator_passwords.git
cd generator_passwords
nvm use                    # Node 24

npm ci                     # предпочтительно: по package-lock.json
# либо: npm install        # тоже ставит рабочие области frontend и @gp/generator-core

cd backend
uv sync                    # создаёт backend/.venv по uv.lock и backend/.python-version (3.13)
cd ..
```

### Переменные окружения

Для **локальной** работы Django смотрите [`backend/.env.example`](backend/.env.example) — не файлы
в `deploy/env/` (это шаблоны стенда и прода).

| Переменная | Локально | Пояснение |
|---|---|---|
| `DJANGO_ENV` | **обязательно `dev`** (для тестов — `test`) | Без неё Django считает окружение `prod` и требует секрет, `DATABASE_URL` и нестандартный путь админки. |
| `DATABASE_URL` | `postgres://gp:gp@localhost:5432/gp` | В `dev`/`test` это же значение — умолчание в `backend/config/settings.py`. Другой порт или пользователь — задайте явно. |
| `DJANGO_SECRET_KEY` | можно не задавать | В `dev`/`test` подставится заведомо небезопасный ключ (в коде). На стенде/проде ключ обязателен. |
| `DJANGO_ALLOWED_HOSTS` | по умолчанию `localhost,127.0.0.1` | В `dev` можно не задавать. |
| `DJANGO_ADMIN_PATH` | по умолчанию `gp-admin` | В `dev`/`test` можно не задавать. Путь `admin` запрещён. |
| `DJANGO_DEBUG` | по умолчанию `1` в `dev` | `DEBUG` возможен только при `DJANGO_ENV=dev`. |
| `DJANGO_CACHE` | по умолчанию `locmem` в `dev` | Таблица кэша (`createcachetable`) нужна только при `DJANGO_CACHE=db`. |
| `VITE_API_PROXY` | по умолчанию `http://127.0.0.1:8000` | Куда Vite проксирует `/api`. В Compose задаётся `http://backend:8000`. |
| `GP_SITE_URL` | **не нужен** | Только прод-сборка и выкат. |
| `VITE_ANALYTICS_*` | не задавать | Пока не заданы — аналитика выключена. |

Подключить пример так (из корня репозитория):

```bash
cp backend/.env.example backend/.env   # файл в git не попадёт
# при необходимости поправьте DATABASE_URL, затем в каждой оболочке, где запускаете Django:
set -a && source backend/.env && set +a
export DJANGO_ENV=dev                  # в примере уже есть; проверьте, что он экспортирован
```

### (а) Весь стенд: Docker Compose

Из **корня** репозитория (отдельный `.env` не нужен: всё задано в `docker-compose.yml`):

```bash
docker compose up --build
```

Первый запуск фронта внутри контейнера делает `npm ci` и может занять несколько минут. Когда Caddy
поднимется, откройте:

- приложение: <http://localhost:8080>
- API (тот же origin): <http://localhost:8080/api/v1/health/> — ответ `{"status":"ok"}`
- админка: <http://localhost:8080/gp-admin/> (после суперпользователя, см. ниже)

Caddy из [`deploy/Caddyfile.dev`](deploy/Caddyfile.dev) отдаёт `/api/*` и `/gp-admin/*` в Django, остальное —
в Vite. CORS не нужен.

Суперпользователь админки:

```bash
docker compose exec backend python manage.py createsuperuser
```

Остановка: `Ctrl+C` в терминале Compose или `docker compose down`. Том `pgdata` сохраняется.
`docker compose down -v` удалит и базу.

### (б) Без Docker: свой PostgreSQL, Django и Vite

#### База

После установки PostgreSQL 17 создайте пользователя и базу, которые совпадают с умолчанием
`DATABASE_URL` (`gp` / пароль `gp` / база `gp` / порт `5432`):

```bash
# macOS (Homebrew): вы уже суперпользователь от своего логина
psql postgres <<'SQL'
CREATE USER gp WITH PASSWORD 'gp';
CREATE DATABASE gp OWNER gp;
SQL

# Debian/Ubuntu и WSL:
# sudo -u postgres psql -c "CREATE USER gp WITH PASSWORD 'gp';"
# sudo -u postgres psql -c "CREATE DATABASE gp OWNER gp;"
```

Если роль или база уже есть, команды выше сообщат об этом — это не ошибка, если пароль совпадает.
Проверка: `psql "postgres://gp:gp@localhost:5432/gp" -c 'select 1'`.

Другой порт (не 5432) — задайте `DATABASE_URL`, например `postgres://gp:gp@127.0.0.1:55432/gp`.

#### Миграции и справочники

В **каждой** оболочке, где вызываете `manage.py`:

```bash
cd backend
export DJANGO_ENV=dev
# export DATABASE_URL=...   # только если отличается от postgres://gp:gp@localhost:5432/gp

uv run python manage.py migrate
uv run python manage.py createcachetable   # в dev кэш в памяти: команда ничего не создаёт и это нормально
uv run python manage.py load_site_rules    # карточек сервисов в репозитории пока нет (О-06) — загрузится 0
uv run python manage.py createsuperuser    # по желанию, для /gp-admin/
```

#### Запуск

Два терминала из корня клона (во втором — те же `DJANGO_ENV` / `DATABASE_URL`):

```bash
# терминал 1 — API
cd backend
export DJANGO_ENV=dev
uv run python manage.py runserver 127.0.0.1:8000

# терминал 2 — фронт (проксирует /api на http://127.0.0.1:8000, см. frontend/vite.config.ts)
npm run dev -w frontend
```

Откройте:

- приложение: <http://localhost:5173> — основной адрес; `/api` идёт на Django через прокси Vite, один origin
- проверка прокси: <http://localhost:5173/api/v1/health/> — `{"status":"ok"}`
- API напрямую: <http://127.0.0.1:8000/api/v1/health/>
- админка: <http://127.0.0.1:8000/gp-admin/> (Vite админку не проксирует, только `/api`)

Генератор, оценка пароля, Wi-Fi QR, диктовка работают в браузере и без API. Сеть к своему origin
нужна для одноразовых ссылок (`/share`, `/s/…`) и справочника правил сайтов (`/site-rules`).

### Тесты и проверки

Из **корня** репозитория (Node уже 24, `npm ci` выполнен):

```bash
npm test -w @gp/generator-core   # юнит-тесты ядра (Vitest + coverage)
npm test -w frontend             # юнит- и компонентные тесты фронта (Vitest + Testing Library)
npm test                         # оба набора сразу
npm run typecheck                # tsc --strict во всех рабочих областях
npm run lint                     # ESLint, Prettier --check, запрещённые формулировки, дерево,
                                 # RU-словарь, лицензии, ссылки «Как это работает»
```

E2E (Playwright) гоняется **против прод-сборки** с тестовым приёмником аналитики, не против `npm run dev`.
Сначала браузеры (один раз на машину):

```bash
cd frontend
npx playwright install chromium
# на Linux, если не хватает системных библиотек:
# npx playwright install --with-deps chromium
# по желанию движки Firefox и WebKit:
# npx playwright install firefox webkit
cd ..

npm run build:e2e -w frontend    # не путать с npm run build: без этого часть тестов аналитики не сработает
npm run e2e -w frontend          # по умолчанию только Chromium; сам поднимет serve-dist на :4173
```

Системный Google Chrome вместо скачанного Chromium: `PW_CHANNEL=chrome npm run e2e -w frontend`.
Несколько движков: `PW_BROWSERS=chromium,firefox,webkit npm run e2e -w frontend` (сначала
`npx playwright install` для каждого). Живой запрос к Pwned Passwords — только с `GP_LIVE_HIBP=1`.

Тесты Django (нужен тот же PostgreSQL, что и для запуска):

```bash
cd backend
export DJANGO_ENV=test
export DATABASE_URL=postgres://gp:gp@localhost:5432/gp   # если умолчание не подходит
uv run pytest
uv run ruff check . && uv run ruff format --check .
```

Без `DJANGO_ENV=test` pytest не поднимется: Django по умолчанию в режиме `prod` и потребует
`DJANGO_SECRET_KEY`.

### Прод-подобная превью-сборка

Это не `vite preview`, а [`scripts/serve-dist.mjs`](scripts/serve-dist.mjs): те же маршруты, 404, CSP и
заголовки, что в прод-конфиге Caddy.

```bash
npm run build -w frontend        # tsc, Vite, SSR, пререндер, проверка HTML и SEO
# или то же + тестовая аналитика: npm run build:e2e -w frontend

# в другом терминале — Django, если нужны /api и одноразовые ссылки
cd backend && export DJANGO_ENV=dev && uv run python manage.py runserver 127.0.0.1:8000

# превью (из корня или из frontend/)
GP_API_UPSTREAM=http://127.0.0.1:8000 npm run preview -w frontend
```

Откройте <http://localhost:4173>. Скрипт `npm run preview` фиксирует порт **4173**. Если он занят,
запустите с другим: `GP_API_UPSTREAM=http://127.0.0.1:8000 node scripts/serve-dist.mjs frontend/dist 4174`
(из корня репозитория) и откройте `http://localhost:4174`. Без `GP_API_UPSTREAM` статика и клиентская
генерация работают, запросы `/api/*` — нет.

### Частые проблемы

**Порт занят.** Vite слушает **5173** и запущен с `strictPort` — если порт занят, процесс сразу
выйдет. Django по умолчанию **8000**, превью **4173**, Compose публикует **8080**. Кто занял порт, на
macOS/Linux: `lsof -iTCP:5173 -sTCP:LISTEN`. Либо освободите порт, либо для Django укажите другой
(`runserver 127.0.0.1:8001`) и тот же адрес в `VITE_API_PROXY` / `GP_API_UPSTREAM`. Для превью — другой
порт у `serve-dist.mjs`, как в разделе выше.

**Вместо 3D-сцены — плоская схема.** Это штатное поведение, когда нет WebGL (удалённый рабочий стол,
часть виртуалок, отключённый GPU). На карточке будет текст вроде «WebGL недоступен — показана
статичная схема с теми же числами.» Генератор при этом работает. В настройках можно оставить
«Графика: выкл».

**Баннер «Страница открыта не по HTTPS…» и генератор недоступен.** Браузеру нужен [secure context](https://developer.mozilla.org/en-US/docs/Web/Security/Secure_Contexts)
и `crypto.subtle`. `http://localhost` и `http://127.0.0.1` его дают. Баннер появится, если открыть
сайт по `http://192.168.…`, по имени машины или чужому хосту без HTTPS. Открывайте `http://localhost:5173`
(или `:8080` в Compose) либо отдавайте страницу по HTTPS.

**PostgreSQL: `connection refused`.** Сервер не запущен или другой порт. macOS: `brew services start postgresql@17`
и проверьте `$(brew --prefix postgresql@17)/bin/pg_isready`. В `DATABASE_URL` должен быть этот порт.

**PostgreSQL: `password authentication failed` / `role "gp" does not exist`.** Пользователь или пароль
не совпадают с `DATABASE_URL`. На Homebrew и многих установках Unix-сокет пускает вашего логина без
пароля, а URL с `localhost` идёт по TCP и проверяет пароль. Создайте роль и базу командами из раздела
(б) либо поправьте URL. Для отладки: `psql "postgres://gp:gp@localhost:5432/gp"`.

**Playwright: `Executable doesn't exist` / просьба выполнить `npx playwright install`.** Браузеры
ставите отдельно от `npm ci`. Из каталога `frontend/`: `npx playwright install chromium`. На Linux при
ошибках библиотек — `npx playwright install --with-deps chromium`.

**`npm run e2e` падает на тестах аналитики.** Сборка должна быть `npm run build:e2e -w frontend`, не
`npm run build`.

**`uv run pytest` или `runserver` сразу падает с `DJANGO_SECRET_KEY is required`.** Не экспортирован
`DJANGO_ENV` (`test` для pytest, `dev` для сервера). Без него Django работает как `prod`.

**`http://localhost:5173/gp-admin/` открывается, но это не админка.** Vite проксирует только `/api`.
Админка без Compose — на порту Django: `http://127.0.0.1:8000/gp-admin/`. В Compose — на
`http://localhost:8080/gp-admin/`.

**Compose: фронт долго молчит / `npm ci` внутри контейнера.** Это первый запуск, дождитесь строки Vite
и открывайте `http://localhost:8080`, не `:5173` (этот порт из контейнера наружу не публикуется).

### Где что лежит

```
packages/generator-core/   TS-ядро: CSPRNG, наборы, пароль, PIN, фразы, точная энтропия (без DOM)
frontend/                  React SPA на Vite + TypeScript
  src/                     страницы и UI
  test/                    Vitest + Testing Library
  e2e/                     Playwright (сеть, axe, сцены, HIBP)
backend/                   Django + DRF + PostgreSQL (правила сайтов, одноразовые ссылки, health)
  config/settings.py       все настройки — из окружения
docs/                      ADR (docs/adr), спецификации, QA (docs/qa), runbook выката
  site-rules/              YAML-карточки правил сервисов (пока только схема и шаблон)
deploy/                    прод-шаблоны: Caddy, compose, Dockerfile, бэкапы, env (без секретов)
  Caddyfile.dev            один origin для способа (а)
scripts/                   пререндер, serve-dist, проверки HTML/SEO/лицензий/заголовков
legacy/                    старое Tkinter-приложение — не развивается
docker-compose.yml         dev-стенд способа (а)
lighthouserc.json          пороги Lighthouse (локально / будущий CI)
```

Выкат на стенд и прод (это уже не «локалка») описан в [`docs/runbook.md`](docs/runbook.md) и
[`deploy/README.md`](deploy/README.md).

## Безопасность

См. [`SECURITY.md`](SECURITY.md): что сервис никогда не делает, модель угроз, как сообщить об уязвимости.
Пароли из удалённого `password_history.json` и из истории git считаются скомпрометированными.

## Лицензия

[MIT](LICENSE) © 2026 Popravkin Danil. Сторонние компоненты и данные — [`THIRD_PARTY_LICENSES.md`](THIRD_PARTY_LICENSES.md).
