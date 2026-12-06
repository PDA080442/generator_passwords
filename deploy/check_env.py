#!/usr/bin/env python3
# ruff: noqa: T201
"""Проверка конфигурации окружения перед выкаткой (ADR-035, runbook «Выкатка»).

    python3 deploy/check_env.py /etc/gp/prod            # настоящая конфигурация: всё заполнено
    python3 deploy/check_env.py --examples deploy/env   # шаблоны: все ключи на месте

Читает compose/backend/migrate/db/web/backup.env. Значения НИКОГДА не выводятся: в сообщениях
только файл, ключ и причина. Только стандартная библиотека — запускается на голом сервере.
"""

from __future__ import annotations

import argparse
import ipaddress
import re
import stat
import sys
from dataclasses import dataclass, field
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

FILES = ("compose", "backend", "migrate", "db", "web", "backup")
REQUIRED = {
    "compose": ("GP_ENV", "GP_BACKEND_IMAGE", "GP_WEB_IMAGE", "GP_SITE_URL"),
    "backend": (
        "DJANGO_ENV",
        "DJANGO_SECRET_KEY",
        "DJANGO_ALLOWED_HOSTS",
        "DJANGO_CSRF_TRUSTED_ORIGINS",
        "DATABASE_URL",
        "DJANGO_ADMIN_PATH",
    ),
    "migrate": ("DATABASE_URL",),
    "db": (
        "POSTGRES_USER",
        "POSTGRES_PASSWORD",
        "GP_DB_NAME",
        "GP_OWNER_PASSWORD",
        "GP_APP_PASSWORD",
        "GP_BACKUP_PASSWORD",
    ),
    "web": ("GP_ENV", "SITE_DOMAIN", "GP_CSP_HEADER", "DJANGO_ADMIN_PATH", "ADMIN_ALLOW_CIDRS"),
    "backup": (
        "PGHOST",
        "PGDATABASE",
        "PGUSER",
        "PGSSLMODE",
        "PGPASSFILE",
        "GP_BACKUP_AGE_RECIPIENTS",
        "GP_BACKUP_RCLONE_REMOTE",
    ),
}
PLACEHOLDER = re.compile(r"<[^>]*>|CHANGE_ME|example\.invalid")
RESERVED_HOST = re.compile(
    r"(^|\.)(invalid|example|test|localhost|local|internal)$|^example\.(com|net|org)$"
)
HOSTNAME = re.compile(r"^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$")
ADMIN_PATH = re.compile(r"^[A-Za-z0-9_-]{12,64}$")
CSP_HEADERS = {"Content-Security-Policy", "Content-Security-Policy-Report-Only"}
TLS_MODES = {"require", "verify-ca", "verify-full"}


@dataclass
class Report:
    errors: list[str] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)

    def err(self, name: str, key: str, why: str) -> None:
        self.errors.append(f"{name}.env: {key}: {why}")


def parse_env(path: Path) -> dict[str, str]:
    out: dict[str, str] = {}
    for raw in path.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        key, sep, value = line.partition("=")
        if sep:
            out[key.strip()] = value.strip()
    return out


def load(directory: Path, examples: bool, rep: Report) -> dict[str, dict[str, str]]:
    envs: dict[str, dict[str, str]] = {}
    for name in FILES:
        path = directory / (f"{name}.env.example" if examples else f"{name}.env")
        if not path.is_file():
            rep.errors.append(f"{path.name}: missing")
            envs[name] = {}
            continue
        if not examples and path.stat().st_mode & (stat.S_IRWXG | stat.S_IRWXO):
            rep.warnings.append(f"{path.name}: readable by group/others, use chmod 0600")
        envs[name] = parse_env(path)
        for key in REQUIRED[name]:
            if not envs[name].get(key):
                rep.err(name, key, "required")
    return envs


def site_host(url: str) -> str | None:
    parts = urlsplit(url)
    if parts.scheme != "https" or parts.username or parts.password or parts.path not in ("", "/"):
        return None
    return parts.hostname


def good_domain(host: str | None) -> bool:
    return bool(host) and bool(HOSTNAME.match(host)) and not RESERVED_HOST.search(host)


def db_url(name: str, url: str, user: str, rep: Report) -> tuple[str, str, str] | None:
    parts = urlsplit(url)
    if parts.scheme not in ("postgres", "postgresql") or not parts.hostname:
        rep.err(name, "DATABASE_URL", "must be postgres://user:password@host:port/db")
        return None
    if parts.username != user:
        rep.err(name, "DATABASE_URL", f"must use role {user}")
    mode = parse_qs(parts.query).get("sslmode", [""])[0]
    if mode not in TLS_MODES:
        rep.err(name, "DATABASE_URL", "sslmode=require (or verify-*) is mandatory")
    return parts.hostname, parts.path.lstrip("/"), parts.password or ""


def check(envs: dict[str, dict[str, str]], rep: Report) -> None:
    c, b, m, d, w, k = (envs[n] for n in FILES)
    for name, env in envs.items():
        for key, value in env.items():
            if PLACEHOLDER.search(value):
                rep.err(name, key, "placeholder not replaced")
    if rep.errors:
        return

    gp_env = c["GP_ENV"]
    if gp_env not in ("prod", "staging"):
        rep.err("compose", "GP_ENV", "must be prod or staging")
    for key in ("GP_BACKEND_IMAGE", "GP_WEB_IMAGE", "GP_BACKUP_IMAGE"):
        image = c.get(key)
        if image is None and key == "GP_BACKUP_IMAGE":
            continue
        tag = image.rsplit("/", 1)[-1].partition(":")[2] if image else ""
        if not tag or tag == "latest":
            rep.err("compose", key, "needs an immutable tag (git sha), not latest")
    host = site_host(c["GP_SITE_URL"])
    if not good_domain(host):
        rep.err("compose", "GP_SITE_URL", "must be https://<real domain> without path")
    domain = w["SITE_DOMAIN"].lower()
    if not good_domain(domain):
        rep.err("web", "SITE_DOMAIN", "must be a real public domain name without scheme")
    elif host and host != domain:
        rep.err("compose", "GP_SITE_URL", "host differs from web SITE_DOMAIN")

    if b["DJANGO_ENV"] != gp_env:
        rep.err("backend", "DJANGO_ENV", "must equal GP_ENV")
    if len(b["DJANGO_SECRET_KEY"]) < 50 or len(set(b["DJANGO_SECRET_KEY"])) < 10:
        rep.err("backend", "DJANGO_SECRET_KEY", "too short or weak (50+ random characters)")
    hosts = [h.strip() for h in b["DJANGO_ALLOWED_HOSTS"].split(",")]
    if "*" in hosts:
        rep.err("backend", "DJANGO_ALLOWED_HOSTS", "wildcard is not allowed")
    if domain not in hosts:
        rep.err("backend", "DJANGO_ALLOWED_HOSTS", "must include SITE_DOMAIN")
    origins = [o.strip() for o in b["DJANGO_CSRF_TRUSTED_ORIGINS"].split(",")]
    if f"https://{domain}" not in origins:
        rep.err("backend", "DJANGO_CSRF_TRUSTED_ORIGINS", "must include https://SITE_DOMAIN")
    admin = b["DJANGO_ADMIN_PATH"].strip("/")
    if not ADMIN_PATH.match(admin) or admin.lower() == "admin":
        rep.err("backend", "DJANGO_ADMIN_PATH", "12–64 chars [A-Za-z0-9_-], not 'admin'")
    if w["DJANGO_ADMIN_PATH"].strip("/") != admin:
        rep.err("web", "DJANGO_ADMIN_PATH", "differs from backend.env")
    if b.get("DJANGO_HSTS_PRELOAD", "0") not in ("0", "1"):
        rep.err("backend", "DJANGO_HSTS_PRELOAD", "must be 0 or 1")
    elif gp_env == "staging" and b.get("DJANGO_HSTS_PRELOAD", "0") == "1":
        rep.err("backend", "DJANGO_HSTS_PRELOAD", "never preload from staging")
    if b.get("DJANGO_DEBUG", "0") not in ("", "0"):
        rep.err("backend", "DJANGO_DEBUG", "must be off")

    app = db_url("backend", b["DATABASE_URL"], "gp_app", rep)
    owner = db_url("migrate", m["DATABASE_URL"], "gp_owner", rep)
    if app and owner and app[:2] != owner[:2]:
        rep.err("migrate", "DATABASE_URL", "host/database differ from backend.env")
    if app and app[1] != d["GP_DB_NAME"]:
        rep.err("backend", "DATABASE_URL", "database differs from db GP_DB_NAME")
    if app and app[2] != d["GP_APP_PASSWORD"]:
        rep.err("backend", "DATABASE_URL", "password differs from db GP_APP_PASSWORD")
    if owner and owner[2] != d["GP_OWNER_PASSWORD"]:
        rep.err("migrate", "DATABASE_URL", "password differs from db GP_OWNER_PASSWORD")
    secrets = [
        d[x]
        for x in ("POSTGRES_PASSWORD", "GP_OWNER_PASSWORD", "GP_APP_PASSWORD", "GP_BACKUP_PASSWORD")
    ]
    for key, value in zip(
        ("POSTGRES_PASSWORD", "GP_OWNER_PASSWORD", "GP_APP_PASSWORD", "GP_BACKUP_PASSWORD"),
        secrets,
        strict=True,
    ):
        if len(value) < 20:
            rep.err("db", key, "at least 20 random characters")
    if len(set(secrets)) != len(secrets):
        rep.err("db", "*_PASSWORD", "every role needs its own password")

    if w["GP_ENV"] != gp_env:
        rep.err("web", "GP_ENV", "must equal compose GP_ENV")
    csp = w["GP_CSP_HEADER"]
    if csp not in CSP_HEADERS:
        rep.err("web", "GP_CSP_HEADER", "Content-Security-Policy or …-Report-Only")
    elif gp_env == "prod" and csp != "Content-Security-Policy":
        rep.err("web", "GP_CSP_HEADER", "prod must enforce CSP (no Report-Only)")
    cidrs = w["ADMIN_ALLOW_CIDRS"].split()
    for cidr in cidrs:
        try:
            net = ipaddress.ip_network(cidr, strict=False)
        except ValueError:
            rep.err("web", "ADMIN_ALLOW_CIDRS", "invalid CIDR")
            continue
        if net.prefixlen < (16 if net.version == 4 else 32):
            rep.err("web", "ADMIN_ALLOW_CIDRS", "network too wide for an admin allowlist")
    for key in ("GP_RL_LINKS_PER_MIN", "GP_RL_API_PER_MIN"):
        value = w.get(key, "1")
        if not value.isdigit() or int(value) < 1:
            rep.err("web", key, "positive integer")
    if gp_env == "staging":
        if not w.get("STAGING_BASIC_AUTH_USER"):
            rep.err("web", "STAGING_BASIC_AUTH_USER", "staging must be closed with basic auth")
        if not re.match(r"^\$2[aby]\$\d\d\$.{53}$", w.get("STAGING_BASIC_AUTH_HASH", "")):
            rep.err("web", "STAGING_BASIC_AUTH_HASH", "bcrypt hash from `caddy hash-password`")
    if w.get("ANALYTICS_UPSTREAM") and not re.match(r"^[a-z0-9.-]+:\d+$", w["ANALYTICS_UPSTREAM"]):
        rep.err("web", "ANALYTICS_UPSTREAM", "host:port of the internal analytics service")

    if k["PGUSER"] != "gp_backup":
        rep.err("backup", "PGUSER", "must be gp_backup (read-only role)")
    if k["PGSSLMODE"] not in TLS_MODES:
        rep.err("backup", "PGSSLMODE", "require or verify-*")
    if app and k["PGDATABASE"] != app[1]:
        rep.err("backup", "PGDATABASE", "differs from backend database")
    if "PGPASSWORD" in k:
        rep.err("backup", "PGPASSWORD", "use PGPASSFILE, not a password variable")
    keep = k.get("GP_BACKUP_KEEP_DAYS", "14")
    if not keep.isdigit() or not 1 <= int(keep) <= 90:
        rep.err("backup", "GP_BACKUP_KEEP_DAYS", "integer 1..90")
    if ":" not in k["GP_BACKUP_RCLONE_REMOTE"]:
        rep.err("backup", "GP_BACKUP_RCLONE_REMOTE", "rclone remote:bucket/path")
    if k.get("GP_BACKUP_ALLOW_PLAINTEXT", "0") != "0":
        rep.err("backup", "GP_BACKUP_ALLOW_PLAINTEXT", "never on a server")


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("directory", type=Path)
    ap.add_argument("--examples", action="store_true", help="check *.env.example templates")
    args = ap.parse_args(argv)
    rep = Report()
    envs = load(args.directory, args.examples, rep)
    if not args.examples and not rep.errors:
        check(envs, rep)
    for line in rep.warnings:
        print(f"warning: {line}", file=sys.stderr)
    for line in rep.errors:
        print(f"error: {line}", file=sys.stderr)
    if rep.errors:
        return 1
    print("ok (templates)" if args.examples else "ok")
    return 0


if __name__ == "__main__":
    sys.exit(main())
