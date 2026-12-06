"""API-07: приём отчётов CSP (ТЗ §11.1).

Хранятся только в логе, без query/fragment и образцов кода.
"""

import json
import logging
from urllib.parse import urlsplit

from drf_spectacular.utils import OpenApiResponse, extend_schema
from rest_framework.parsers import BaseParser
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from .problems import ProblemError
from .throttling import CspReportThrottle

logger = logging.getLogger("csp")

KEEP = {
    "effective-directive",
    "violated-directive",
    "disposition",
    "status-code",
    "blocked-uri",
    "document-uri",
    "effectiveDirective",
    "blockedURL",
    "documentURL",
    "statusCode",
}
URL_KEYS = {"blocked-uri", "document-uri", "blockedURL", "documentURL"}
MAX_BODY = 8 * 1024


class _RawJsonParser(BaseParser):
    def parse(self, stream, media_type=None, parser_context=None):
        return stream.read(MAX_BODY + 1) if stream else b""


class CspReportParser(_RawJsonParser):
    media_type = "application/csp-report"


class ReportsJsonParser(_RawJsonParser):
    media_type = "application/reports+json"


class PlainJsonParser(_RawJsonParser):
    media_type = "application/json"


def _strip_url(value):
    """Оставляет только схему, хост и путь: без query и fragment (там могут быть секреты)."""
    if not isinstance(value, str):
        return None
    if value in {"inline", "eval", "self", "data", "blob", "wasm-eval"}:
        return value
    parts = urlsplit(value)
    if not parts.scheme:
        return value.split("?", 1)[0].split("#", 1)[0][:200]
    return f"{parts.scheme}://{parts.netloc}{parts.path}"[:200]


def sanitize_report(report: dict) -> dict:
    out = {}
    for k, v in report.items():
        if k not in KEEP:
            continue
        out[k] = _strip_url(v) if k in URL_KEYS else (v if isinstance(v, (int, str)) else None)
        if isinstance(out[k], str):
            out[k] = out[k][:200]
    return out


class CspReportView(APIView):
    throttle_classes = [CspReportThrottle]
    parser_classes = [CspReportParser, ReportsJsonParser, PlainJsonParser]

    @extend_schema(
        summary="API-07: отчёт CSP (Report-Only этап)",
        request={"application/csp-report": dict, "application/reports+json": dict},
        responses={204: OpenApiResponse(description="accepted"), 413: OpenApiResponse()},
    )
    def post(self, request: Request) -> Response:
        raw = request.data
        if not isinstance(raw, (bytes, bytearray)) or len(raw) > MAX_BODY:
            raise ProblemError(413, "payload_too_large", "Отчёт слишком большой.")
        try:
            payload = json.loads(raw or b"null")
        except ValueError:
            return Response(status=204)
        reports = payload if isinstance(payload, list) else [payload]
        for item in reports[:10]:
            if not isinstance(item, dict):
                continue
            body = item.get("csp-report") or item.get("body") or {}
            if isinstance(body, dict):
                clean = sanitize_report(body)
                if clean:
                    logger.warning("csp violation %s", json.dumps(clean, ensure_ascii=False))
        return Response(status=204)
