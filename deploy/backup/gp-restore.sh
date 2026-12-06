#!/usr/bin/env bash
# Восстановление PostgreSQL из бэкапа gp-backup.sh (ДАН-04/05, ADR-015, docs/runbook.md).
#
#   gp-restore.sh --yes <файл.dump[.age]>
#
# Восстанавливает в базу из PGDATABASE ролью-владельцем (PGUSER=gp_owner) поверх существующей
# (--clean). Затем ОБЯЗАТЕЛЬНО, уже средствами Django (не этим скриптом — у него нет кода приложения):
#   manage.py expire_all_secure_links --yes && manage.py purge_secure_links
# Обёртка deploy/backup/gp-restore-host.sh делает это сама. Для надёжности скрипт и сам переводит
# все ссылки в expired с обнулением шифртекста (на случай восстановления не из нашего дампа).
#
#   GP_BACKUP_AGE_IDENTITY  файл секретного ключа age (приносится на время восстановления)
set -euo pipefail
umask 077
# shellcheck source=SCRIPTDIR/lib.sh
source "$(dirname "$0")/lib.sh"

[[ "${1:-}" == "--yes" ]] || gp_die "usage: gp-restore.sh --yes <backup.dump[.age]> (overwrites ${PGDATABASE:-PGDATABASE})"
src=${2:?backup file}
[[ -r "$src" ]] || gp_die "cannot read $src"
gp_require_libpq_env

if [[ -r "$src.sha256" ]]; then
  (cd "$(dirname "$src")" && sha256sum --check --status "$(basename "$src").sha256") || gp_die "checksum mismatch"
fi

dump=$src
if [[ "$src" == *.age ]]; then
  id=${GP_BACKUP_AGE_IDENTITY:-}
  [[ -n "$id" && -r "$id" ]] || gp_die "GP_BACKUP_AGE_IDENTITY must point to the age identity file"
  dump=$(mktemp "${TMPDIR:-/tmp}/gp-restore.XXXXXX")
  trap 'rm -f "$dump"' EXIT
  age --decrypt --identity "$id" --output "$dump" "$src"
fi
gp_verify_dump "$dump"

gp_log "pg_restore into ${PGDATABASE} (clean)"
pg_restore --clean --if-exists --no-owner --no-privileges --exit-on-error --single-transaction \
  --dbname="$PGDATABASE" "$dump"

# Страховка ДАН-05 на уровне SQL: никакая восстановленная ссылка не открывается.
psql --no-psqlrc --quiet --set ON_ERROR_STOP=1 --dbname="$PGDATABASE" <<'SQL'
UPDATE secure_links_securelink
   SET status = 'expired', ciphertext = NULL, iv = NULL
 WHERE status = 'active';
UPDATE secure_links_securelink SET ciphertext = NULL, iv = NULL
 WHERE ciphertext IS NOT NULL OR iv IS NOT NULL;
SQL
gp_log "restored; NOW run: manage.py expire_all_secure_links --yes && manage.py purge_secure_links"
