# Инструменты бэкапа (ДАН-04): pg_dump/pg_restore той же мажорной версии, что сервер, age, rclone.
FROM postgres:17-alpine
RUN apk add --no-cache bash age rclone coreutils
COPY deploy/backup/ /usr/local/bin/
RUN chmod 0755 /usr/local/bin/gp-*.sh && adduser -D -u 10002 gpbackup
USER gpbackup
WORKDIR /backups
ENTRYPOINT []
CMD ["gp-backup.sh"]
