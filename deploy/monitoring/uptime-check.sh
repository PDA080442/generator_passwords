#!/usr/bin/env bash
# Проверка живого сайта снаружи (ДЕП-16, runbook «Мониторинг»): API-01, главная, заголовки,
# HTTP 404 для неизвестного пути, срок сертификата. Ненулевой код — повод для алерта.
#
#   GP_SITE_URL=https://<домен> deploy/monitoring/uptime-check.sh
# Для staging с basic auth: GP_CHECK_AUTH=user:password (не печатается).
set -euo pipefail
url=${GP_SITE_URL:?GP_SITE_URL=https://<domain>}
url=${url%/}
[[ "$url" == https://* ]] || { echo "GP_SITE_URL must be https" >&2; exit 2; }
base=(-sS --max-time 10 --proto '=https')
[[ -z "${GP_CHECK_AUTH:-}" ]] || base+=(--user "$GP_CHECK_AUTH")
curl_opts=(-f "${base[@]}")
fail() { echo "FAIL: $*" >&2; exit 1; }

[[ $(curl "${curl_opts[@]}" "$url/api/v1/health/") == '{"status":"ok"}' ]] || fail "health"
home=$(curl "${curl_opts[@]}" "$url/")
grep -q '<h1' <<<"$home" || fail "home page has no h1"
headers=$(curl "${curl_opts[@]}" -o /dev/null -D - "$url/" | tr -d '\r' | tr '[:upper:]' '[:lower:]')
for h in strict-transport-security content-security-policy x-content-type-options referrer-policy; do
  grep -q "^${h}:" <<<"$headers" || fail "missing header ${h}"
done
code=$(curl "${base[@]}" -o /dev/null -w '%{http_code}' "$url/gp-uptime-check-$RANDOM" || true)
[[ "$code" == 404 ]] || fail "unknown path returned ${code}, expected 404"
host=${url#https://}
host=${host%%/*}
end=$(echo | openssl s_client -connect "${host}:443" -servername "$host" 2>/dev/null | openssl x509 -noout -enddate | cut -d= -f2)
[[ -n "$end" ]] || fail "cannot read certificate"
left=$(( ($(date -d "$end" +%s) - $(date +%s)) / 86400 ))
(( left > 14 )) || fail "certificate expires in ${left} days"
echo "ok (certificate: ${left} days left)"
