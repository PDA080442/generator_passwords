#!/usr/bin/env bash
# Восстановление на хосте с docker compose (runbook «Восстановление БД»). Порядок ДАН-05:
# остановить backend → pg_restore → migrate → expire_all_secure_links → purge → запустить → health.
#
#   GP_ENV=prod deploy/backup/gp-restore-host.sh --yes /var/backups/gp/prod/gp-gp-….dump.age
#
# Ключ расшифровки age приносится на время восстановления в /etc/gp/$GP_ENV/backup-secrets/age.key
# и удаляется после (runbook). Скрипт ничего не печатает из содержимого БД.
set -euo pipefail
[[ "${1:-}" == "--yes" ]] || { echo "usage: GP_ENV=prod|staging $0 --yes <backup file in GP_BACKUP_DIR>" >&2; exit 2; }
file=${2:?backup file}
env=${GP_ENV:?set GP_ENV=prod or staging}
here=$(cd "$(dirname "$0")/.." && pwd)
dc=(docker compose --project-name "gp-${env}" --env-file "/etc/gp/${env}/compose.env" -f "$here/compose.prod.yml")
base=$(basename "$file")

"${dc[@]}" stop backend
"${dc[@]}" run --rm -e PGUSER=gp_owner -e PGPASSFILE=/run/gp-backup/pgpass-owner \
  -e GP_BACKUP_AGE_IDENTITY=/run/gp-backup/age.key backup gp-restore.sh --yes "/backups/${base}"
"${dc[@]}" run --rm migrate sh -c \
  'python manage.py migrate --noinput && python manage.py expire_all_secure_links --yes && python manage.py purge_secure_links'
"${dc[@]}" start backend
"${dc[@]}" exec backend python manage.py healthcheck
echo "restore complete: all secure links expired (ДАН-05). Remove the age identity from the server." >&2
