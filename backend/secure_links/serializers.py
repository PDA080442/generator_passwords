import base64
import re

from django.conf import settings
from rest_framework import serializers

_B64URL = re.compile(r"^[A-Za-z0-9_-]+$")
LINK_ID = re.compile(r"^[A-Za-z0-9_-]{22}$")


def b64url_decode(value: str) -> bytes:
    """Строгий base64url без паддинга; неканоничные строки отвергаются."""
    if not isinstance(value, str) or not _B64URL.match(value) or len(value) % 4 == 1:
        raise serializers.ValidationError("not base64url", code="not_base64url")
    raw = base64.urlsafe_b64decode(value + "=" * (-len(value) % 4))
    if b64url_encode(raw) != value:
        raise serializers.ValidationError("non-canonical base64url", code="not_base64url")
    return raw


def b64url_encode(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


class StrictSerializer(serializers.Serializer):
    """Неизвестные поля отвергаются: сервер не примет случайно «password»/«key» (ИНВ-12)."""

    def to_internal_value(self, data):
        if not isinstance(data, dict):
            raise serializers.ValidationError(
                {"non_field_errors": ["object expected"]}, code="invalid"
            )
        unknown = set(data) - set(self.fields)
        if unknown:
            raise serializers.ValidationError(
                {"non_field_errors": ["unknown fields are not accepted"]}, code="unknown_fields"
            )
        return super().to_internal_value(data)


class SecureLinkCreateSerializer(StrictSerializer):
    v = serializers.ChoiceField(choices=[1], help_text="Версия протокола")
    alg = serializers.ChoiceField(choices=["A256GCM"])
    iv = serializers.CharField(help_text="base64url, 12 байт", max_length=32)
    ciphertext = serializers.CharField(
        help_text="base64url, шифртекст AES-GCM с тегом", max_length=6000
    )
    ttl_seconds = serializers.ChoiceField(choices=list(settings.SECURE_LINK_TTLS))
    burn_after_read = serializers.BooleanField(default=True)

    def validate_iv(self, value: str) -> bytes:
        raw = b64url_decode(value)
        if len(raw) != 12:
            raise serializers.ValidationError("iv must be 12 bytes", code="bad_iv_length")
        return raw

    def validate_ciphertext(self, value: str) -> bytes:
        raw = b64url_decode(value)
        if (
            not settings.SECURE_LINK_MIN_CIPHERTEXT
            <= len(raw)
            <= settings.SECURE_LINK_MAX_CIPHERTEXT
        ):
            raise serializers.ValidationError(
                "ciphertext size out of range", code="bad_ciphertext_size"
            )
        return raw


class SecureLinkCreatedSerializer(serializers.Serializer):
    id = serializers.CharField()
    expires_at = serializers.DateTimeField()


class SecureLinkMetaSerializer(serializers.Serializer):
    status = serializers.ChoiceField(choices=["active", "consumed"])
    expires_at = serializers.DateTimeField()
    burn_after_read = serializers.BooleanField()


class SecureLinkOpenedSerializer(serializers.Serializer):
    v = serializers.IntegerField()
    alg = serializers.CharField()
    iv = serializers.CharField(help_text="base64url")
    ciphertext = serializers.CharField(help_text="base64url")
    burn_after_read = serializers.BooleanField()
    expires_at = serializers.DateTimeField()
