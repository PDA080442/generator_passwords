"""ПР-22.3 / ТСТ-06 (Э9.1): журналы Django не содержат шифртекст, IV и прочие тела запросов.

Перехватываются все логгеры на уровне DEBUG при обычных и ошибочных сценариях API. Проверка
логов веб-сервера (Caddy: без query/заголовков) — deploy/tests/caddy-headers-local.sh.
"""

import logging

import pytest

from .conftest import b64u

API = "/api/v1/secure-links/"
pytestmark = pytest.mark.django_db


def _all_log_text(caplog) -> str:
    parts = [caplog.text]
    for rec in caplog.records:
        parts.append(rec.getMessage())
        parts.append(repr(rec.args))
        parts.append(repr(getattr(rec, "request", "")))
        parts.append(repr(rec.__dict__))
    return "\n".join(parts)


def test_api_flows_do_not_log_payloads(client_api, link_payload, caplog):
    # Строже прода: всё на DEBUG и сырые записи (до RedactingFilter обработчика console).
    caplog.set_level(logging.DEBUG)
    caplog.set_level(logging.DEBUG, logger="django.request")
    marker_ct = b64u(b"E9-log-marker-ciphertext-" + b"x" * 100)
    marker_iv = b64u(b"E9-iv-mark12")
    secrets = [marker_ct, marker_iv, "E9-unknown-field-secret", "E9-bad-alg-secret"]

    ok = client_api.post(API, link_payload(ciphertext=marker_ct, iv=marker_iv), format="json")
    assert ok.status_code == 201
    link_id = ok.json()["id"]
    assert client_api.get(f"{API}{link_id}/meta/").status_code == 200
    assert client_api.post(f"{API}{link_id}/open").status_code == 200
    assert client_api.post(f"{API}{link_id}/open").status_code == 410  # сожжена
    # Ошибочные тела: значения не должны попасть в журнал даже как часть ошибки валидации.
    bad = [
        link_payload(ciphertext=marker_ct, alg="E9-bad-alg-secret"),
        {**link_payload(ciphertext=marker_ct), "note": "E9-unknown-field-secret"},
        link_payload(ciphertext=marker_ct + "!!", iv=marker_iv),
        link_payload(ciphertext=marker_ct * 400),
    ]
    for body in bad:
        assert client_api.post(API, body, format="json").status_code in (400, 413)
    assert (
        client_api.post(
            API, data=f'{{"ciphertext": "{marker_ct}"', content_type="application/json"
        ).status_code
        == 400
    )
    assert client_api.post(f"{API}nonexistent-link-id/open").status_code == 404

    # Перехват работает: на DEBUG 4xx пишутся логгером django.request.
    assert any(r.name == "django.request" for r in caplog.records)
    text = _all_log_text(caplog)
    for s in secrets:
        assert s not in text, f"secret marker leaked into logs: {s[:12]}…"
