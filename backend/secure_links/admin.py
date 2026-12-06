from django.contrib import admin
from django.db.models import Count

from .models import SecureLink


@admin.register(SecureLink)
class SecureLinkAdmin(admin.ModelAdmin):
    """Только агрегаты (ФТ-27.3): нет id, нет шифртекста, нет карточки записи, нет изменений."""

    list_display = ("status", "burn_after_read", "created_at", "expires_at")
    list_display_links = None
    list_filter = ("status", "burn_after_read")
    fields = ()
    exclude = ("ciphertext", "iv", "id")
    show_full_result_count = True

    def get_queryset(self, request):
        return super().get_queryset(request).defer("ciphertext", "iv")

    def changelist_view(self, request, extra_context=None):
        stats = SecureLink.objects.values("status").annotate(n=Count("id")).order_by("status")
        extra_context = {
            **(extra_context or {}),
            "title": "Одноразовые ссылки — агрегаты: "
            + ", ".join(f"{s['status']}={s['n']}" for s in stats),
        }
        return super().changelist_view(request, extra_context)

    def has_view_permission(self, request, obj=None):
        return obj is None and super().has_view_permission(request)

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False
