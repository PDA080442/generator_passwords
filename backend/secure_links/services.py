"""Операции с одноразовыми ссылками (ТЗ §10.4). Атомарный burn — одним оператором в PostgreSQL."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timedelta

from django.db import IntegrityError, connection, transaction
from django.utils import timezone

from .models import SecureLink, new_link_id


class LinkNotFound(Exception):
    """Нет такого id, истекла или просрочена — снаружи неразличимо (ПР-API-06)."""


class LinkAlreadyOpened(Exception):
    """Burn-ссылка уже открыта, «надгробие» ещё не истекло (ДТ-06)."""


@dataclass(frozen=True)
class OpenedLink:
    ciphertext: bytes
    iv: bytes
    v: int
    alg: str
    burn_after_read: bool
    expires_at: datetime


TABLE = SecureLink._meta.db_table

# CTE возвращает значения ДО обнуления; FOR UPDATE сериализует конкурентные open (ПР-API-03).
_BURN_SQL_PG = f"""
WITH target AS (
    SELECT id, ciphertext, iv FROM {TABLE}
    WHERE id = %s AND status = 'active' AND expires_at > %s
    FOR UPDATE
)
UPDATE {TABLE} AS s
SET status = 'consumed', consumed_at = %s, ciphertext = NULL, iv = NULL
FROM target
WHERE s.id = target.id
RETURNING target.ciphertext, target.iv, s.v, s.alg, s.expires_at
"""  # noqa: S608 — имя таблицы из метаданных модели, значения — параметры


def create_link(
    *, ciphertext: bytes, iv: bytes, v: int, alg: str, ttl_seconds: int, burn_after_read: bool
) -> SecureLink:
    now = timezone.now()
    for _ in range(3):
        try:
            with transaction.atomic():
                return SecureLink.objects.create(
                    id=new_link_id(),
                    ciphertext=ciphertext,
                    iv=iv,
                    v=v,
                    alg=alg,
                    burn_after_read=burn_after_read,
                    created_at=now,
                    expires_at=now + timedelta(seconds=ttl_seconds),
                )
        except IntegrityError:  # коллизия 128-битного id практически невозможна
            continue
    raise RuntimeError("could not allocate secure link id")


def _expire_if_stale(link_id: str, now: datetime) -> None:
    SecureLink.objects.filter(
        id=link_id, status=SecureLink.Status.ACTIVE, expires_at__lte=now
    ).update(status=SecureLink.Status.EXPIRED, ciphertext=None, iv=None)


def _burn(link_id: str, now: datetime) -> OpenedLink | None:
    if connection.vendor == "postgresql":
        with transaction.atomic(), connection.cursor() as cur:
            cur.execute(_BURN_SQL_PG, [link_id, now, now])
            row = cur.fetchone()
        if row is None:
            return None
        ciphertext, iv, v, alg, expires_at = row
        return OpenedLink(bytes(ciphertext), bytes(iv), v, alg, True, expires_at)
    # Переносимый вариант (локальный SQLite): чтение + условный UPDATE; выигрывает ровно один.
    with transaction.atomic():
        link = SecureLink.objects.filter(
            id=link_id, status=SecureLink.Status.ACTIVE, expires_at__gt=now
        ).first()
        if link is None:
            return None
        updated = SecureLink.objects.filter(id=link_id, status=SecureLink.Status.ACTIVE).update(
            status=SecureLink.Status.CONSUMED, consumed_at=now, ciphertext=None, iv=None
        )
        if updated != 1:
            return None
        return OpenedLink(
            bytes(link.ciphertext), bytes(link.iv), link.v, link.alg, True, link.expires_at
        )


def open_link(link_id: str) -> OpenedLink:
    """Выдать шифртекст. Для burn — атомарно сжечь (сгорает при выдаче, даже если клиент
    не сможет расшифровать — О-11). Без burn — чтение без изменений."""
    now = timezone.now()
    link = SecureLink.objects.filter(id=link_id).defer("ciphertext", "iv").first()
    if link is None:
        raise LinkNotFound
    if link.status == SecureLink.Status.ACTIVE and link.expires_at <= now:
        _expire_if_stale(link_id, now)
        raise LinkNotFound
    if link.status == SecureLink.Status.CONSUMED:
        if link.expires_at > now:
            raise LinkAlreadyOpened
        raise LinkNotFound
    if link.status != SecureLink.Status.ACTIVE:
        raise LinkNotFound

    if link.burn_after_read:
        opened = _burn(link_id, now)
        if opened is None:
            # Проиграли гонку или ссылка истекла между запросами.
            if SecureLink.objects.filter(
                id=link_id, status=SecureLink.Status.CONSUMED, expires_at__gt=now
            ).exists():
                raise LinkAlreadyOpened
            raise LinkNotFound
        return opened

    full = SecureLink.objects.filter(
        id=link_id, status=SecureLink.Status.ACTIVE, expires_at__gt=now
    ).first()
    if full is None:
        raise LinkNotFound
    return OpenedLink(
        bytes(full.ciphertext), bytes(full.iv), full.v, full.alg, False, full.expires_at
    )


@dataclass(frozen=True)
class LinkMeta:
    status: str
    expires_at: datetime
    burn_after_read: bool


def link_meta(link_id: str) -> LinkMeta:
    """Метаданные без шифртекста и без изменения состояния (API-05)."""
    now = timezone.now()
    link = (
        SecureLink.objects.filter(id=link_id)
        .only("status", "expires_at", "burn_after_read")
        .first()
    )
    if link is None or link.expires_at <= now or link.status == SecureLink.Status.EXPIRED:
        raise LinkNotFound
    return LinkMeta(link.status, link.expires_at, link.burn_after_read)


def purge(now: datetime | None = None) -> tuple[int, int]:
    """Перевести просроченные active → expired и удалить всё с истёкшим сроком (ФТ-22.10).

    Возвращает (expired, deleted)."""
    now = now or timezone.now()
    expired = SecureLink.objects.filter(
        status=SecureLink.Status.ACTIVE, expires_at__lte=now
    ).update(status=SecureLink.Status.EXPIRED, ciphertext=None, iv=None)
    deleted, _ = SecureLink.objects.filter(expires_at__lte=now).delete()
    return expired, deleted


def expire_all() -> int:
    """Массовое истечение всех активных ссылок — после восстановления из бэкапа (ДАН-05)."""
    return SecureLink.objects.filter(status=SecureLink.Status.ACTIVE).update(
        status=SecureLink.Status.EXPIRED, ciphertext=None, iv=None
    )
