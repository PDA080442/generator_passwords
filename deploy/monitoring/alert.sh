#!/usr/bin/env bash
# Сообщение о сбое (ДЕП-16): в journald/syslog и, если задан, в вебхук (GP_ALERT_WEBHOOK_URL в
# /etc/gp/alert.env, канал — решение владельца). Отправляется только имя юнита и хост: без логов,
# адресов запросов и данных.
set -euo pipefail
unit=${1:-unknown}
[[ "$unit" =~ ^[A-Za-z0-9@._:-]+$ ]] || unit=invalid-unit-name
msg="gp alert: ${unit} failed on $(hostname -s)"
logger -t gp-alert -- "$msg" 2>/dev/null || echo "$msg" >&2
if [[ -n "${GP_ALERT_WEBHOOK_URL:-}" ]]; then
  curl -fsS --max-time 10 -H 'Content-Type: application/json' \
    --data "{\"text\": \"${msg}\"}" "$GP_ALERT_WEBHOOK_URL" >/dev/null
fi
