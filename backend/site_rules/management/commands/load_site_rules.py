"""`manage.py load_site_rules` — upsert карточек по slug (ДТ-02, ПР-27.3, ПР-19.5).

Карточка без источника/даты/автора отвергается; при любой ошибке не пишется ничего.
Публикацию меняет только админка: новые записи создаются неопубликованными, у существующих
флаг `is_published` не трогается.
"""

from pathlib import Path

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from site_rules.cards import CardError, load_cards
from site_rules.models import SiteRule

FIELDS = (
    "service_name_ru",
    "service_name_en",
    "service_url",
    "rule",
    "source_url",
    "source_quote",
    "source_attachment",
    "verified_on",
    "verified_by",
)


class Command(BaseCommand):
    help = "Load site password rules from YAML cards (upsert by slug)."

    def add_arguments(self, parser):
        parser.add_argument("--path", type=Path, default=None, help="cards directory")
        parser.add_argument("--check", action="store_true", help="validate only, no DB writes")
        parser.add_argument(
            "--unpublish-missing",
            action="store_true",
            help="unpublish DB records whose card was removed from the repository",
        )

    def handle(self, *args, path=None, check=False, unpublish_missing=False, **options):
        directory = path or settings.SITE_RULES_DIR
        try:
            cards = load_cards(Path(directory))
        except CardError as exc:
            raise CommandError(f"site rules rejected:\n{exc}") from exc
        if check:
            self.stdout.write(f"OK: {len(cards)} card(s) valid")
            return
        created = updated = unchanged = 0
        with transaction.atomic():
            for card in cards:
                values = {f: card.data.get(f) for f in FIELDS}
                values["source_attachment"] = values["source_attachment"] or ""
                obj = SiteRule.objects.filter(slug=card.data["slug"]).first()
                if obj is None:
                    SiteRule.objects.create(slug=card.data["slug"], is_published=False, **values)
                    created += 1
                    continue
                changed = False
                for f, v in values.items():
                    current = getattr(obj, f)
                    if f == "verified_on":
                        current = current.isoformat()
                    if current != v:
                        setattr(obj, f, v)
                        changed = True
                if changed:
                    obj.save()
                    updated += 1
                else:
                    unchanged += 1
            unpublished = 0
            if unpublish_missing:
                slugs = {c.data["slug"] for c in cards}
                unpublished = (
                    SiteRule.objects.exclude(slug__in=slugs)
                    .filter(is_published=True)
                    .update(is_published=False)
                )
        self.stdout.write(
            f"site rules: created={created} updated={updated} unchanged={unchanged} "
            f"unpublished={unpublished}"
        )
