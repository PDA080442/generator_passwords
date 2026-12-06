#!/usr/bin/env bash
# docker-entrypoint-initdb.d для образа postgres (первый запуск пустого тома). ДАН-03, ADR-036.
# Создаёт роли gp_owner / gp_app / gp_backup и базу; включает только TLS-подключения по сети.
# Пароли — из окружения контейнера (deploy/env/db.env.example), в логи не выводятся.
set -euo pipefail
: "${GP_DB_NAME:?}" "${GP_OWNER_PASSWORD:?}" "${GP_APP_PASSWORD:?}" "${GP_BACKUP_PASSWORD:?}"
psql --no-psqlrc --quiet --username "$POSTGRES_USER" --dbname postgres \
  -v db="$GP_DB_NAME" -v owner_pw="$GP_OWNER_PASSWORD" -v app_pw="$GP_APP_PASSWORD" \
  -v backup_pw="$GP_BACKUP_PASSWORD" -f /docker-entrypoint-initdb.d/roles.sql.in

# Сетевые подключения — только по TLS и SCRAM (ДАН-03); суперпользователь — только локально.
cat >"$PGDATA/pg_hba.conf" <<HBA
local   all             all                                     scram-sha-256
hostssl all             ${POSTGRES_USER}  0.0.0.0/0             reject
hostssl all             ${POSTGRES_USER}  ::/0                  reject
hostssl ${GP_DB_NAME} gp_owner,gp_app,gp_backup 0.0.0.0/0 scram-sha-256
hostssl ${GP_DB_NAME} gp_owner,gp_app,gp_backup ::/0      scram-sha-256
host    all             all             0.0.0.0/0               reject
host    all             all             ::/0                    reject
HBA
