"""Одноразовые ссылки: только шифртекст и метаданные (ФТ-22, ТЗ §10.4, ИНВ-13).

Нет полей для ключа, пароля, IP, User-Agent, пользователя. Шифртекст обнуляется при burn/истечении,
остаётся «надгробие» (id, статус, срок) до исходного `expires_at` (ДТ-06).
"""

import secrets
from datetime import timedelta

from django.db import models
from django.db.models import F, Q
from django.db.models.functions import Length
from django.utils import timezone

models.BinaryField.register_lookup(Length)

MAX_TTL = timedelta(days=7)
MAX_CIPHERTEXT_BYTES = 4096
IV_BYTES = 12


def new_link_id() -> str:
    """128 бит из CSPRNG, 22 символа base64url (ТЗ §10.4)."""
    return secrets.token_urlsafe(16)


class SecureLink(models.Model):
    class Status(models.TextChoices):
        ACTIVE = "active"
        CONSUMED = "consumed"
        EXPIRED = "expired"

    id = models.CharField(primary_key=True, max_length=22, default=new_link_id, editable=False)
    ciphertext = models.BinaryField(null=True, editable=False)
    iv = models.BinaryField(null=True, editable=False)
    alg = models.CharField(max_length=16, default="A256GCM")
    v = models.PositiveSmallIntegerField(default=1)
    burn_after_read = models.BooleanField(default=True)
    status = models.CharField(max_length=12, choices=Status.choices, default=Status.ACTIVE)
    created_at = models.DateTimeField(default=timezone.now)
    expires_at = models.DateTimeField(db_index=True)
    consumed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        constraints = [
            models.CheckConstraint(
                condition=Q(status__in=["active", "consumed", "expired"]),
                name="secure_link_status_valid",
            ),
            models.CheckConstraint(
                condition=~Q(status="active") | (Q(ciphertext__isnull=False) & Q(iv__isnull=False)),
                name="secure_link_active_has_data",
            ),
            models.CheckConstraint(
                condition=Q(status="active") | (Q(ciphertext__isnull=True) & Q(iv__isnull=True)),
                name="secure_link_inactive_has_no_data",
            ),
            models.CheckConstraint(
                condition=Q(ciphertext__isnull=True)
                | Q(ciphertext__length__lte=MAX_CIPHERTEXT_BYTES),
                name="secure_link_ciphertext_max_size",
            ),
            models.CheckConstraint(
                condition=Q(iv__isnull=True) | Q(iv__length=IV_BYTES),
                name="secure_link_iv_12_bytes",
            ),
            models.CheckConstraint(
                condition=Q(expires_at__gt=F("created_at"))
                & Q(expires_at__lte=F("created_at") + MAX_TTL),
                name="secure_link_ttl_bounds",
            ),
            models.CheckConstraint(
                condition=~Q(status="consumed") | Q(consumed_at__isnull=False),
                name="secure_link_consumed_has_time",
            ),
            models.CheckConstraint(condition=Q(alg="A256GCM"), name="secure_link_alg_known"),
        ]

    def __str__(self) -> str:
        # Без id: id вместе с ключом из ссылки — секрет получателя (ФТ-27.3).
        return f"secure link ({self.status})"
