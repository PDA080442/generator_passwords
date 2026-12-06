#!/usr/bin/env bash
# Сквозная проверка бэкапа/восстановления на живом PostgreSQL (ДАН-03/04/05, ПР-22.11).
# Нужны: суперпользователь тестового кластера (PG* переменные), pg_dump/pg_restore/psql, age, uv.
#
#   PGHOST=127.0.0.1 PGPORT=5432 PGUSER=postgres PGPASSWORD=… deploy/tests/backup-roundtrip.sh
#
# Создаёт роли gp_owner/gp_app/gp_backup и базы gp_rt / gp_rt_drill, в конце удаляет их.
# Не запускать на кластере, где эти роли уже используются.
set -euo pipefail
here=$(cd "$(dirname "$0")/.." && pwd)
repo=$(cd "$here/.." && pwd)
work=$(mktemp -d)
db=gp_rt
su_user=${PGUSER:?superuser}
host=${PGHOST:-127.0.0.1}
port=${PGPORT:-5432}
export PGHOST=$host PGPORT=$port
pw() { head -c 18 /dev/urandom | base64 | tr -d '/+='; }
owner_pw=$(pw) app_pw=$(pw) backup_pw=$(pw)
marker="rt-ciphertext-marker-$(pw)"
GP_AGE_BIN=${GP_AGE_BIN:-$(command -v age || true)}
[[ -x "$GP_AGE_BIN" ]] || { echo "age not found (set GP_AGE_BIN)" >&2; exit 2; }

cleanup() {
  PGUSER=$su_user psql -q -d postgres -c "DROP DATABASE IF EXISTS ${db}" -c "DROP DATABASE IF EXISTS ${db}_drill" \
    -c "DROP ROLE IF EXISTS gp_app" -c "DROP ROLE IF EXISTS gp_backup" -c "DROP ROLE IF EXISTS gp_owner" >/dev/null 2>&1 || true
  rm -rf "$work"
}
trap cleanup EXIT
cleanup; work=$(mktemp -d)
step() { printf '\n== %s\n' "$*"; }

step "roles.sql"
PGUSER=$su_user psql -q -d postgres -v db=$db -v owner_pw="$owner_pw" -v app_pw="$app_pw" \
  -v backup_pw="$backup_pw" -f "$here/postgres/roles.sql"
printf '%s:%s:*:gp_owner:%s\n%s:%s:*:gp_app:%s\n%s:%s:*:gp_backup:%s\n' \
  "$host" "$port" "$owner_pw" "$host" "$port" "$app_pw" "$host" "$port" "$backup_pw" >"$work/pgpass"
chmod 600 "$work/pgpass"
export PGPASSFILE=$work/pgpass

url() { echo "postgres://$1@${host}:${port}/${db}"; }
dj() { (cd "$repo/backend" && DJANGO_ENV=test DJANGO_CACHE=db DATABASE_URL="$1" uv run --quiet python manage.py "${@:2}"); }

step "migrate as gp_owner"
dj "$(url gp_owner)" migrate --noinput >/dev/null
dj "$(url gp_owner)" createcachetable
dj "$(url gp_owner)" load_site_rules >/dev/null

step "gp_app: DML yes, DDL no"
if PGUSER=gp_app psql -q -d $db -c "CREATE TABLE gp_rt_evil (x int)" 2>/dev/null; then
  echo "FAIL: gp_app can create tables"; exit 1
fi
PGUSER=gp_app psql -q -d $db -At -c "SELECT rolsuper FROM pg_roles WHERE rolname = current_user" | grep -qx f
(cd "$repo/backend" && DJANGO_SETTINGS_MODULE=config.settings DJANGO_ENV=test DJANGO_CACHE=db DATABASE_URL="$(url gp_app)" MARKER="$marker" uv run --quiet python - <<'PY'
import os, django
django.setup()
from datetime import timedelta
from django.core.cache import cache
from django.utils import timezone
from secure_links.models import SecureLink
m = os.environ["MARKER"].encode()
SecureLink.objects.create(ciphertext=m + b"\0" * 32, iv=b"\1" * 12, expires_at=timezone.now() + timedelta(hours=1))
cache.set("rt-throttle-key", 1, 300)
print("app rows:", SecureLink.objects.count())
PY
)
dj "$(url gp_app)" purge_secure_links

step "backup as gp_backup (age)"
"$GP_AGE_BIN"-keygen -o "$work/age.key" 2>/dev/null
"$GP_AGE_BIN"-keygen -y "$work/age.key" >"$work/recipients.txt"
mkdir -p "$work/backups"
PATH="$(dirname "$GP_AGE_BIN"):$PATH" PGUSER=gp_backup PGDATABASE=$db GP_BACKUP_DIR="$work/backups" \
  GP_BACKUP_AGE_RECIPIENTS="$work/recipients.txt" "$here/backup/gp-backup.sh"
enc=$(ls "$work"/backups/gp-*.dump.age)
"$GP_AGE_BIN" -d -i "$work/age.key" -o "$work/plain.dump" "$enc"
if pg_restore -f - "$work/plain.dump" | grep -q "$marker"; then echo "FAIL: ciphertext in backup"; exit 1; fi
if pg_restore --list "$work/plain.dump" | grep -E "TABLE DATA .*(secure_links_securelink|gp_cache|django_session) "; then
  echo "FAIL: excluded table data present"; exit 1
fi
pg_restore --list "$work/plain.dump" | grep -q "TABLE DATA public site_rules_siterule" || { echo "FAIL: no site rules data"; exit 1; }
echo "backup excludes secure links/cache/sessions: ok"

step "verify refuses a full dump"
PGUSER=gp_backup pg_dump -Fc -d $db -f "$work/full.dump"
# shellcheck source=SCRIPTDIR/../backup/lib.sh
if (source "$here/backup/lib.sh"; gp_verify_dump "$work/full.dump") 2>/dev/null; then
  echo "FAIL: full dump accepted"; exit 1
fi
echo "full dump rejected: ok"

step "restore drill into ${db}_drill (superuser of scratch server)"
PATH="$(dirname "$GP_AGE_BIN"):$PATH" PGUSER=$su_user PGDATABASE=${db}_drill \
  GP_BACKUP_AGE_IDENTITY="$work/age.key" "$here/backup/gp-restore-drill.sh" "$enc"

step "restore over ${db} as gp_owner, then expire_all"
PATH="$(dirname "$GP_AGE_BIN"):$PATH" PGUSER=gp_owner PGDATABASE=$db \
  GP_BACKUP_AGE_IDENTITY="$work/age.key" "$here/backup/gp-restore.sh" --yes "$enc"
dj "$(url gp_owner)" expire_all_secure_links --yes
dj "$(url gp_app)" purge_secure_links
n=$(PGUSER=gp_app psql -d $db -At -c "SELECT count(*) FROM secure_links_securelink WHERE status = 'active'")
[[ "$n" == 0 ]] || { echo "FAIL: active links after restore"; exit 1; }
dj "$(url gp_app)" healthcheck --no-http
echo
echo "backup-roundtrip: OK"
