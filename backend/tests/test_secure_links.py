import base64
import json
import threading
from datetime import timedelta

import pytest
from django.core.management import call_command
from django.core.management.base import CommandError
from django.db import IntegrityError, connection, connections, transaction
from django.utils import timezone

from api.throttling import SecureLinkCreateBurst, SecureLinkMeta, SecureLinkOpen
from secure_links import services
from secure_links.models import SecureLink

from .conftest import b64u

API = "/api/v1/secure-links/"


def create(client, payload):
    return client.post(API, payload, format="json")


def open_(client, link_id):
    return client.post(f"{API}{link_id}/open")


def raw_row(link_id):
    with connection.cursor() as cur:
        cur.execute(
            "SELECT status, ciphertext IS NULL, iv IS NULL "  # noqa: S608 — имя таблицы из модели
            f"FROM {SecureLink._meta.db_table} WHERE id = %s",
            [link_id],
        )
        return cur.fetchone()


def age(link_id, *, created_ago, expires_ago):
    now = timezone.now()
    SecureLink.objects.filter(id=link_id).update(
        created_at=now - created_ago, expires_at=now - expires_ago
    )


pytestmark = pytest.mark.django_db


class TestCreate:
    def test_create_returns_id_and_expiry_only(self, client_api, link_payload):
        before = timezone.now()
        r = create(client_api, link_payload())
        assert r.status_code == 201
        body = r.json()
        assert set(body) == {"id", "expires_at"}
        assert len(body["id"]) == 22
        link = SecureLink.objects.get(id=body["id"])
        assert link.status == "active" and link.burn_after_read is True
        assert (
            timedelta(hours=23, minutes=59)
            < link.expires_at - before
            <= timedelta(hours=24, seconds=5)
        )
        assert not r.cookies
        assert r["Cache-Control"] == "no-store"
        assert r["Referrer-Policy"] == "no-referrer"
        assert r["X-Robots-Tag"] == "noindex"

    @pytest.mark.parametrize("ttl", [3600, 86400, 604800])
    def test_allowed_ttls(self, client_api, link_payload, ttl):
        assert create(client_api, link_payload(ttl_seconds=ttl)).status_code == 201

    @pytest.mark.parametrize(
        ("override", "field"),
        [
            ({"iv": b64u(b"x" * 11)}, "iv"),
            ({"iv": b64u(b"x" * 16)}, "iv"),
            ({"iv": "not base64!"}, "iv"),
            ({"iv": b64u(b"x" * 12) + "="}, "iv"),
            ({"alg": "A128GCM"}, "alg"),
            ({"alg": "none"}, "alg"),
            ({"v": 2}, "v"),
            ({"ttl_seconds": 100}, "ttl_seconds"),
            ({"ttl_seconds": 604801}, "ttl_seconds"),
            ({"ttl_seconds": 30 * 86400}, "ttl_seconds"),
            ({"ciphertext": b64u(b"x" * 4097)}, "ciphertext"),
            ({"ciphertext": b64u(b"x" * 8)}, "ciphertext"),
            ({"ciphertext": ""}, "ciphertext"),
        ],
    )
    def test_validation_rejects(self, client_api, link_payload, override, field):
        payload = link_payload(**override)
        r = create(client_api, payload)
        assert r.status_code == 400
        assert r["Content-Type"] == "application/problem+json"
        body = r.json()
        assert body["code"] == "invalid" and body["status"] == 400
        assert field in body["errors"]
        # Ошибка не повторяет присланные значения.
        for value in (payload["iv"], payload["ciphertext"]):
            if len(value) > 8:
                assert value not in json.dumps(body)
        assert SecureLink.objects.count() == 0

    @pytest.mark.parametrize("extra", ["key", "password", "fragment", "plaintext", "k"])
    def test_unknown_fields_rejected(self, client_api, link_payload, extra):
        r = create(client_api, link_payload(**{extra: "should-never-be-accepted"}))
        assert r.status_code == 400
        assert "should-never-be-accepted" not in r.content.decode()
        assert SecureLink.objects.count() == 0

    def test_body_too_large(self, client_api, link_payload):
        r = create(client_api, link_payload(ciphertext="A" * 9000))
        assert r.status_code == 413
        assert r.json()["code"] == "payload_too_large"

    def test_non_object_body(self, client_api):
        r = client_api.post(API, [1, 2], format="json")
        assert r.status_code == 400

    def test_only_post(self, client_api):
        assert client_api.get(API).status_code == 405


class TestOpen:
    def test_open_is_post_only(self, client_api, link_payload):
        link_id = create(client_api, link_payload()).json()["id"]
        assert client_api.get(f"{API}{link_id}/open").status_code == 405
        assert client_api.head(f"{API}{link_id}/open").status_code == 405
        # GET (как у предпросмотрщика ссылок) не сжёг ссылку.
        assert SecureLink.objects.get(id=link_id).status == "active"

    def test_burn_after_read_and_tombstone(self, client_api, link_payload):
        payload = link_payload()
        link_id = create(client_api, payload).json()["id"]
        r = open_(client_api, link_id)
        assert r.status_code == 200
        body = r.json()
        assert body["ciphertext"] == payload["ciphertext"] and body["iv"] == payload["iv"]
        assert body["burn_after_read"] is True and body["v"] == 1 and body["alg"] == "A256GCM"
        assert r["Cache-Control"] == "no-store" and r["Referrer-Policy"] == "no-referrer"
        # Надгробие: запись есть, шифртекст и iv обнулены (проверка по SQL, ПР-22.6).
        assert raw_row(link_id) == ("consumed", True, True)
        again = open_(client_api, link_id)
        assert again.status_code == 410
        assert again.json()["code"] == "already_opened"
        assert "ciphertext" not in again.json()
        meta = client_api.get(f"{API}{link_id}/meta/").json()
        assert meta["status"] == "consumed"

    def test_burn_happens_on_fetch_regardless_of_decryption(self, client_api, link_payload):
        # О-11: сервер не знает, расшифровал ли клиент; выдача = сгорание.
        link_id = create(client_api, link_payload()).json()["id"]
        assert open_(client_api, link_id).status_code == 200
        assert open_(client_api, link_id).status_code == 410

    def test_non_burn_can_be_opened_repeatedly(self, client_api, link_payload):
        payload = link_payload(burn_after_read=False)
        link_id = create(client_api, payload).json()["id"]
        for _ in range(3):
            r = open_(client_api, link_id)
            assert r.status_code == 200 and r.json()["ciphertext"] == payload["ciphertext"]
        assert raw_row(link_id) == ("active", False, False)

    def test_uniform_not_found(self, client_api, link_payload):
        missing = open_(client_api, "A" * 22)
        malformed = open_(client_api, "short")
        link_id = create(client_api, link_payload()).json()["id"]
        age(link_id, created_ago=timedelta(days=2), expires_ago=timedelta(days=1))
        expired = open_(client_api, link_id)
        bodies = [r.json() for r in (missing, malformed, expired)]
        assert {r.status_code for r in (missing, malformed, expired)} == {404}
        assert bodies[0] == bodies[1] == bodies[2]
        assert bodies[0]["code"] == "not_found_or_expired"

    def test_expiry_clears_data(self, client_api, link_payload):
        link_id = create(client_api, link_payload(burn_after_read=False)).json()["id"]
        age(link_id, created_ago=timedelta(hours=2), expires_ago=timedelta(seconds=1))
        assert client_api.get(f"{API}{link_id}/meta/").status_code == 404
        assert open_(client_api, link_id).status_code == 404
        assert raw_row(link_id) == ("expired", True, True)

    def test_tombstone_after_expiry_is_not_found(self, client_api, link_payload):
        link_id = create(client_api, link_payload()).json()["id"]
        assert open_(client_api, link_id).status_code == 200
        SecureLink.objects.filter(id=link_id).update(
            created_at=timezone.now() - timedelta(days=2),
            expires_at=timezone.now() - timedelta(days=1),
            consumed_at=timezone.now() - timedelta(days=1, hours=1),
        )
        assert open_(client_api, link_id).status_code == 404
        assert client_api.get(f"{API}{link_id}/meta/").status_code == 404


class TestMeta:
    def test_meta_does_not_change_state(self, client_api, link_payload):
        link_id = create(client_api, link_payload()).json()["id"]
        for _ in range(3):
            r = client_api.get(f"{API}{link_id}/meta/")
            assert r.status_code == 200
            assert set(r.json()) == {"status", "expires_at", "burn_after_read"}
            assert r.json()["status"] == "active"
        assert raw_row(link_id) == ("active", False, False)
        assert open_(client_api, link_id).status_code == 200

    def test_meta_unknown(self, client_api):
        r = client_api.get(f"{API}{'B' * 22}/meta/")
        assert r.status_code == 404 and r.json()["code"] == "not_found_or_expired"


@pytest.mark.django_db(transaction=True)
def test_concurrent_burn_open_exactly_one_success(link_payload):
    """ПР-API-03: гонка открытий burn-ссылки — ровно один успех."""
    link = services.create_link(
        ciphertext=b"c" * 144,
        iv=b"i" * 12,
        v=1,
        alg="A256GCM",
        ttl_seconds=3600,
        burn_after_read=True,
    )
    results: list[str] = []
    barrier = threading.Barrier(8)

    def worker():
        try:
            barrier.wait()
            services.open_link(link.id)
            results.append("ok")
        except services.LinkAlreadyOpened:
            results.append("gone")
        except services.LinkNotFound:
            results.append("missing")
        finally:
            connections.close_all()

    threads = [threading.Thread(target=worker) for _ in range(8)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    assert results.count("ok") == 1
    assert results.count("gone") == 7


class TestThrottling:
    def test_create_throttled_with_retry_after(self, client_api, link_payload, monkeypatch):
        monkeypatch.setattr(SecureLinkCreateBurst, "rate", "3/min", raising=False)
        codes = [create(client_api, link_payload()).status_code for _ in range(4)]
        assert codes == [201, 201, 201, 429]
        r = create(client_api, link_payload())
        assert r.status_code == 429
        assert int(r["Retry-After"]) > 0
        assert r.json()["code"] == "throttled"

    def test_open_bruteforce_throttled(self, client_api, monkeypatch):
        monkeypatch.setattr(SecureLinkOpen, "rate", "5/min", raising=False)
        codes = [
            open_(client_api, b64u(bytes([i]) * 16)[:22].ljust(22, "A")).status_code
            for i in range(7)
        ]
        assert codes[:5] == [404] * 5 and codes[5:] == [429, 429]

    def test_meta_throttled(self, client_api, monkeypatch):
        monkeypatch.setattr(SecureLinkMeta, "rate", "2/min", raising=False)
        codes = [client_api.get(f"{API}{'C' * 22}/meta/").status_code for _ in range(3)]
        assert codes == [404, 404, 429]


class TestDatabaseInvariants:
    def test_table_has_no_forbidden_columns(self):
        """ИНВ-13, ДАН-02, ТСТ-07: в таблице нет полей ключа, пароля, IP, UA, пользователя."""
        with connection.cursor() as cur:
            cols = [
                c.name
                for c in connection.introspection.get_table_description(
                    cur, SecureLink._meta.db_table
                )
            ]
        assert set(cols) == {
            "id",
            "ciphertext",
            "iv",
            "alg",
            "v",
            "burn_after_read",
            "status",
            "created_at",
            "expires_at",
            "consumed_at",
        }
        forbidden = (
            "key",
            "password",
            "secret",
            "plain",
            "fragment",
            "ip",
            "agent",
            "user",
            "hash",
        )
        tokens = {t for c in cols for t in c.split("_")}
        assert tokens.isdisjoint(forbidden)

    def _make(self, **kw):
        now = timezone.now()
        base = dict(
            id="x" * 22,
            ciphertext=b"c" * 32,
            iv=b"i" * 12,
            created_at=now,
            expires_at=now + timedelta(hours=1),
        )
        base.update(kw)
        with transaction.atomic():
            SecureLink.objects.create(**base)

    @pytest.mark.parametrize(
        "kw",
        [
            {"ciphertext": None},
            {"iv": None},
            {"iv": b"i" * 11},
            {"ciphertext": b"c" * 4097},
            {"status": "consumed", "consumed_at": timezone.now()},  # шифртекст не обнулён
            {"status": "bogus"},
            {"alg": "A128GCM"},
            {"expires_at": timezone.now() + timedelta(days=7, minutes=5)},
            {"expires_at": timezone.now() - timedelta(minutes=5)},
            {"status": "consumed", "ciphertext": None, "iv": None},  # нет consumed_at
        ],
    )
    def test_check_constraints(self, kw):
        with pytest.raises(IntegrityError):
            self._make(**kw)

    def test_valid_row(self):
        self._make()
        assert SecureLink.objects.count() == 1


class TestCommands:
    def test_purge(self, link_payload, client_api):
        ids = [create(client_api, link_payload()).json()["id"] for _ in range(3)]
        age(ids[0], created_ago=timedelta(days=2), expires_ago=timedelta(days=1))
        open_(client_api, ids[1])
        SecureLink.objects.filter(id=ids[1]).update(
            created_at=timezone.now() - timedelta(days=2),
            expires_at=timezone.now() - timedelta(hours=1),
            consumed_at=timezone.now() - timedelta(days=1),
        )
        call_command("purge_secure_links")
        assert list(SecureLink.objects.values_list("id", flat=True)) == [ids[2]]

    def test_expire_all_requires_confirmation(self, link_payload, client_api):
        link_id = create(client_api, link_payload()).json()["id"]
        with pytest.raises(CommandError):
            call_command("expire_all_secure_links")
        call_command("expire_all_secure_links", "--yes")
        assert raw_row(link_id) == ("expired", True, True)
        assert open_(client_api, link_id).status_code == 404


def test_ids_are_unique_and_urlsafe():
    ids = {SecureLink._meta.get_field("id").default() for _ in range(2000)}
    assert len(ids) == 2000
    assert all(len(i) == 22 and base64.urlsafe_b64decode(i + "==") for i in ids)
