# shellcheck shell=bash
# Общие функции бэкапа/восстановления (ДАН-04, ДТ-07, ADR-015). Подключается через `source`.
# Подключение к БД — только стандартными переменными libpq (PGHOST, PGPORT, PGUSER, PGDATABASE,
# PGSSLMODE, PGPASSFILE): пароль не попадает в аргументы процесса и в вывод.

# Таблицы, ДАННЫЕ которых не попадают в бэкап (структура сохраняется):
# - secure_links_securelink — шифртексты одноразовых ссылок: бэкап не должен продлевать им жизнь
#   и «воскрешать» сожжённые ссылки (ДТ-07, ПР-22.11);
# - gp_cache — счётчики rate limit (ключи по IP), живут минуты;
# - django_session — сессии админки; после восстановления — повторный вход.
# Тест backend/tests/test_deploy.py сверяет список с моделью и настройками кэша.
GP_EXCLUDE_DATA_TABLES=(secure_links_securelink gp_cache django_session)

gp_log() { printf '%s %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*" >&2; }
gp_die() { gp_log "ERROR: $*"; exit 1; }

gp_require_libpq_env() {
  [[ -n "${PGHOST:-}" && -n "${PGDATABASE:-}" && -n "${PGUSER:-}" ]] ||
    gp_die "set PGHOST, PGDATABASE, PGUSER (and PGPASSFILE / PGSSLMODE); URLs with passwords are not accepted"
  [[ -z "${DATABASE_URL:-}" ]] || gp_log "note: DATABASE_URL is ignored; libpq variables are used"
}

# Проверка дампа custom-формата: структура таблицы ссылок есть, данных исключённых таблиц нет.
gp_verify_dump() {
  local dump=$1 list t
  list=$(pg_restore --list "$dump") || gp_die "pg_restore --list failed"
  grep -Eq "TABLE [^ ]+ secure_links_securelink " <<<"$list" ||
    gp_die "dump has no secure_links_securelink table structure"
  for t in "${GP_EXCLUDE_DATA_TABLES[@]}"; do
    if grep -Eq "TABLE DATA [^ ]+ ${t} " <<<"$list"; then
      gp_die "dump contains data of ${t} (ДТ-07): refusing"
    fi
  done
}
