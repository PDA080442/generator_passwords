# Runbook

Хостинг, домен, расписание бэкапов — Э8 (О-01). Ниже — процедуры, которые уже определены кодом Э3.

## Переменные окружения backend
См. `deploy/env.example`. На `staging`/`prod` обязательны: `DJANGO_SECRET_KEY`, `DJANGO_ALLOWED_HOSTS`,
`DATABASE_URL`, `DJANGO_ADMIN_PATH` (секретный сегмент пути админки без слешей, не `admin`; тот же сегмент получает Caddy). `DJANGO_NUM_PROXIES` — число
обратных прокси перед Django (по умолчанию 1), от него зависит rate limit по IP.

## Деплой
```sh
python manage.py migrate --noinput
python manage.py createcachetable          # таблица gp_cache для rate limit (DatabaseCache)
python manage.py load_site_rules           # YAML → БД, новые записи неопубликованы
python manage.py check --deploy --fail-level WARNING
```
Публикация правил — в админке (`/<DJANGO_ADMIN_PATH>`), только поля `is_published` / `admin_note`.

## Периодические задачи
- Каждые 5–15 минут: `python manage.py purge_secure_links` — обнуляет и удаляет просроченные ссылки и
  надгробия (ФТ-22.10). Вывод — только счётчики.

## Бэкап (ДТ-07, ADR-015)
```sh
pg_dump --format=custom --exclude-table-data=secure_links_securelink "$DATABASE_URL" > gp-$(date +%F).dump
```
Проверка (ПР-22.11): `pg_restore --data-only --table=secure_links_securelink gp-….dump` выводит пусто.

## Восстановление
1. `pg_restore --clean --if-exists -d "$DATABASE_URL" gp-….dump` (или восстановление снапшота тома).
2. **Обязательно**: `python manage.py expire_all_secure_links --yes` и `python manage.py purge_secure_links` —
   никакая восстановленная ссылка не должна снова открываться. Все активные ссылки становятся
   недействительными — это ожидаемо.
3. `python manage.py createcachetable`, `python manage.py check --deploy`.

## Инцидент «ссылки могли утечь»
`python manage.py expire_all_secure_links --yes` — массовое истечение; ключи на сервере отсутствуют, но
шифртексты уничтожаются.

## Ротация секретов
`DJANGO_SECRET_KEY` — ротация инвалидирует только сессии админки (публичный API без сессий).
