from django.urls import path
from drf_spectacular.views import SpectacularAPIView

from secure_links import views as links
from site_rules import views as rules

from . import csp, views

urlpatterns = [
    path("health/", views.health, name="health"),
    path("schema/", SpectacularAPIView.as_view(), name="schema"),
    path("site-rules/", rules.SiteRuleListView.as_view(), name="site-rules"),
    path("site-rules/<slug:slug>/", rules.SiteRuleDetailView.as_view(), name="site-rule"),
    path("secure-links/", links.SecureLinkCreateView.as_view(), name="secure-link-create"),
    path(
        "secure-links/<str:link_id>/meta/",
        links.SecureLinkMetaView.as_view(),
        name="secure-link-meta",
    ),
    path(
        "secure-links/<str:link_id>/open",
        links.SecureLinkOpenView.as_view(),
        name="secure-link-open",
    ),
    path("csp-report/", csp.CspReportView.as_view(), name="csp-report"),
]
