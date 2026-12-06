#!/usr/bin/env bash
# Учебное восстановление на хосте (DoD Э8, ДАН-04): последний бэкап → временный PostgreSQL
# (сервис drill-db, данные в памяти) → проверки gp-restore-drill.sh → удаление.
#
#   GP_ENV=prod deploy/backup/gp-drill-host.sh [файл в /var/backups/gp/$GP_ENV]
#
# Нужны в /etc/gp/$GP_ENV/backup-secrets: pgpass-drill (drill-db:5432:*:postgres:<пароль>),
# drill-db-password (тот же пароль) и на время прогона age.key — секретный ключ age.
set -euo pipefail
env=${GP_ENV:?set GP_ENV=prod or staging}
here=$(cd "$(dirname "$0")/.." && pwd)
dc=(docker compose --project-name "gp-${env}" --env-file "/etc/gp/${env}/compose.env" -f "$here/compose.prod.yml")
dir=/var/backups/gp/${env}
file=${1:-$(find "$dir" -maxdepth 1 -name 'gp-*.dump*' ! -name '*.sha256' -printf '%T@ %f\n' | sort -n | tail -1 | cut -d' ' -f2-)}
[[ -n "$file" ]] || { echo "no backups in $dir" >&2; exit 1; }
base=$(basename "$file")

trap '"${dc[@]}" --profile drill rm --force --stop drill-db >/dev/null 2>&1 || true' EXIT
"${dc[@]}" --profile drill up -d --wait drill-db
"${dc[@]}" run --rm -e PGHOST=drill-db -e PGUSER=postgres -e PGDATABASE=gp_drill -e PGSSLMODE=disable \
  -e PGPASSFILE=/run/gp-backup/pgpass-drill -e GP_BACKUP_AGE_IDENTITY=/run/gp-backup/age.key \
  backup gp-restore-drill.sh "/backups/${base}"
echo "drill finished for ${base}; record the date in the runbook log, remove age.key" >&2
