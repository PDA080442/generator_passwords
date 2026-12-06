from django.conf import settings
from django.contrib import admin
from django.urls import include, path

admin.site.site_header = "Генератор паролей — справочники"
admin.site.site_title = "Справочники"

urlpatterns = [
    path("api/v1/", include("api.urls")),
    # Нестандартный путь (ФТ-27.1); доступ по IP-allowlist/VPN — на обратном прокси.
    path(settings.ADMIN_PATH, admin.site.urls),
]

handler404 = "api.problems.api_not_found"
