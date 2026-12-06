# ruff: noqa: S603, S607 — тест запускает свои скрипты и инструменты из репозитория
"""Артефакты деплоя Э8 (ADR-014/015/034/035/036): шаблоны окружения, исключения бэкапа, Caddy,
PostgreSQL, скрипты, healthcheck. Живой хостинг не нужен; внешние инструменты — по возможности."""

import importlib.util
import json
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path

import pytest
from django.conf import settings
from django.contrib.sessions.models import Session
from django.core.management import call_command
from django.core.management.base import CommandError

from secure_links.models import SecureLink

REPO = Path(__file__).resolve().parents[2]
DEPLOY = REPO / "deploy"
SCRIPTS = sorted(
    p for d in ("backup", "postgres", "monitoring", "tests") for p in (DEPLOY / d).glob("*.sh")
)


def _load_check_env():
    spec = importlib.util.spec_from_file_location("gp_check_env", DEPLOY / "check_env.py")
    mod = importlib.util.module_from_spec(spec)
    sys.modules["gp_check_env"] = mod  # dataclasses ищут модуль в sys.modules
    spec.loader.exec_module(mod)
    return mod


check_env = _load_check_env()

DOMAIN = "gp-site.ru"
APP_PW = "app-" + "a1B2c3D4e5F6g7H8i9J0"
OWNER_PW = "own-" + "z9Y8x7W6v5U4t3S2r1Q0"
GOOD = {
    "compose": {
        "GP_ENV": "prod",
        "GP_BACKEND_IMAGE": "cr.example-registry.ru/gp/gp-backend:3f2a9c1",
        "GP_WEB_IMAGE": "cr.example-registry.ru/gp/gp-web:3f2a9c1",
        "GP_BACKUP_IMAGE": "cr.example-registry.ru/gp/gp-backup:3f2a9c1",
        "GP_SITE_URL": f"https://{DOMAIN}",
    },
    "backend": {
        "DJANGO_ENV": "prod",
        "DJANGO_SECRET_KEY": "k" + "Qw3rTy8uIo0pAs7dFg6hJk5lZx4cVb2nM1qWe9rTy" * 2,
        "DJANGO_ALLOWED_HOSTS": DOMAIN,
        "DJANGO_CSRF_TRUSTED_ORIGINS": f"https://{DOMAIN}",
        "DATABASE_URL": f"postgres://gp_app:{APP_PW}@db:5432/gp?sslmode=require",
        "DJANGO_ADMIN_PATH": "ops-7f3k2m9q",
        "DJANGO_HSTS_PRELOAD": "0",
    },
    "migrate": {"DATABASE_URL": f"postgres://gp_owner:{OWNER_PW}@db:5432/gp?sslmode=require"},
    "db": {
        "POSTGRES_USER": "postgres",
        "POSTGRES_PASSWORD": "su-" + "p0O9i8U7y6T5r4E3w2Q1",
        "GP_DB_NAME": "gp",
        "GP_OWNER_PASSWORD": OWNER_PW,
        "GP_APP_PASSWORD": APP_PW,
        "GP_BACKUP_PASSWORD": "bk-" + "m1N2b3V4c5X6z7L8k9J0",
    },
    "web": {
        "GP_ENV": "prod",
        "SITE_DOMAIN": DOMAIN,
        "GP_CSP_HEADER": "Content-Security-Policy",
        "DJANGO_ADMIN_PATH": "ops-7f3k2m9q",
        "ADMIN_ALLOW_CIDRS": "10.8.0.0/24 2001:db8::/48",
        "GP_RL_LINKS_PER_MIN": "30",
        "GP_RL_API_PER_MIN": "600",
    },
    "backup": {
        "PGHOST": "db",
        "PGDATABASE": "gp",
        "PGUSER": "gp_backup",
        "PGSSLMODE": "require",
        "PGPASSFILE": "/run/gp-backup/pgpass",
        "GP_BACKUP_AGE_RECIPIENTS": "/run/gp-backup/age-recipients.txt",
        "GP_BACKUP_KEEP_DAYS": "14",
        "GP_BACKUP_RCLONE_REMOTE": "s3ru:gp-backups/gp/prod",
    },
}
STAGING_HASH = "$2a$14$" + "A" * 53


def write_env(tmp_path: Path, envs: dict) -> Path:
    for name, values in envs.items():
        path = tmp_path / f"{name}.env"
        path.write_text("".join(f"{k}={v}\n" for k, v in values.items()))
        path.chmod(0o600)
    return tmp_path


def variant(**changes) -> dict:
    """changes: {"web.GP_ENV": "staging", "backend.X": None (удалить)}."""
    envs = {name: dict(values) for name, values in GOOD.items()}
    for dotted, value in changes.items():
        name, key = dotted.split(".", 1)
        if value is None:
            envs[name].pop(key, None)
        else:
            envs[name][key] = value
    return envs


def run_check(directory: Path, *extra: str):
    return subprocess.run(
        [sys.executable, str(DEPLOY / "check_env.py"), *extra, str(directory)],
        capture_output=True,
        text=True,
        check=False,
    )


# --- check_env.py -------------------------------------------------------------------------------


def test_env_examples_have_all_keys():
    result = run_check(DEPLOY / "env", "--examples")
    assert result.returncode == 0, result.stderr
    assert "ok" in result.stdout


def test_env_examples_are_not_deployable(tmp_path):
    for example in (DEPLOY / "env").glob("*.env.example"):
        (tmp_path / example.name.removesuffix(".example")).write_text(example.read_text())
    result = run_check(tmp_path)
    assert result.returncode == 1
    assert "placeholder not replaced" in result.stderr


def test_good_prod_config(tmp_path):
    result = run_check(write_env(tmp_path, GOOD))
    assert result.returncode == 0, result.stderr
    assert result.stdout.strip() == "ok"
    assert result.stderr == ""


def test_good_staging_config(tmp_path):
    envs = variant(
        **{
            "compose.GP_ENV": "staging",
            "backend.DJANGO_ENV": "staging",
            "web.GP_ENV": "staging",
            "web.GP_CSP_HEADER": "Content-Security-Policy-Report-Only",
            "web.STAGING_BASIC_AUTH_USER": "qa",
            "web.STAGING_BASIC_AUTH_HASH": STAGING_HASH,
        }
    )
    result = run_check(write_env(tmp_path, envs))
    assert result.returncode == 0, result.stderr


def test_staging_requires_basic_auth(tmp_path):
    envs = variant(
        **{"compose.GP_ENV": "staging", "backend.DJANGO_ENV": "staging", "web.GP_ENV": "staging"}
    )
    result = run_check(write_env(tmp_path, envs))
    assert result.returncode == 1
    assert "STAGING_BASIC_AUTH_USER" in result.stderr


BAD = [
    ("compose.GP_ENV", "production"),
    ("compose.GP_BACKEND_IMAGE", "registry/gp-backend:latest"),
    ("compose.GP_WEB_IMAGE", "registry/gp-web"),
    ("compose.GP_SITE_URL", "https://example.invalid"),
    ("compose.GP_SITE_URL", "http://gp-site.ru"),
    ("compose.GP_SITE_URL", "https://other-site.ru"),
    ("web.SITE_DOMAIN", "localhost"),
    ("backend.DJANGO_SECRET_KEY", "short"),
    ("backend.DJANGO_ALLOWED_HOSTS", "*"),
    ("backend.DJANGO_CSRF_TRUSTED_ORIGINS", "http://gp-site.ru"),
    ("backend.DJANGO_ADMIN_PATH", "admin"),
    ("backend.DJANGO_DEBUG", "1"),
    ("backend.DATABASE_URL", f"postgres://gp_owner:{OWNER_PW}@db:5432/gp?sslmode=require"),
    ("backend.DATABASE_URL", f"postgres://gp_app:{APP_PW}@db:5432/gp"),
    ("migrate.DATABASE_URL", f"postgres://gp_app:{APP_PW}@db:5432/gp?sslmode=require"),
    ("db.GP_APP_PASSWORD", "too-short"),
    ("db.GP_BACKUP_PASSWORD", APP_PW),
    ("web.GP_CSP_HEADER", "Content-Security-Policy-Report-Only"),
    ("web.ADMIN_ALLOW_CIDRS", "0.0.0.0/0"),
    ("web.ADMIN_ALLOW_CIDRS", "not-a-cidr"),
    ("web.DJANGO_ADMIN_PATH", "ops-other-path1"),
    ("backup.PGUSER", "gp_owner"),
    ("backup.PGSSLMODE", "disable"),
    ("backup.PGPASSWORD", "secret-in-env"),
    ("backup.GP_BACKUP_ALLOW_PLAINTEXT", "1"),
]


@pytest.mark.parametrize(("key", "value"), BAD, ids=[f"{k}={v[:24]}" for k, v in BAD])
def test_bad_values_rejected_without_echoing_values(tmp_path, key, value):
    result = run_check(write_env(tmp_path, variant(**{key: value})))
    assert result.returncode == 1
    assert key.split(".", 1)[1] in result.stderr or "*_PASSWORD" in result.stderr
    secrets = [
        APP_PW,
        OWNER_PW,
        GOOD["backend"]["DJANGO_SECRET_KEY"],
        GOOD["db"]["POSTGRES_PASSWORD"],
        "secret-in-env",
    ]
    for secret in secrets:
        assert secret not in result.stderr + result.stdout


def test_missing_required_key(tmp_path):
    result = run_check(write_env(tmp_path, variant(**{"web.ADMIN_ALLOW_CIDRS": None})))
    assert result.returncode == 1
    assert "web.env: ADMIN_ALLOW_CIDRS: required" in result.stderr


def test_world_readable_env_warns(tmp_path):
    write_env(tmp_path, GOOD)
    (tmp_path / "backend.env").chmod(0o644)
    result = run_check(tmp_path)
    assert result.returncode == 0
    assert "backend.env: readable by group/others" in result.stderr


# --- бэкап: что исключено и в каком порядке восстанавливается (ДТ-07, ДАН-05) -----------------


def exclude_list() -> list[str]:
    text = (DEPLOY / "backup" / "lib.sh").read_text()
    match = re.search(r"^GP_EXCLUDE_DATA_TABLES=\(([^)]*)\)", text, re.M)
    assert match
    return match.group(1).split()


def test_backup_excludes_secure_links_cache_and_sessions():
    excluded = exclude_list()
    assert SecureLink._meta.db_table in excluded
    assert Session._meta.db_table in excluded
    assert "gp_cache" in excluded
    # тот же LOCATION, что у кэша на стенде/проде (DJANGO_CACHE=db)
    assert re.search(r'"LOCATION": "gp_cache"', (REPO / "backend/config/settings.py").read_text())
    backup = (DEPLOY / "backup" / "gp-backup.sh").read_text()
    assert "--exclude-table-data=" in backup
    assert "gp_verify_dump" in backup


def test_restore_always_expires_links():
    host = (DEPLOY / "backup" / "gp-restore-host.sh").read_text()
    order = [
        host.index(s)
        for s in (
            "stop backend",
            "gp-restore.sh",
            "expire_all_secure_links --yes",
            "purge_secure_links",
            "start backend",
        )
    ]
    assert order == sorted(order)
    restore = (DEPLOY / "backup" / "gp-restore.sh").read_text()
    assert "SET status = 'expired', ciphertext = NULL, iv = NULL" in restore
    runbook = (REPO / "docs" / "runbook.md").read_text()
    assert "expire_all_secure_links --yes" in runbook


def test_backup_never_uses_password_urls():
    for script in (DEPLOY / "backup").glob("*.sh"):
        text = script.read_text()
        assert "PGPASSWORD" not in text, script.name
        assert not re.search(r"postgres(ql)?://[^\s\"']*:[^\s\"'@]*@", text), script.name


@pytest.mark.parametrize("script", SCRIPTS, ids=[p.name for p in SCRIPTS])
def test_shell_scripts_parse(script):
    subprocess.run(["bash", "-n", str(script)], check=True)
    if script.name != "lib.sh":
        assert os.access(script, os.X_OK), f"{script.name} must be executable"
    shellcheck = shutil.which("shellcheck")
    if shellcheck:
        subprocess.run([shellcheck, "-x", str(script)], check=True, cwd=script.parent)


# --- Caddy (ADR-034) ------------------------------------------------------------------------------

TEMPLATE = DEPLOY / "Caddyfile.prod.template"


def test_caddy_template_invariants():
    text = TEMPLATE.read_text()
    assert "admin off" in text
    assert 'request>uri regexp "\\?.*$" ""' in text  # без query в журнале
    assert "request>headers delete" in text
    assert re.search(r"ipv4 24\s+ipv6 48", text)
    assert "{$GP_CSP_HEADER}" in text
    assert "'unsafe-inline'" not in text and "'unsafe-eval'" not in text
    assert text.count("import security_headers") == 3  # сайт + обе ветки handle_errors
    assert "not remote_ip {$ADMIN_ALLOW_CIDRS}" in text
    assert "@secret path /s/* /en/s/* /api/v1/secure-links/*" in text
    assert '"no-store"' in text
    assert "rate_limit {" in text
    assert "# handle /stats/api/event" in text  # аналитика выключена по умолчанию
    staging = (DEPLOY / "caddy" / "staging.caddy").read_text()
    assert "basic_auth" in staging and "noindex" in staging


def caddy_bin() -> str | None:
    return os.environ.get("GP_CADDY_BIN") or shutil.which("caddy")


@pytest.mark.parametrize("env", ["prod", "staging"])
def test_caddy_validates(tmp_path, env):
    caddy = caddy_bin()
    if not caddy:
        pytest.skip("caddy with caddy-ratelimit not available (set GP_CADDY_BIN)")
    text = TEMPLATE.read_text()
    text = text.replace("/etc/caddy/env/", f"{DEPLOY / 'caddy'}/")
    text = text.replace("/var/log/caddy/", f"{tmp_path}/")
    config = tmp_path / "Caddyfile"
    config.write_text(text)
    env_vars = {
        **os.environ,
        "GP_ENV": env,
        "SITE_DOMAIN": DOMAIN,
        "GP_CSP_HEADER": "Content-Security-Policy",
        "DJANGO_ADMIN_PATH": "ops-7f3k2m9q",
        "ADMIN_ALLOW_CIDRS": "10.8.0.0/24",
        "STAGING_BASIC_AUTH_USER": "qa",
        "STAGING_BASIC_AUTH_HASH": "$2a$14$" + "J" * 53,
    }
    adapted = subprocess.run(
        [caddy, "adapt", "--config", str(config), "--adapter", "caddyfile"],
        capture_output=True,
        text=True,
        env=env_vars,
        check=True,
    )
    data = adapted.stdout
    json.loads(data)
    assert '"remote_ip":{"ranges":["10.8.0.0/24"]}' in data
    assert '"rate_limit"' in data
    assert ("basic" in data) == (env == "staging")
    subprocess.run(
        [caddy, "validate", "--config", str(config), "--adapter", "caddyfile"],
        capture_output=True,
        text=True,
        env=env_vars,
        check=True,
    )


# --- PostgreSQL и compose (ADR-036) ---------------------------------------------------------------


def test_postgres_roles_and_hba():
    roles = (DEPLOY / "postgres" / "roles.sql").read_text()
    assert "CREATE ROLE gp_app LOGIN NOSUPERUSER" in roles
    assert "GRANT pg_read_all_data TO gp_backup" in roles
    assert "GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO gp_app" in roles
    assert "PASSWORD '" not in roles  # пароли только через psql -v
    hba = (DEPLOY / "postgres" / "10-gp-roles.sh").read_text()
    assert "hostssl ${GP_DB_NAME} gp_owner,gp_app,gp_backup" in hba
    assert re.search(r"^host\s+all\s+all\s+0\.0\.0\.0/0\s+reject", hba, re.M)


def test_compose_prod_invariants():
    text = (DEPLOY / "compose.prod.yml").read_text()
    db = text.split("\n  db:\n", 1)[1].split("\n  backend:\n", 1)[0]
    assert "ports:" not in db  # порт БД наружу не публикуется
    assert "internal: true" in text
    assert "log_statement=none" in text
    assert "ssl=on" in text
    assert ":latest" not in text
    assert "'manage.py', 'healthcheck'" in text
    assert "createcachetable" in text


def test_web_image_requires_real_site_url():
    text = (DEPLOY / "docker" / "web.Dockerfile").read_text()
    assert "GP_REQUIRE_SITE_URL=1" in text
    assert "caddy-ratelimit@5625512f24f6f59d6f64fb3aafe5eecff0b286db" in text


def test_access_logs_have_no_ip():
    for path in (REPO / "backend" / "Dockerfile", DEPLOY / "docker" / "backend.Dockerfile"):
        text = path.read_text()
        assert '"%(m)s %(U)s %(s)s %(L)s"' in text, path
        assert "%(h)s" not in text and "%(q)s" not in text


@pytest.mark.skipif(os.environ.get("GP_BACKUP_ROUNDTRIP") != "1", reason="GP_BACKUP_ROUNDTRIP=1")
def test_backup_roundtrip_live():
    subprocess.run(["bash", str(DEPLOY / "tests" / "backup-roundtrip.sh")], check=True)


@pytest.mark.skipif(
    not os.environ.get("GP_CADDY_LIVE"),
    reason="GP_CADDY_LIVE=1: Caddy + frontend/dist + Django on GP_BACKEND (Э9.4)",
)
def test_caddy_headers_live():
    subprocess.run(["bash", str(DEPLOY / "tests" / "caddy-headers-local.sh")], check=True)


# --- healthcheck ----------------------------------------------------------------------------------


@pytest.mark.django_db
def test_healthcheck_db_only(capsys):
    call_command("healthcheck", "--no-http")
    assert capsys.readouterr().out.strip() == "ok"


@pytest.mark.django_db(transaction=True)
def test_healthcheck_http(live_server, capsys):
    call_command("healthcheck", "--url", f"{live_server.url}/api/v1/health/")
    assert capsys.readouterr().out.strip() == "ok"


@pytest.mark.django_db
def test_healthcheck_http_down_reports_type_only():
    with pytest.raises(CommandError) as exc:
        call_command("healthcheck", "--url", "http://127.0.0.1:9/api/v1/health/", "--timeout", "1")
    assert str(exc.value).startswith("http: ")
    assert "127.0.0.1" not in str(exc.value)
    assert settings.DATABASES["default"]["NAME"] not in str(exc.value)
