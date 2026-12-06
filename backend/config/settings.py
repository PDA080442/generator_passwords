"""Настройки Django. Все значения — из окружения (без секретов в репозитории).

DJANGO_ENV: dev | test | staging | prod. DEBUG возможен только в dev (Э1.3).
Django не генерирует и не принимает пароли (Р-04, ИНВ-02, ИНВ-12).
"""

import os
from pathlib import Path

import dj_database_url
from django.core.exceptions import ImproperlyConfigured

BASE_DIR = Path(__file__).resolve().parent.parent

ENV = os.environ.get("DJANGO_ENV", "prod")
if ENV not in {"dev", "test", "staging", "prod"}:
    raise ImproperlyConfigured(f"Unknown DJANGO_ENV={ENV!r}")
IS_DEV = ENV == "dev"
IS_DEPLOYED = ENV in {"staging", "prod"}

DEBUG = IS_DEV and os.environ.get("DJANGO_DEBUG", "1") == "1"

SECRET_KEY = os.environ.get("DJANGO_SECRET_KEY", "")
if not SECRET_KEY:
    if IS_DEPLOYED:
        raise ImproperlyConfigured("DJANGO_SECRET_KEY is required outside dev/test")
    SECRET_KEY = "insecure-dev-only-key-not-for-deployment"  # noqa: S105

ALLOWED_HOSTS = [
    h.strip()
    for h in os.environ.get(
        "DJANGO_ALLOWED_HOSTS", "localhost,127.0.0.1" if not IS_DEPLOYED else ""
    ).split(",")
    if h.strip()
]
CSRF_TRUSTED_ORIGINS = [
    o.strip() for o in os.environ.get("DJANGO_CSRF_TRUSTED_ORIGINS", "").split(",") if o.strip()
]

INSTALLED_APPS = [
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    "rest_framework",
    "drf_spectacular",
    "api",
    "site_rules",
    "secure_links",
]

# Нестандартный путь админки (ФТ-27.1). Вне dev/test обязателен и не может быть «admin/».
ADMIN_PATH = os.environ.get("DJANGO_ADMIN_PATH", "" if IS_DEPLOYED else "gp-admin/").strip("/")
if not ADMIN_PATH or ADMIN_PATH == "admin":
    raise ImproperlyConfigured("DJANGO_ADMIN_PATH must be set to a non-default path")
ADMIN_PATH += "/"

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
    "api.middleware.ApiResponseHardeningMiddleware",
]

ROOT_URLCONF = "config.urls"
WSGI_APPLICATION = "config.wsgi.application"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ]
        },
    }
]

# PostgreSQL (Р-03). DATABASE_URL обязателен вне dev/test.
_db_url = os.environ.get("DATABASE_URL")
if not _db_url:
    if IS_DEPLOYED:
        raise ImproperlyConfigured("DATABASE_URL is required outside dev/test")
    _db_url = "postgres://gp:gp@localhost:5432/gp"
DATABASES = {"default": dj_database_url.parse(_db_url, conn_max_age=60)}

AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator"},
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
]

LANGUAGE_CODE = "ru"
TIME_ZONE = "UTC"
USE_I18N = True
USE_TZ = True

STATIC_URL = "/static/"
STATIC_ROOT = BASE_DIR / "staticfiles"
DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

# Кэш: разделяемый между экземплярами (throttling, ТЗ §11.2). На стенде/проде — таблица в PostgreSQL
# (`manage.py createcachetable`), в dev/test — память процесса.
_cache_backend = os.environ.get("DJANGO_CACHE", "db" if IS_DEPLOYED else "locmem")
CACHES = {
    "default": (
        {"BACKEND": "django.core.cache.backends.db.DatabaseCache", "LOCATION": "gp_cache"}
        if _cache_backend == "db"
        else {"BACKEND": "django.core.cache.backends.locmem.LocMemCache", "LOCATION": "gp"}
    )
}


def _rate(name: str, default: str) -> str:
    return os.environ.get(f"DJANGO_RATE_{name.upper()}", default)


# Публичный API без cookie/сессий и без CSRF-сессий (ДТ-15); сессии — только для админки.
REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": [],
    "DEFAULT_PERMISSION_CLASSES": ["rest_framework.permissions.AllowAny"],
    "DEFAULT_RENDERER_CLASSES": ["rest_framework.renderers.JSONRenderer"],
    "DEFAULT_PARSER_CLASSES": ["rest_framework.parsers.JSONParser"],
    "DEFAULT_SCHEMA_CLASS": "drf_spectacular.openapi.AutoSchema",
    "EXCEPTION_HANDLER": "api.problems.problem_exception_handler",
    "UNAUTHENTICATED_USER": None,
    # Сколько доверенных обратных прокси перед Django (IP для throttling).
    # Caddy на стенде/проде — 1.
    "NUM_PROXIES": int(os.environ.get("DJANGO_NUM_PROXIES", "1" if IS_DEPLOYED else "0")),
    # Стартовые значения ТЗ §11.2; уточняются на стенде.
    "DEFAULT_THROTTLE_RATES": {
        "secure_link_create_burst": _rate("secure_link_create_burst", "10/min"),
        "secure_link_create_day": _rate("secure_link_create_day", "300/day"),
        "secure_link_open": _rate("secure_link_open", "30/min"),
        "secure_link_meta": _rate("secure_link_meta", "60/min"),
        "site_rules": _rate("site_rules", "600/min"),
        "csp_report": _rate("csp_report", "60/min"),
        "health": _rate("health", "120/min"),
    },
}

# Одноразовые ссылки (ФТ-22, О-11 — рекомендация, ждёт решения владельца; ADR-018).
SECURE_LINK_TTLS = (3600, 86400, 604800)
SECURE_LINK_MAX_CIPHERTEXT = 4096
SECURE_LINK_MIN_CIPHERTEXT = 32
SECURE_LINK_MAX_BODY = 8 * 1024

# Карточки правил сайтов (ДТ-02).
SITE_RULES_DIR = Path(os.environ.get("SITE_RULES_DIR", BASE_DIR.parent / "docs" / "site-rules"))
SPECTACULAR_SETTINGS = {
    "TITLE": "Password generator API",
    "DESCRIPTION": "Справочник правил сайтов и шифртекст одноразовых ссылок. Паролей не принимает.",
    "VERSION": "1.0.0",
    "SERVE_INCLUDE_SCHEMA": False,
}

# Ограничение размера тела (ТЗ §11.2: API-04 ≤ 8 КБ; общий предел чуть выше).
DATA_UPLOAD_MAX_MEMORY_SIZE = 16 * 1024

# Заголовки безопасности (НФТ-БЕЗ-04). CSP/HSTS на проде дублируются на обратном прокси.
SECURE_CONTENT_TYPE_NOSNIFF = True
SECURE_REFERRER_POLICY = "no-referrer"
SECURE_CROSS_ORIGIN_OPENER_POLICY = "same-origin"
X_FRAME_OPTIONS = "DENY"
SESSION_COOKIE_HTTPONLY = True
if IS_DEPLOYED:
    SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
    SECURE_SSL_REDIRECT = os.environ.get("DJANGO_SSL_REDIRECT", "1") == "1"
    SECURE_HSTS_SECONDS = int(os.environ.get("DJANGO_HSTS_SECONDS", "31536000"))
    SECURE_HSTS_INCLUDE_SUBDOMAINS = True
    SECURE_HSTS_PRELOAD = os.environ.get("DJANGO_HSTS_PRELOAD", "0") == "1"
    SESSION_COOKIE_SECURE = True
    CSRF_COOKIE_SECURE = True

# Логи без тел запросов и без query (ТЗ §11.2, ИНВ-02): фильтр вырезает request-объекты и query.
LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "filters": {"redact": {"()": "api.logging.RedactingFilter"}},
    "formatters": {"plain": {"format": "%(asctime)s %(levelname)s %(name)s %(message)s"}},
    "handlers": {
        "console": {
            "class": "logging.StreamHandler",
            "formatter": "plain",
            "filters": ["redact"],
        }
    },
    "root": {"handlers": ["console"], "level": os.environ.get("DJANGO_LOG_LEVEL", "INFO")},
    "loggers": {"django.request": {"level": "ERROR"}, "django.server": {"level": "WARNING"}},
}
