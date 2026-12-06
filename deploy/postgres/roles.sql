-- Роли и права PostgreSQL (ДАН-03, ADR-036). Выполняется суперпользователем ОДИН раз при создании
-- кластера (deploy/postgres/10-gp-roles.sh) или вручную на управляемом PostgreSQL.
-- Пароли передаются переменными psql (-v), в файле их нет:
--   psql -v db=gp -v owner_pw=… -v app_pw=… -v backup_pw=… -f roles.sql
\set ON_ERROR_STOP on

-- Владелец схемы: миграции, createcachetable, восстановление. Сервисом не используется.
CREATE ROLE gp_owner LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD :'owner_pw';
-- Приложение (gunicorn, purge): только DML, без DDL и без SUPERUSER.
CREATE ROLE gp_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT PASSWORD :'app_pw';
-- Бэкап: только чтение всех данных (PostgreSQL ≥ 14).
CREATE ROLE gp_backup LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD :'backup_pw';
GRANT pg_read_all_data TO gp_backup;

CREATE DATABASE :"db" OWNER gp_owner;
REVOKE ALL ON DATABASE :"db" FROM PUBLIC;
GRANT CONNECT, TEMPORARY ON DATABASE :"db" TO gp_app;
GRANT CONNECT ON DATABASE :"db" TO gp_backup;

\connect :"db"
REVOKE ALL ON SCHEMA public FROM PUBLIC;
ALTER SCHEMA public OWNER TO gp_owner;
GRANT USAGE ON SCHEMA public TO gp_app, gp_backup;
-- Всё, что создаст gp_owner (миграции), автоматически доступно приложению только на DML.
ALTER DEFAULT PRIVILEGES FOR ROLE gp_owner IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO gp_app;
ALTER DEFAULT PRIVILEGES FOR ROLE gp_owner IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO gp_app;
