"""Проверка здоровья для Docker/systemd/мониторинга (ДЕП-16, API-01).

`python manage.py healthcheck` — GET API-01 у запущенного gunicorn по адресу контейнера, с Host из
ALLOWED_HOSTS и `X-Forwarded-Proto: https` (как за Caddy), плюс проверка соединения с БД.
Выводит только «ok»/краткую причину: без URL БД, заголовков и тел.
"""

import json
import urllib.error
import urllib.request

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.db import connection


class Command(BaseCommand):
    help = "Exit non-zero unless API-01 answers ok and the database is reachable."

    def add_arguments(self, parser):
        parser.add_argument("--url", default="http://127.0.0.1:8000/api/v1/health/")
        parser.add_argument("--no-http", action="store_true", help="only check the database")
        parser.add_argument("--timeout", type=float, default=3.0)

    def handle(self, *args, url, no_http, timeout, **options):
        try:
            connection.ensure_connection()
            with connection.cursor() as cur:
                cur.execute("SELECT 1")
        except Exception as exc:  # noqa: BLE001 — причина без деталей подключения
            raise CommandError(f"database: {type(exc).__name__}") from None
        if not no_http:
            host = next((h for h in settings.ALLOWED_HOSTS if h and not h.startswith(".")), "")
            headers = {"X-Forwarded-Proto": "https"}
            if host and host != "*":
                headers["Host"] = host
            req = urllib.request.Request(url, headers=headers)  # noqa: S310 — свой адрес
            try:
                with urllib.request.urlopen(req, timeout=timeout) as resp:  # noqa: S310
                    body = json.loads(resp.read(256))
            except (urllib.error.URLError, OSError, ValueError) as exc:
                raise CommandError(f"http: {type(exc).__name__}") from None
            if body != {"status": "ok"}:
                raise CommandError("http: unexpected body")
        self.stdout.write("ok")
