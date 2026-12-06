"""ИНВ-02 / ИНВ-12, ПР-API-02: в OpenAPI нет полей/эндпоинтов для пароля, ключа, fragment, хеша."""

import re
from pathlib import Path

import yaml
from django.core.management import call_command
from drf_spectacular.generators import SchemaGenerator

# Приложение Г ТЗ + дополнительные формы.
FORBIDDEN = re.compile(
    r"(password|passphrase|secret|plaintext|^pin$|key|fragment|hash|prefix|suffix|ssid|settings|"
    r"^ip$|user_?agent)",
    re.IGNORECASE,
)
SCHEMA_FILE = Path(__file__).resolve().parent.parent / "openapi.yaml"


def _schema():
    return SchemaGenerator().get_schema(request=None, public=True)


def _names(node):
    if isinstance(node, dict):
        for k, v in node.items():
            if k == "properties" and isinstance(v, dict):
                yield from v
            if k == "parameters" and isinstance(v, list):
                yield from (p.get("name", "") for p in v if isinstance(p, dict))
            yield from _names(v)
    elif isinstance(node, list):
        for v in node:
            yield from _names(v)


def test_schema_has_no_secret_fields():
    names = set(_names(_schema()))
    assert names, "schema has no properties at all?"
    assert sorted(n for n in names if FORBIDDEN.search(n)) == []


def test_schema_paths():
    assert set(_schema()["paths"]) == {
        "/api/v1/health/",
        "/api/v1/site-rules/",
        "/api/v1/site-rules/{slug}/",
        "/api/v1/secure-links/",
        "/api/v1/secure-links/{link_id}/meta/",
        "/api/v1/secure-links/{link_id}/open",
        "/api/v1/csp-report/",
    }


def test_no_path_segment_carries_secrets():
    for path in _schema()["paths"]:
        assert not FORBIDDEN.search(path.replace("site-rules", "")), path


def test_open_is_post_only():
    ops = _schema()["paths"]["/api/v1/secure-links/{link_id}/open"]
    assert set(ops) - {"parameters"} == {"post"}


def test_committed_schema_is_up_to_date(tmp_path):
    out = tmp_path / "openapi.yaml"
    call_command("spectacular", "--file", str(out), "--validate")
    assert yaml.safe_load(out.read_text()) == yaml.safe_load(SCHEMA_FILE.read_text()), (
        "run: uv run python manage.py spectacular --file openapi.yaml"
    )
