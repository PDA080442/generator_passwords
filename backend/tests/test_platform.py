import json
import logging

import pytest
from django.contrib.auth.models import User
from django.test import override_settings

from api.logging import RedactingFilter
from secure_links.models import SecureLink

pytestmark = pytest.mark.django_db


class TestAdmin:
    @pytest.fixture
    def admin_client(self, client):
        user = User.objects.create_superuser("root", "root@example.test", "pw-for-tests-only-123")
        client.force_login(user)
        return client

    def test_default_admin_path_is_closed(self, client):
        assert client.get("/admin/").status_code == 404

    def test_secure_links_admin_shows_only_aggregates(self, admin_client, client_api, link_payload):
        payload = link_payload()
        link_id = client_api.post("/api/v1/secure-links/", payload, format="json").json()["id"]
        r = admin_client.get("/gp-admin/secure_links/securelink/")
        assert r.status_code == 200
        html = r.content.decode()
        assert "active=1" in html
        assert link_id not in html
        assert payload["ciphertext"][:16] not in html
        # Карточки записи нет (нельзя увидеть шифртекст или id).
        detail = admin_client.get(f"/gp-admin/secure_links/securelink/{link_id}/change/")
        assert detail.status_code in (302, 403, 404)
        assert admin_client.get("/gp-admin/secure_links/securelink/add/").status_code == 403

    def test_site_rules_admin_is_publication_only(self, admin_client):
        assert admin_client.get("/gp-admin/site_rules/siterule/").status_code == 200
        assert admin_client.get("/gp-admin/site_rules/siterule/add/").status_code == 403


class TestCspReport:
    URL = "/api/v1/csp-report/"

    def test_strips_query_and_fragment(self, client_api, caplog):
        report = {
            "csp-report": {
                "document-uri": "https://site.test/s/abc?x=1#k=SECRETKEY",
                "blocked-uri": "https://evil.test/a.js?token=SECRETTOKEN",
                "violated-directive": "script-src",
                "script-sample": "SECRETSAMPLE",
                "original-policy": "default-src 'self'",
            }
        }
        with caplog.at_level(logging.WARNING, logger="csp"):
            r = client_api.generic(
                "POST", self.URL, json.dumps(report), content_type="application/csp-report"
            )
        assert r.status_code == 204
        text = caplog.text
        assert "https://site.test/s/abc" in text and "https://evil.test/a.js" in text
        for secret in ("SECRETKEY", "SECRETTOKEN", "SECRETSAMPLE", "?x=1"):
            assert secret not in text

    def test_reports_api_format(self, client_api):
        body = [{"type": "csp-violation", "body": {"documentURL": "https://site.test/?q=1"}}]
        r = client_api.generic(
            "POST", self.URL, json.dumps(body), content_type="application/reports+json"
        )
        assert r.status_code == 204

    def test_too_large(self, client_api):
        r = client_api.generic("POST", self.URL, "x" * 9000, content_type="application/csp-report")
        assert r.status_code == 413

    def test_garbage_is_ignored(self, client_api):
        r = client_api.generic("POST", self.URL, "not json", content_type="application/csp-report")
        assert r.status_code == 204


def test_redacting_filter_removes_query_and_request():
    record = logging.LogRecord(
        "django.request",
        logging.WARNING,
        __file__,
        1,
        "Not Found: %s",
        ("/api/v1/x?token=SECRET#k=KEY",),
        None,
    )
    record.request = object()
    assert RedactingFilter().filter(record) is True
    assert record.getMessage() == "Not Found: /api/v1/x"
    assert record.request is None


def test_unknown_api_path_is_problem_json(client):
    r = client.get("/api/v1/does-not-exist/")
    assert r.status_code == 404
    assert r["Content-Type"] == "application/problem+json"


@override_settings(DEBUG=False)
def test_api_responses_never_set_cookies(client_api, link_payload):
    responses = [
        client_api.get("/api/v1/health/"),
        client_api.get("/api/v1/site-rules/"),
        client_api.post("/api/v1/secure-links/", link_payload(), format="json"),
        client_api.get("/api/v1/schema/"),
    ]
    for r in responses:
        assert not r.cookies, r.wsgi_request.path
    assert SecureLink.objects.count() == 1


def _manage(*args, **env):
    import os
    import subprocess
    import sys
    from pathlib import Path

    base = {k: v for k, v in os.environ.items() if not k.startswith("DJANGO_")}
    base.update(env)
    return subprocess.run(  # noqa: S603 — фиксированная команда manage.py
        [sys.executable, "manage.py", *args],
        cwd=Path(__file__).resolve().parent.parent,
        env=base,
        capture_output=True,
        text=True,
        timeout=120,
    )


STAGING = {
    "DJANGO_ENV": "staging",
    "DJANGO_SECRET_KEY": "s" * 10 + "-not-a-real-secret-" + "x9Qz" * 10,
    "DJANGO_ALLOWED_HOSTS": "staging.example.test",
    "DATABASE_URL": "postgres://gp@127.0.0.1:1/gp",
    "DJANGO_HSTS_PRELOAD": "1",
}


def test_check_deploy_on_staging_config():
    r = _manage(
        "check", "--deploy", "--fail-level", "WARNING", DJANGO_ADMIN_PATH="ops-panel", **STAGING
    )
    assert r.returncode == 0, r.stderr + r.stdout


def test_staging_refuses_default_admin_path():
    for value in (None, "admin", "/admin/"):
        env = dict(STAGING)
        if value is not None:
            env["DJANGO_ADMIN_PATH"] = value
        r = _manage("check", **env)
        assert r.returncode != 0
        assert "DJANGO_ADMIN_PATH" in r.stderr
