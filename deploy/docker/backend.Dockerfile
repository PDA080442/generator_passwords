# Образ Django для staging/prod (ДЕП-13): не root, без dev-зависимостей, только чтение кода.
# Контекст сборки — корень репозитория:  docker build -f deploy/docker/backend.Dockerfile .
FROM ghcr.io/astral-sh/uv:0.13.10 AS uv

FROM python:3.13-slim
COPY --from=uv /uv /usr/local/bin/uv
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 UV_PROJECT_ENVIRONMENT=/opt/venv \
    UV_COMPILE_BYTECODE=1 PATH=/opt/venv/bin:$PATH SITE_RULES_DIR=/srv/site-rules
WORKDIR /app
COPY backend/pyproject.toml backend/uv.lock ./
RUN uv sync --frozen --no-dev --no-install-project && rm /usr/local/bin/uv
COPY backend/ ./
# Карточки правил сайтов (ДТ-02) — только опубликованные владельцем файлы из репозитория.
COPY docs/site-rules /srv/site-rules
RUN useradd --system --uid 10001 --no-create-home app && python -m compileall -q /app
USER app
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=10s --retries=3 CMD ["python", "manage.py", "healthcheck"]
# Access-лог gunicorn без IP, query и тел (ДЕП-12): метод, путь, статус, время.
CMD ["gunicorn", "config.wsgi:application", "--bind", "0.0.0.0:8000", "--workers", "3", \
     "--worker-tmp-dir", "/tmp", "--max-requests", "2000", "--max-requests-jitter", "200", \
     "--access-logfile", "-", "--access-logformat", "%(m)s %(U)s %(s)s %(L)s"]
