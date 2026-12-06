from django.conf import settings
from django.core.exceptions import RequestDataTooBig
from drf_spectacular.utils import OpenApiResponse, extend_schema
from rest_framework import status
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from api.problems import ProblemError, not_found_or_expired
from api.throttling import (
    SecureLinkCreateBurst,
    SecureLinkCreateDay,
    SecureLinkMeta,
    SecureLinkOpen,
)

from . import services
from .serializers import (
    LINK_ID,
    SecureLinkCreatedSerializer,
    SecureLinkCreateSerializer,
    SecureLinkMetaSerializer,
    SecureLinkOpenedSerializer,
    b64url_encode,
)

PROBLEM = OpenApiResponse(description="application/problem+json")


def _check_body_size(request: Request) -> None:
    try:
        declared = int(request.META.get("CONTENT_LENGTH") or 0)
    except ValueError:
        declared = 0
    if declared > settings.SECURE_LINK_MAX_BODY:
        raise ProblemError(413, "payload_too_large", "Тело запроса слишком большое.")
    try:
        size = len(request.body)
    except RequestDataTooBig as exc:
        raise ProblemError(413, "payload_too_large", "Тело запроса слишком большое.") from exc
    if size > settings.SECURE_LINK_MAX_BODY:
        raise ProblemError(413, "payload_too_large", "Тело запроса слишком большое.")


def _valid_id(link_id: str) -> str:
    if not LINK_ID.match(link_id):
        raise not_found_or_expired()
    return link_id


class SecureLinkCreateView(APIView):
    throttle_classes = [SecureLinkCreateBurst, SecureLinkCreateDay]

    @extend_schema(
        summary="API-04: создать одноразовую ссылку (только шифртекст и метаданные)",
        request=SecureLinkCreateSerializer,
        responses={201: SecureLinkCreatedSerializer, 400: PROBLEM, 413: PROBLEM, 429: PROBLEM},
    )
    def post(self, request: Request) -> Response:
        _check_body_size(request)
        s = SecureLinkCreateSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        link = services.create_link(**s.validated_data)
        return Response(
            SecureLinkCreatedSerializer({"id": link.id, "expires_at": link.expires_at}).data,
            status=status.HTTP_201_CREATED,
        )


class SecureLinkMetaView(APIView):
    throttle_classes = [SecureLinkMeta]

    @extend_schema(
        summary="API-05: метаданные ссылки без шифртекста; состояние не меняется",
        responses={200: SecureLinkMetaSerializer, 404: PROBLEM, 429: PROBLEM},
    )
    def get(self, request: Request, link_id: str) -> Response:
        try:
            meta = services.link_meta(_valid_id(link_id))
        except services.LinkNotFound as exc:
            raise not_found_or_expired() from exc
        return Response(SecureLinkMetaSerializer(meta.__dict__).data)


class SecureLinkOpenView(APIView):
    """POST, не GET: предпросмотрщики ссылок не сжигают секрет (ДТ-05)."""

    throttle_classes = [SecureLinkOpen]

    @extend_schema(
        summary="API-06: выдать шифртекст; burn-ссылка сгорает при выдаче",
        request=None,
        responses={200: SecureLinkOpenedSerializer, 404: PROBLEM, 410: PROBLEM, 429: PROBLEM},
    )
    def post(self, request: Request, link_id: str) -> Response:
        _check_body_size(request)
        try:
            opened = services.open_link(_valid_id(link_id))
        except services.LinkNotFound as exc:
            raise not_found_or_expired() from exc
        except services.LinkAlreadyOpened as exc:
            raise ProblemError(410, "already_opened", "Ссылка уже была открыта.") from exc
        return Response(
            SecureLinkOpenedSerializer(
                {
                    "v": opened.v,
                    "alg": opened.alg,
                    "iv": b64url_encode(opened.iv),
                    "ciphertext": b64url_encode(opened.ciphertext),
                    "burn_after_read": opened.burn_after_read,
                    "expires_at": opened.expires_at,
                }
            ).data
        )
