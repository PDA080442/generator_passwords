#!/usr/bin/env bash
# Учебное восстановление (ДАН-04 «проверка восстановления до запуска», DoD Э8, ПР-22.11).
#
#   gp-restore-drill.sh <файл.dump[.age]>
#
# Восстанавливает бэкап в ОТДЕЛЬНУЮ базу (PGDATABASE обязан оканчиваться на _drill) и проверяет:
# таблица ссылок есть и пуста, миграции на месте, справочник правил есть, кэш и сессии пусты.
# Вывод — только счётчики. Базу после прогона удаляет вызывающий (или GP_DRILL_DROP=1).
set -euo pipefail
umask 077
here=$(dirname "$0")
# shellcheck source=SCRIPTDIR/lib.sh
source "$here/lib.sh"

gp_require_libpq_env
[[ "$PGDATABASE" == *_drill ]] || gp_die "drill database name must end with _drill (got ${PGDATABASE})"
src=${1:?backup file}

target=$PGDATABASE
PGDATABASE=${GP_DRILL_ADMIN_DB:-postgres} psql --no-psqlrc --quiet --set ON_ERROR_STOP=1 \
  -c "DROP DATABASE IF EXISTS \"${target}\"" -c "CREATE DATABASE \"${target}\""

"$here/gp-restore.sh" --yes "$src"

q() { psql --no-psqlrc --tuples-only --no-align --set ON_ERROR_STOP=1 -c "$1"; }
links=$(q "SELECT count(*) FROM secure_links_securelink")
with_data=$(q "SELECT count(*) FROM secure_links_securelink WHERE ciphertext IS NOT NULL OR iv IS NOT NULL")
migrations=$(q "SELECT count(*) FROM django_migrations")
rules=$(q "SELECT count(*) FROM site_rules_siterule")
cache=$(q "SELECT count(*) FROM gp_cache")
sessions=$(q "SELECT count(*) FROM django_session")
printf 'drill: secure_links=%s with_ciphertext=%s migrations=%s site_rules=%s cache=%s sessions=%s\n' \
  "$links" "$with_data" "$migrations" "$rules" "$cache" "$sessions"

fail=0
[[ "$links" == 0 ]] || { gp_log "FAIL: secure link rows restored (ДТ-07)"; fail=1; }
[[ "$with_data" == 0 ]] || { gp_log "FAIL: ciphertext restored"; fail=1; }
[[ "$migrations" -gt 0 ]] || { gp_log "FAIL: no django_migrations rows"; fail=1; }
[[ "$cache" == 0 && "$sessions" == 0 ]] || { gp_log "FAIL: cache/session data restored"; fail=1; }

if [[ "${GP_DRILL_DROP:-0}" == 1 ]]; then
  PGDATABASE=${GP_DRILL_ADMIN_DB:-postgres} psql --no-psqlrc --quiet -c "DROP DATABASE \"${target}\""
fi
[[ $fail == 0 ]] && gp_log "drill OK" || exit 1
