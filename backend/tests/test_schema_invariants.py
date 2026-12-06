"""ИНВ-02 / ИНВ-12: в OpenAPI-схеме нет полей, принимающих пароль, ключ, fragment, префикс хеша."""

import re

from drf_spectacular.generators import SchemaGenerator

FORBIDDEN_FIELD = re.compile(
    r"(password|passphrase|secret|plaintext|pin|key|fragment|hash_?prefix|hash_?suffix|sha1)",
    re.IGNORECASE,
)


def _walk(node, path=""):
    if isinstance(node, dict):
        for k, v in node.items():
            if k == "properties" and isinstance(v, dict):
                for name in v:
                    yield f"{path}.{name}", name
            yield from _walk(v, f"{path}.{k}")
    elif isinstance(node, list):
        for i, v in enumerate(node):
            yield from _walk(v, f"{path}[{i}]")


def test_schema_has_no_secret_fields():
    schema = SchemaGenerator().get_schema(request=None, public=True)
    offenders = [p for p, name in _walk(schema) if FORBIDDEN_FIELD.search(name)]
    assert offenders == [], offenders


def test_schema_has_only_known_paths():
    schema = SchemaGenerator().get_schema(request=None, public=True)
    assert set(schema["paths"]) == {"/api/v1/health/"}
