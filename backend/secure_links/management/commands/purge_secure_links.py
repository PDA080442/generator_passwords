"""Фоновая очистка (ФТ-22.10, ДЕП-14).

Истёкшие active → expired, затем удаление всего с истёкшим сроком.
"""

from django.core.management.base import BaseCommand

from secure_links.services import purge


class Command(BaseCommand):
    help = "Expire and delete secure links whose TTL has passed (run periodically)."

    def handle(self, *args, **options):
        expired, deleted = purge()
        self.stdout.write(f"secure links: expired={expired} deleted={deleted}")
