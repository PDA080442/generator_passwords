from rest_framework import serializers

from .models import SiteRule


class RuleSerializer(serializers.Serializer):
    """Схема правила — docs/site-rules/rule.schema.json."""

    minLength = serializers.IntegerField(required=False)  # noqa: N815 — имена из JSON-схемы
    maxLength = serializers.IntegerField(required=False)  # noqa: N815
    required = serializers.ListField(
        child=serializers.ChoiceField(choices=["lower", "upper", "digit", "special"]),
        required=False,
    )
    allowedSpecials = serializers.CharField(required=False)  # noqa: N815
    forbiddenChars = serializers.CharField(required=False)  # noqa: N815
    maxConsecutive = serializers.IntegerField(required=False)  # noqa: N815
    noSpaces = serializers.BooleanField(required=False)  # noqa: N815
    asciiOnly = serializers.BooleanField(required=False)  # noqa: N815
    notes = serializers.CharField(required=False)


class SiteRuleSerializer(serializers.ModelSerializer):
    rule = RuleSerializer(read_only=True)

    class Meta:
        model = SiteRule
        fields = (
            "slug",
            "service_name_ru",
            "service_name_en",
            "service_url",
            "rule",
            "source_url",
            "source_quote",
            "source_attachment",
            "verified_on",
            "verified_by",
        )
        read_only_fields = fields
