# Runbook

Статус: **готов к сухому прогону после выбора хостинга и домена (О-01)**. Написан для класса
«VPS в ЦОД РФ + объектное хранилище в РФ» (ADR-014, предложение). Вместо `<domain-O-01>`,
`<registry>`, `<rclone-remote>` подставляются реальные значения после решения владельца.
Архитектура и решения: ADR-014, 015, 034, 035, 036; перечень артефактов — `deploy/README.md`.

Обозначение в командах (на сервере, репозиторий в `/opt/gp`, окружение `prod` или `staging`):

```sh
ENV=prod
DC="docker compose --project-name gp-$ENV --env-file /etc/gp/$ENV/compose.env -f /opt/gp/deploy/compose.prod.yml"
```

## 1. Окружения

| | staging | prod |
|---|---|---|
| Доступ | basic auth + `noindex` (`deploy/caddy/staging.caddy`) | публичный |
| CSP | сначала `…-Report-Only`, затем принудительная | только принудительная |
| БД, секреты, ключи age, бакет | свои | свои |
| HSTS preload | никогда | после проверки домена (раздел 11) |

## 2. Подготовка сервера (один раз на окружение)

1. VPS (Ubuntu LTS / Debian stable), вход по SSH-ключу, пароль и root по SSH выключены; файрвол:
   открыты только 22 (лучше — только с VPN/адресов владельца), 80, 443/tcp, 443/udp.
   Автообновления безопасности ОС включены.
2. Docker Engine + Compose plugin из официального репозитория. `git clone` репозитория в `/opt/gp`
   (только чтение для сервиса; обновление — `git fetch && git checkout <sha>`).
3. DNS: A/AAAA записи домена → сервер (до первого запуска web, иначе Caddy не получит сертификат).
4. Секреты:
   ```sh
   sudo install -d -m 0700 /etc/gp/$ENV /etc/gp/$ENV/backup-secrets
   for f in compose backend migrate db web backup; do
     sudo install -m 0600 /opt/gp/deploy/env/$f.env.example /etc/gp/$ENV/$f.env; done
   # заполнить значения (пароли: python3 -c 'import secrets; print(secrets.token_urlsafe(32))')
   sudo deploy/postgres/gen-tls.sh /etc/gp/$ENV/pg-tls
   sudo python3 /opt/gp/deploy/check_env.py /etc/gp/$ENV      # должно вывести «ok»
   ```
   В `backup-secrets/`: `pgpass` (`db:5432:gp:gp_backup:<пароль>`), `pgpass-owner`
   (`db:5432:gp:gp_owner:<пароль>`), `age-recipients.txt` (публичные ключи age), `rclone.conf`
   (ключ бакета только на запись, если провайдер позволяет). Владелец файлов — uid 10002
   (пользователь контейнера бэкапа), права `0600`.
5. Ключи age: `age-keygen -o gp-$ENV-age.key` **на компьютере владельца**; на сервер — только вывод
   `age-keygen -y`. Секретный ключ — офлайн + резервная копия в другом месте (ADR-015).
6. Бакет в РФ: правило жизненного цикла — удаление через 30 дней; версионирование по возможности.
7. Каталоги: `sudo install -d -o 10002 -m 0700 /var/backups/gp/$ENV`.
8. Таймеры: `sudo cp deploy/systemd/* /etc/systemd/system/ && sudo systemctl daemon-reload &&
   sudo systemctl enable --now gp-purge@$ENV.timer gp-backup@$ENV.timer` (или `deploy/cron/gp.crontab`).
   Алерты: `/etc/gp/alert.env` с `GP_ALERT_WEBHOOK_URL=` (канал — решение владельца).

## 3. Выкатка

Образы собираются из чистого checkout нужного коммита (в CI или вручную):

```sh
SHA=$(git rev-parse --short=12 HEAD)
docker build -f deploy/docker/backend.Dockerfile -t <registry>/gp-backend:$SHA .
docker build -f deploy/docker/web.Dockerfile --build-arg GP_SITE_URL=https://<domain-O-01> -t <registry>/gp-web:$SHA .
docker build -f deploy/docker/backup.Dockerfile -t <registry>/gp-backup:$SHA .
docker push …   # все три
```

На сервере:

1. CI по этому коммиту зелёный; описание изменений прочитано; миграции обратно совместимы.
2. Записать текущие теги из `/etc/gp/$ENV/compose.env` (для отката).
3. **Бэкап перед миграцией**: `$DC run --rm backup gp-backup.sh` — в выводе «backup written».
4. Новые теги в `compose.env`; `python3 deploy/check_env.py /etc/gp/$ENV`.
5. `$DC pull && $DC run --rm migrate` (migrate → createcachetable → load_site_rules → check --deploy).
6. `$DC up -d` и `$DC ps` — `backend` и `web` в состоянии `healthy`.
7. Smoke: `GP_SITE_URL=https://<domain-O-01> deploy/monitoring/uptime-check.sh` (для staging добавить
   `GP_CHECK_AUTH=user:pass`) и E2E против стенда:
   `PLAYWRIGHT_BASE_URL=https://<staging> PW_HTTP_USER=… PW_HTTP_PASSWORD=… npx playwright test` (из `frontend/`).
8. Ручные ворота на staging (ключевые сценарии, одноразовая ссылка, консоль без ошибок CSP), затем
   шаги 2–7 на prod.
9. Новые правила сайтов публикуются вручную в админке (`/<DJANGO_ADMIN_PATH>/`, поля `is_published`,
   `admin_note`).

## 4. Откат

1. Вернуть предыдущие теги в `compose.env`, `$DC up -d`, проверить healthcheck и smoke.
2. Если миграция несовместима со старым кодом — восстановление из бэкапа шага 3.3 (раздел 5);
   все активные ссылки станут недействительными.

## 5. Восстановление БД

1. Принести секретный ключ age: `/etc/gp/$ENV/backup-secrets/age.key` (uid 10002, `0600`).
2. Файл бэкапа — в `/var/backups/gp/$ENV/` (из бакета: `rclone copy <rclone-remote>:… /var/backups/gp/$ENV/`).
3. `GP_ENV=$ENV deploy/backup/gp-restore-host.sh --yes /var/backups/gp/$ENV/<файл>.dump.age` —
   остановит backend, восстановит ролью-владельцем, выполнит `migrate`,
   **`manage.py expire_all_secure_links --yes`** и `purge_secure_links`, запустит backend и проверит здоровье.
4. Удалить `age.key` с сервера. Записать дату и причину в журнал инцидентов.
5. После восстановления **снапшота диска провайдера** (где таблицу ссылок исключить нельзя) — сразу,
   до открытия трафика: `$DC run --rm migrate sh -c 'python manage.py expire_all_secure_links --yes &&
   python manage.py purge_secure_links'`.

## 6. Учебное восстановление

До первого запуска prod и затем раз в квартал:
1. В `backup-secrets` один раз положить `pgpass-drill` (`drill-db:5432:*:postgres:<пароль>`) и
   `drill-db-password` (тот же пароль; файл должен читать и uid 70 контейнера PostgreSQL: группа 70,
   права `0640`); на время прогона — `age.key`.
2. `GP_ENV=$ENV deploy/backup/gp-drill-host.sh` — поднимет временный PostgreSQL в памяти, восстановит
   последний бэкап и выведет счётчики; ожидается `secure_links=0 with_ciphertext=0 … drill OK`.
3. Удалить `age.key`; записать дату прогона.

## 7. Массовое истечение ссылок (инцидент «ссылки могли утечь»)

`$DC exec backend python manage.py expire_all_secure_links --yes` — все ссылки становятся `expired`,
шифртексты уничтожаются (ключей на сервере нет и не было). Затем `purge_secure_links`.

## 8. Ротация секретов

| Секрет | Как | Последствия |
|---|---|---|
| `DJANGO_SECRET_KEY` | новое значение в `backend.env`, `$DC up -d backend` | выход из админки |
| Пароль `gp_app` / `gp_owner` / `gp_backup` | `$DC exec db psql -U postgres -c "ALTER ROLE … PASSWORD '…'"` (из файла, не из истории shell), затем `backend.env`/`migrate.env`/`pgpass*` и `db.env` | перезапуск backend |
| Ключ age | новый ключ у владельца, новый `age-recipients.txt`; старый секретный ключ хранить до истечения последних бэкапов (30 дней) | — |
| Ключ бакета | выпустить новый у провайдера, `rclone.conf`, отозвать старый | — |
| Basic auth staging | `caddy hash-password`, `web.env`, `$DC up -d web` | — |
| `DJANGO_ADMIN_PATH` | одинаково в `backend.env` и `web.env`, `$DC up -d` | новый адрес админки |

После ротации — `python3 deploy/check_env.py /etc/gp/$ENV`.

## 9. Инцидент: утечка журналов

1. Определить, какие журналы и за какой период (Caddy `/var/log/caddy`, `docker logs`, journald).
2. В журналах по построению нет query, тел, заголовков, `#fragment`, полного IP (ADR-034) — проверить
   фактический формат: `$DC exec web tail -n 5 /var/log/caddy/access.log`.
3. Если обнаружены секреты/полные IP — удалить затронутые файлы, исправить конфигурацию, выкатить;
   оценить необходимость уведомления (152-ФЗ, ч. 3.1 ст. 21 — решение оператора и юриста, О-14).
4. Если могли утечь шифртексты из БД — раздел 7.

## 10. CSP: Report-Only → принудительная

1. Staging: `GP_CSP_HEADER=Content-Security-Policy-Report-Only`, выкатка, прогон E2E и ручных сценариев.
2. Отчёты приходят в API-07 (`/api/v1/csp-report/`) и видны в логе backend после санации.
3. Неделя без новых отчётов → `GP_CSP_HEADER=Content-Security-Policy` на staging, повторный прогон, затем prod.

## 11. HSTS preload

Только когда домен и все поддомены постоянно на HTTPS и владелец согласен (снять preload трудно):
`DJANGO_HSTS_PRELOAD=1`, в Caddy добавить `; preload` к HSTS, затем заявка на hstspreload.org.

## 12. Мониторинг

- Контейнеры: healthcheck backend (`manage.py healthcheck` — БД + API-01), `docker compose ps`.
- Снаружи: `deploy/monitoring/uptime-check.sh` по cron или внешний сервис аптайма (решение владельца)
  на `/api/v1/health/`; срок сертификата > 14 дней.
- Сбой таймера purge/backup → `gp-alert@` (journald + вебхук). Алерты не содержат логов и данных.
- Диск: `/var/backups`, тома Docker; журналы Caddy ротируются сами (14 дней), Docker — `max-size 20m × 5`.

## 13. Периодические задачи

| Задача | Частота | Где |
|---|---|---|
| `purge_secure_links` | каждые 5 минут | `gp-purge@.timer` / cron |
| Бэкап | ежесуточно 03:30 ±15 мин + перед миграцией | `gp-backup@.timer` / cron |
| Учебное восстановление | раз в квартал | вручную, раздел 6 |
| Проверка заголовков (securityheaders/Observatory) | после каждой смены конфигурации Caddy | вручную |
| Обновление образов (базовые, CVE) | ежемесячно | выкатка |

## 14. Контакты

Дежурный, оператор ПДн и канал алертов **не назначены** — О-12, О-14. До назначения: владелец
(Данил Поправкин).
