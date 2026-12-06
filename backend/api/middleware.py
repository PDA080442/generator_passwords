"""Жёсткие заголовки ответов API (ДТ-15, ФТ-22.11, ТЗ §11.3)."""

SECURE_LINKS_PREFIX = "/api/v1/secure-links/"


class ApiResponseHardeningMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        response = self.get_response(request)
        path = request.path
        if path.startswith("/api/"):
            # Публичный API без cookie (ДТ-15): ни одна cookie не уходит клиенту.
            for name in list(response.cookies.keys()):
                del response.cookies[name]
            response.headers.setdefault("X-Robots-Tag", "noindex")
            response.headers.setdefault("X-Content-Type-Options", "nosniff")
            if "Cache-Control" not in response.headers:
                response.headers["Cache-Control"] = "no-store"
        if path.startswith(SECURE_LINKS_PREFIX):
            response.headers["Cache-Control"] = "no-store"
            response.headers["Referrer-Policy"] = "no-referrer"
            response.headers["X-Robots-Tag"] = "noindex"
        return response
