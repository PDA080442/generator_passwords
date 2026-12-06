import base64
import os

import pytest
from django.core.cache import cache
from rest_framework.test import APIClient


@pytest.fixture(autouse=True)
def _clear_cache():
    # Счётчики throttling живут в кэше — изолируем тесты.
    cache.clear()
    yield
    cache.clear()


@pytest.fixture
def client_api() -> APIClient:
    return APIClient()


def b64u(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode()


@pytest.fixture
def link_payload():
    """Тело создания ссылки: случайные байты вместо шифртекста (сервер не может отличить)."""

    def make(**overrides):
        body = {
            "v": 1,
            "alg": "A256GCM",
            "iv": b64u(os.urandom(12)),
            "ciphertext": b64u(os.urandom(144)),
            "ttl_seconds": 86400,
            "burn_after_read": True,
        }
        body.update(overrides)
        return body

    return make
