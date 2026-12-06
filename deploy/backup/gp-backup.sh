#!/usr/bin/env bash
# Бэкап PostgreSQL без данных одноразовых ссылок (ДАН-04, ДЕП-15, ДТ-07, ADR-015).
#
#   gp-backup.sh            — дамп → проверка → шифрование (age) → выгрузка (rclone, опц.) → ротация
#
# Окружение (deploy/env/backup.env.example):
#   PGHOST PGPORT PGDATABASE PGUSER PGSSLMODE PGPASSFILE — роль gp_backup (pg_read_all_data)
#   GP_BACKUP_DIR            каталог локальных копий (по умолчанию /backups)
#   GP_BACKUP_AGE_RECIPIENTS файл публичных ключей age (обязателен; ключ расшифровки — НЕ на сервере)
#   GP_BACKUP_KEEP_DAYS      срок хранения локальных копий, дней (по умолчанию 14)
#   GP_BACKUP_RCLONE_REMOTE  куда выгружать, например s3ru:gp-backups/prod (пусто — не выгружать)
#   GP_BACKUP_ALLOW_PLAINTEXT=1  только для учебного прогона/тестов: без шифрования
set -euo pipefail
umask 077
# shellcheck source=SCRIPTDIR/lib.sh
source "$(dirname "$0")/lib.sh"

gp_require_libpq_env
dir=${GP_BACKUP_DIR:-/backups}
keep=${GP_BACKUP_KEEP_DAYS:-14}
[[ "$keep" =~ ^[0-9]+$ ]] || gp_die "GP_BACKUP_KEEP_DAYS must be a number"
mkdir -p "$dir"

stamp=$(date -u +%Y%m%dT%H%M%SZ)
name="gp-${PGDATABASE}-${stamp}.dump"
tmp=$(mktemp "$dir/.${name}.XXXXXX")
trap 'rm -f "$tmp"' EXIT

args=(--format=custom --compress=6 --no-owner --no-privileges --lock-wait-timeout=60s)
for t in "${GP_EXCLUDE_DATA_TABLES[@]}"; do args+=("--exclude-table-data=${t}"); done
gp_log "pg_dump ${PGDATABASE} (data excluded: ${GP_EXCLUDE_DATA_TABLES[*]})"
pg_dump "${args[@]}" --file="$tmp"
gp_verify_dump "$tmp"

if [[ "${GP_BACKUP_ALLOW_PLAINTEXT:-0}" == 1 ]]; then
  out="$dir/$name"
  mv "$tmp" "$out"
  gp_log "WARNING: plaintext backup (GP_BACKUP_ALLOW_PLAINTEXT=1) — drills/tests only"
else
  rec=${GP_BACKUP_AGE_RECIPIENTS:-}
  [[ -n "$rec" && -r "$rec" ]] || gp_die "GP_BACKUP_AGE_RECIPIENTS must point to a readable age recipients file"
  out="$dir/$name.age"
  age --encrypt --recipients-file "$rec" --output "$out.part" "$tmp"
  mv "$out.part" "$out"
fi
rm -f "$tmp"
trap - EXIT
(cd "$dir" && sha256sum "$(basename "$out")" >"$(basename "$out").sha256")
gp_log "backup written: $(basename "$out") ($(stat -c %s "$out") bytes)"

if [[ -n "${GP_BACKUP_RCLONE_REMOTE:-}" ]]; then
  rclone copyto --no-traverse "$out" "${GP_BACKUP_RCLONE_REMOTE%/}/$(basename "$out")"
  rclone copyto --no-traverse "$out.sha256" "${GP_BACKUP_RCLONE_REMOTE%/}/$(basename "$out").sha256"
  gp_log "uploaded to remote (retention there: bucket lifecycle rule)"
fi

# Локальная ротация: только наши файлы, старше срока.
find "$dir" -maxdepth 1 -type f -name 'gp-*.dump*' -mtime "+${keep}" -print -delete | sed 's/^/pruned: /' >&2 || true
