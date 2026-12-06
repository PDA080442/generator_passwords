from drf_spectacular.utils import extend_schema, inline_serializer
from rest_framework import serializers
from rest_framework.decorators import api_view, throttle_classes
from rest_framework.request import Request
from rest_framework.response import Response

from .throttling import HealthThrottle


@extend_schema(
    responses=inline_serializer("Health", fields={"status": serializers.CharField()}),
    summary="API-01: проверка живости",
)
@api_view(["GET"])
@throttle_classes([HealthThrottle])
def health(request: Request) -> Response:
    response = Response({"status": "ok"})
    response["Cache-Control"] = "no-store"
    return response
