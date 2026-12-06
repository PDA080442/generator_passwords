"""Массовое истечение (ДАН-05): выполняется после ЛЮБОГО восстановления БД из бэкапа."""

from django.core.management.base import BaseCommand, CommandError

from secure_links.services import expire_all


class Command(BaseCommand):
    help = "Expire ALL active secure links (after a database restore)."

    def add_arguments(self, parser):
        parser.add_argument("--yes", action="store_true", help="confirm mass expiration")

    def handle(self, *args, yes=False, **options):
        if not yes:
            raise CommandError("refusing without --yes: this expires every active link")
        self.stdout.write(f"secure links expired: {expire_all()}")
