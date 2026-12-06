# ADR-036. PostgreSQL: роли, TLS, сеть

- Статус: **Предложено, ждёт решения владельца**
- Этап: Э8 (Э8.5)
- Дата: 2026-12-06

## Решение (предложение)

1. **PostgreSQL 17** в контейнере на том же VPS (ADR-014); порт наружу не публикуется — только
   внутренняя сеть Docker `db`.
2. **Роли** (`deploy/postgres/roles.sql`, применяется init-скриптом `10-gp-roles.sh` при создании тома
   или вручную на управляемой БД):
   - `gp_owner` — владелец БД и схемы: миграции, `createcachetable`, `load_site_rules`, восстановление;
     сервисом не используется (`migrate.env`).
   - `gp_app` — приложение и `purge`: только `SELECT/INSERT/UPDATE/DELETE` через default privileges,
     без DDL и `SUPERUSER`.
   - `gp_backup` — только чтение (`pg_read_all_data`).
   - суперпользователь `postgres` — только локально в контейнере.
3. **Аутентификация** — SCRAM-SHA-256; `pg_hba`: по сети только `hostssl` к своей БД для трёх ролей,
   суперпользователь по сети и любой не-TLS вход отклоняются.
4. **TLS** — самоподписанный EC-сертификат (`deploy/postgres/gen-tls.sh`), клиенты с
   `sslmode=require` (сеть внутренняя); при выносе БД на отдельный хост — свой CA и `verify-full`.
5. **Журналы PostgreSQL** — `log_statement=none`, `log_min_error_statement=panic`: тексты запросов (в т.
   ч. INSERT с шифртекстом) не пишутся.

## Проверка

`deploy/tests/backup-roundtrip.sh`: `gp_app` не может создать таблицу и не суперпользователь,
миграции проходят владельцем, бэкап — ролью `gp_backup`.
