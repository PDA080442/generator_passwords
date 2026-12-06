from django.contrib import admin
from django.utils.html import format_html

from .models import SiteRule


@admin.register(SiteRule)
class SiteRuleAdmin(admin.ModelAdmin):
    """Правила редактируются в YAML-карточках (ДТ-02).

    В админке — только публикация и комментарий.
    """

    list_display = ("slug", "service_name_ru", "verified_on", "source_link", "is_published")
    list_filter = ("is_published",)
    search_fields = ("slug", "service_name_ru", "service_name_en")
    fields = (
        "slug",
        "service_name_ru",
        "service_name_en",
        "service_url",
        "rule",
        "source_url",
        "source_quote",
        "source_attachment",
        "verified_on",
        "verified_by",
        "is_published",
        "admin_note",
        "updated_at",
    )
    actions = ("publish", "unpublish")

    def get_readonly_fields(self, request, obj=None):
        return [f for f in self.fields if f not in ("is_published", "admin_note")]

    @admin.display(description="Источник")
    def source_link(self, obj):
        return format_html(
            '<a href="{}" rel="noreferrer noopener" target="_blank">источник</a>', obj.source_url
        )

    @admin.action(description="Опубликовать")
    def publish(self, request, queryset):
        queryset.update(is_published=True)

    @admin.action(description="Снять с публикации")
    def unpublish(self, request, queryset):
        queryset.update(is_published=False)

    def has_add_permission(self, request):
        return False

    def has_delete_permission(self, request, obj=None):
        return False
