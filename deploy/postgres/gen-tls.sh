#!/usr/bin/env bash
# Самоподписанный сертификат для TLS между контейнерами (ДАН-03, ADR-036). Сеть БД внутренняя,
# поэтому достаточно sslmode=require; при выносе БД на отдельный хост — свой CA и verify-full.
#
#   sudo deploy/postgres/gen-tls.sh /etc/gp/prod/pg-tls
set -euo pipefail
umask 077
dir=${1:?target directory, e.g. /etc/gp/prod/pg-tls}
mkdir -p "$dir"
openssl req -new -x509 -nodes -days 825 -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 \
  -subj "/CN=db" -addext "subjectAltName=DNS:db" \
  -keyout "$dir/server.key" -out "$dir/server.crt" 2>/dev/null
chmod 0600 "$dir/server.key"
chmod 0644 "$dir/server.crt"
# uid/gid 70 — пользователь postgres в образе postgres:*-alpine.
if [[ $(id -u) == 0 ]]; then chown 70:70 "$dir/server.key" "$dir/server.crt"; fi
echo "written: $dir/server.crt, $dir/server.key (expires in 825 days)" >&2
