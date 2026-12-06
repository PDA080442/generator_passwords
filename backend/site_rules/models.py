"""Справочник проверенных правил сайтов (ФТ-19, ТЗ §10.3).

Источник истины — YAML-карточки `docs/site-rules/<slug>.yml` (ДТ-02); в БД попадают командой
`manage.py load_site_rules`. Публикация без источника и даты проверки невозможна (CHECK).
"""

from django.db import models
from django.db.models import Q


class SiteRule(models.Model):
    slug = models.SlugField(max_length=64, unique=True)
    service_name_ru = models.CharField(max_length=128)
    service_name_en = models.CharField(max_length=128)
    service_url = models.URLField(max_length=300)
    rule = models.JSONField()
    source_url = models.URLField(max_length=500)
    source_quote = models.TextField()
    source_attachment = models.CharField(max_length=300, blank=True, default="")
    verified_on = models.DateField()
    verified_by = models.CharField(max_length=128)
    is_published = models.BooleanField(default=False)
    # Служебный комментарий админки (ФТ-27.2); в API не отдаётся.
    admin_note = models.TextField(blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["slug"]
        constraints = [
            models.CheckConstraint(
                condition=~Q(source_url="") & Q(verified_on__isnull=False) & ~Q(verified_by=""),
                name="site_rule_source_and_date_required",
            ),
            models.CheckConstraint(condition=~Q(slug=""), name="site_rule_slug_not_empty"),
        ]

    def __str__(self) -> str:
        return self.slug
