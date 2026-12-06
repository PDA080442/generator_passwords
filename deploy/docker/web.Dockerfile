# Образ веб-сервера: Caddy + пререндер фронтенда + статика админки (ДЕП-10, ADR-031/034).
# Контекст — корень репозитория. Домен обязателен и настоящий (О-01): без него сборка падает.
#   docker build -f deploy/docker/web.Dockerfile --build-arg GP_SITE_URL=https://<домен> .
ARG CADDY_VERSION=2.11

FROM node:24-bookworm-slim AS front
WORKDIR /repo
ARG GP_SITE_URL
# Аналитика выключена, пока не заданы оба значения (ADR-032).
ARG VITE_ANALYTICS_ENDPOINT=
ARG VITE_ANALYTICS_DOMAIN=
ENV GP_SITE_URL=${GP_SITE_URL} GP_REQUIRE_SITE_URL=1 \
    VITE_ANALYTICS_ENDPOINT=${VITE_ANALYTICS_ENDPOINT} VITE_ANALYTICS_DOMAIN=${VITE_ANALYTICS_DOMAIN}
COPY . .
RUN npm ci --no-audit --no-fund && npm run build -w frontend

FROM python:3.13-slim AS static
COPY --from=ghcr.io/astral-sh/uv:0.13.10 /uv /usr/local/bin/uv
ENV UV_PROJECT_ENVIRONMENT=/opt/venv PATH=/opt/venv/bin:$PATH
WORKDIR /app
COPY backend/pyproject.toml backend/uv.lock ./
RUN uv sync --frozen --no-dev --no-install-project
COPY backend/ ./
# collectstatic не обращается к БД и секретам: тестовый профиль настроек.
RUN DJANGO_ENV=test python manage.py collectstatic --noinput

FROM caddy:${CADDY_VERSION}-builder AS caddy
# Rate limit на веб-сервере (Э8.3.4); версия плагина закреплена коммитом.
RUN xcaddy build --with github.com/mholt/caddy-ratelimit@5625512f24f6f59d6f64fb3aafe5eecff0b286db

FROM caddy:${CADDY_VERSION}-alpine
COPY --from=caddy /usr/bin/caddy /usr/bin/caddy
COPY deploy/Caddyfile.prod.template /etc/caddy/Caddyfile
COPY deploy/caddy/ /etc/caddy/env/
COPY --from=front /repo/frontend/dist /srv/frontend
COPY --from=static /app/staticfiles /srv/django-static
RUN mkdir -p /var/log/caddy
