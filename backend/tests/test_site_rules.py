import shutil
from pathlib import Path

import pytest
import yaml
from django.conf import settings
from django.core.management import call_command
from django.core.management.base import CommandError
from django.db import IntegrityError, transaction

from site_rules.models import SiteRule

API = "/api/v1/site-rules/"
REPO_CARDS = Path(settings.SITE_RULES_DIR)

pytestmark = pytest.mark.django_db


def card(slug="example-service", **overrides):
    data = {
        "slug": slug,
        "service_name_ru": "Пример",
        "service_name_en": "Example",
        "service_url": "https://example.test",
        "rule": {
            "minLength": 8,
            "maxLength": 20,
            "required": ["lower", "upper", "digit"],
            "allowedSpecials": "._?",
            "maxConsecutive": 2,
        },
        "source_url": "https://example.test/help/password",
        "source_quote": "Пароль от 8 до 20 символов…",
        "verified_on": "2026-12-01",
        "verified_by": "test",
    }
    data.update(overrides)
    return {k: v for k, v in data.items() if v is not ...}


@pytest.fixture
def cards_dir(tmp_path):
    for name in ("rule.schema.json", "card.schema.json"):
        shutil.copy(REPO_CARDS / name, tmp_path / name)

    def write(*cards):
        for old in tmp_path.glob("*.yml"):
            old.unlink()
        for c in cards:
            (tmp_path / f"{c['slug']}.yml").write_text(
                yaml.safe_dump(c, allow_unicode=True), encoding="utf-8"
            )
        return tmp_path

    return write


def load(path, *args):
    call_command("load_site_rules", "--path", str(path), *args)


class TestLoadCommand:
    def test_creates_unpublished_and_is_idempotent(self, cards_dir, capsys):
        d = cards_dir(card("a-service"), card("b-service"))
        load(d)
        assert SiteRule.objects.count() == 2
        assert not SiteRule.objects.filter(is_published=True).exists()
        load(d)
        assert "created=0 updated=0 unchanged=2" in capsys.readouterr().out
        assert SiteRule.objects.count() == 2

    def test_update_keeps_publication(self, cards_dir):
        d = cards_dir(card("a-service"))
        load(d)
        SiteRule.objects.update(is_published=True)
        d = cards_dir(card("a-service", rule={"minLength": 10}))
        load(d)
        rule = SiteRule.objects.get()
        assert rule.rule == {"minLength": 10} and rule.is_published

    @pytest.mark.parametrize(
        "overrides",
        [
            {"source_url": ...},
            {"source_url": ""},
            {"source_url": "http://insecure.test"},
            {"verified_on": ...},
            {"verified_on": "not-a-date"},
            {"verified_on": "2999-01-01"},
            {"verified_by": ...},
            {"source_quote": ...},
            {"rule": {"minLength": 0}},
            {"rule": {"unknownKey": 1}},
            {"rule": {"minLength": 20, "maxLength": 8}},
            {"rule": {"required": ["emoji"]}},
            {"password": "nope"},
        ],
    )
    def test_rejects_invalid_card_and_writes_nothing(self, cards_dir, overrides):
        d = cards_dir(card("good-service"), card("bad-service", **overrides))
        with pytest.raises(CommandError):
            load(d)
        assert SiteRule.objects.count() == 0

    def test_file_name_must_match_slug(self, cards_dir):
        d = cards_dir(card("a-service"))
        (d / "a-service.yml").rename(d / "other.yml")
        with pytest.raises(CommandError):
            load(d)

    def test_check_mode_does_not_write(self, cards_dir, capsys):
        load(cards_dir(card()), "--check")
        assert "OK: 1 card(s) valid" in capsys.readouterr().out
        assert SiteRule.objects.count() == 0

    def test_unpublish_missing(self, cards_dir):
        load(cards_dir(card("a-service"), card("b-service")))
        SiteRule.objects.update(is_published=True)
        load(cards_dir(card("a-service")), "--unpublish-missing")
        assert list(SiteRule.objects.filter(is_published=True).values_list("slug", flat=True)) == [
            "a-service"
        ]

    def test_repository_cards_are_valid(self):
        """ПР-19.1: карточки в репозитории проходят проверку (CI content)."""
        call_command("load_site_rules", "--check")

    def test_db_constraint_requires_source(self):
        with pytest.raises(IntegrityError), transaction.atomic():
            SiteRule.objects.create(
                slug="x",
                service_name_ru="x",
                service_name_en="x",
                service_url="https://x.test",
                rule={},
                source_url="",
                source_quote="q",
                verified_on="2026-01-01",
                verified_by="t",
            )


class TestApi:
    def _seed(self, cards_dir):
        load(cards_dir(card("a-service"), card("b-service")))
        SiteRule.objects.filter(slug="a-service").update(is_published=True)

    def test_only_published(self, cards_dir, client_api):
        self._seed(cards_dir)
        r = client_api.get(API)
        assert r.status_code == 200
        assert [x["slug"] for x in r.json()] == ["a-service"]
        item = r.json()[0]
        assert "admin_note" not in item and "is_published" not in item and "id" not in item
        assert item["rule"]["allowedSpecials"] == "._?"
        assert client_api.get(f"{API}a-service/").status_code == 200
        assert client_api.get(f"{API}b-service/").status_code == 404
        assert client_api.get(f"{API}nope/").json()["code"] == "not_found"

    def test_etag_and_cache(self, cards_dir, client_api):
        self._seed(cards_dir)
        r = client_api.get(API)
        etag = r["ETag"]
        assert r["Cache-Control"] == "public, max-age=300"
        r2 = client_api.get(API, HTTP_IF_NONE_MATCH=etag)
        assert r2.status_code == 304 and r2["ETag"] == etag
        SiteRule.objects.filter(slug="b-service").update(is_published=True)
        r3 = client_api.get(API, HTTP_IF_NONE_MATCH=etag)
        assert r3.status_code == 200 and r3["ETag"] != etag
        d = client_api.get(f"{API}a-service/")
        assert client_api.get(f"{API}a-service/", HTTP_IF_NONE_MATCH=d["ETag"]).status_code == 304

    def test_read_only(self, client_api):
        assert client_api.post(API, {}, format="json").status_code == 405


def test_template_card_is_valid(cards_dir):
    d = cards_dir()
    shutil.copy(REPO_CARDS / "_template.yml", d / "example-service.yml")
    call_command("load_site_rules", "--path", str(d), "--check")
