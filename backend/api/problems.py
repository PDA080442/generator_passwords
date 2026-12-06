"""Ошибки API в формате `application/problem+json` (ТЗ §11): type, title, status, detail, code."""

from http import HTTPStatus

from django.http import Http404, JsonResponse
from rest_framework import exceptions, status
from rest_framework.response import Response
from rest_framework.views import exception_handler

PROBLEM_CONTENT_TYPE = "application/problem+json"


class ProblemError(exceptions.APIException):
    """Ошибка API с собственным машинным кодом."""

    def __init__(self, status_code: int, code: str, detail: str):
        self.status_code = status_code
        super().__init__(detail=detail, code=code)


def not_found_or_expired() -> ProblemError:
    # Единообразный ответ для «нет такого id», «истекла» и «просрочена» (ПР-API-06).
    return ProblemError(
        404, "not_found_or_expired", "Ссылка не найдена или срок её действия истёк."
    )


def problem_body(status_code: int, code: str, detail, extra: dict | None = None) -> dict:
    body = {
        "type": "about:blank",
        "title": HTTPStatus(status_code).phrase,
        "status": status_code,
        "code": code,
        "detail": detail,
    }
    if extra:
        body.update(extra)
    return body


def problem_exception_handler(exc, context):
    response = exception_handler(exc, context)
    if response is None:
        return None
    extra = None
    if isinstance(exc, ProblemError):
        code, detail = str(exc.get_codes()), str(exc.detail)
    elif isinstance(exc, exceptions.ValidationError):
        code, detail = "invalid", "Запрос не прошёл проверку."
        # Имена полей и коды ошибок без эха значений (значения могут быть чувствительными).
        extra = {"errors": _codes_only(exc.get_codes())}
    elif isinstance(exc, exceptions.Throttled):
        code, detail = "throttled", "Слишком много запросов. Повторите позже."
    elif isinstance(exc, (Http404, exceptions.NotFound)):
        code, detail = "not_found", "Не найдено."
    else:
        codes = exc.get_codes() if isinstance(exc, exceptions.APIException) else "error"
        code = codes if isinstance(codes, str) else "error"
        detail = str(getattr(exc, "detail", "Ошибка"))
    headers = {k: v for k, v in response.items() if k in ("Retry-After", "Allow")}
    return Response(
        problem_body(response.status_code, code, detail, extra),
        status=response.status_code,
        headers=headers,
        content_type=PROBLEM_CONTENT_TYPE,
    )


def _codes_only(codes):
    if isinstance(codes, dict):
        return {k: _codes_only(v) for k, v in codes.items()}
    if isinstance(codes, list):
        return [_codes_only(c) for c in codes]
    return codes


def api_not_found(request, exception=None):
    """handler404: JSON problem для /api/, обычная 404 для остального."""
    return JsonResponse(
        problem_body(status.HTTP_404_NOT_FOUND, "not_found", "Не найдено."),
        status=404,
        content_type=PROBLEM_CONTENT_TYPE,
    )
