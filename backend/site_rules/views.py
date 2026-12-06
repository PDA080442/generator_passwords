import hashlib

from django.db.models import Count, Max
from drf_spectacular.utils import OpenApiResponse, extend_schema
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from api.problems import ProblemError
from api.throttling import SiteRulesThrottle

from .models import SiteRule
from .serializers import SiteRuleSerializer

CACHE_CONTROL = "public, max-age=300"


def _etag(*parts) -> str:
    return '"' + hashlib.sha256("|".join(map(str, parts)).encode()).hexdigest()[:32] + '"'


def _not_modified(request: Request, etag: str) -> bool:
    header = request.headers.get("If-None-Match", "")
    return etag in [t.strip() for t in header.split(",")] or header.strip() == "*"


def _cached(request: Request, etag: str, build) -> Response:
    if _not_modified(request, etag):
        response = Response(status=304)
    else:
        response = Response(build())
    response["ETag"] = etag
    response["Cache-Control"] = CACHE_CONTROL
    return response


class SiteRuleListView(APIView):
    throttle_classes = [SiteRulesThrottle]

    @extend_schema(
        summary="API-02: опубликованные правила сайтов", responses=SiteRuleSerializer(many=True)
    )
    def get(self, request: Request) -> Response:
        qs = SiteRule.objects.filter(is_published=True)
        agg = qs.aggregate(n=Count("id"), last=Max("updated_at"), ids=Max("id"))
        etag = _etag("list", agg["n"], agg["last"], agg["ids"])
        return _cached(request, etag, lambda: SiteRuleSerializer(qs, many=True).data)


class SiteRuleDetailView(APIView):
    throttle_classes = [SiteRulesThrottle]

    @extend_schema(
        summary="API-03: одно опубликованное правило",
        responses={200: SiteRuleSerializer, 404: OpenApiResponse(description="problem+json")},
    )
    def get(self, request: Request, slug: str) -> Response:
        rule = SiteRule.objects.filter(slug=slug, is_published=True).first()
        if rule is None:
            raise ProblemError(404, "not_found", "Правило не найдено.")
        etag = _etag("detail", rule.slug, rule.updated_at)
        return _cached(request, etag, lambda: SiteRuleSerializer(rule).data)
