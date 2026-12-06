#!/usr/bin/env bash
# Э9.4: прод-шаблон Caddy локально (без домена и TLS) → scripts/check-headers.mjs --hsts.
# Нужны: Caddy с caddy-ratelimit (GP_CADDY_BIN), собранный frontend/dist, Django на GP_BACKEND.
#   GP_CADDY_BIN=/path/caddy GP_BACKEND=127.0.0.1:8000 deploy/tests/caddy-headers-local.sh
# Это не замена проверке на стенде (TLS, HSTS по https, реальный домен — О-01).
set -euo pipefail
here="$(cd "$(dirname "$0")/../.." && pwd)"
caddy="${GP_CADDY_BIN:-caddy}"
backend="${GP_BACKEND:-127.0.0.1:8000}"
port="${GP_CADDY_PORT:-18443}"
dist="$here/frontend/dist"
[ -f "$dist/index.html" ] || { echo "нет $dist — сначала npm run build" >&2; exit 2; }
tmp="$(mktemp -d)"
trap 'kill "${pid:-0}" 2>/dev/null || true; rm -rf "$tmp"' EXIT
sed -e "s#/etc/caddy/env/#$here/deploy/caddy/#" \
    -e "s#/var/log/caddy/#$tmp/#" \
    -e "s#/srv/frontend#$dist#g" \
    -e "s#/srv/django-static#$tmp/static#" \
    -e "s#backend:8000#$backend#g" \
    "$here/deploy/Caddyfile.prod.template" > "$tmp/Caddyfile"
GP_ENV=prod SITE_DOMAIN="http://localhost:$port" GP_CSP_HEADER=Content-Security-Policy \
  DJANGO_ADMIN_PATH=ops-local-check ADMIN_ALLOW_CIDRS=127.0.0.1/32 \
  "$caddy" run --config "$tmp/Caddyfile" --adapter caddyfile > "$tmp/caddy.out" 2>&1 &
pid=$!
for _ in $(seq 50); do
  curl -s -o /dev/null "http://localhost:$port/" && break
  sleep 0.1
done
node "$here/scripts/check-headers.mjs" "http://localhost:$port" --hsts
# Журнал доступа: без query и заголовков (ДЕП-12) — после запросов check-headers.
curl -s -o /dev/null "http://localhost:$port/check?probe=secret-e9#frag"
sleep 0.3
if grep -q "probe=secret-e9\|User-Agent" "$tmp/access.log"; then
  echo "access.log содержит query или заголовки" >&2; exit 1
fi
echo "caddy: access.log без query/заголовков ($(wc -l < "$tmp/access.log") строк)."
