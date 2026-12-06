"""Rate limit по IP (ТЗ §11.2, ФТ-22.9). Счётчики — в разделяемом кэше (settings.CACHES)."""

from rest_framework.throttling import SimpleRateThrottle


class _IpThrottle(SimpleRateThrottle):
    def get_cache_key(self, request, view):
        return self.cache_format % {"scope": self.scope, "ident": self.get_ident(request)}


def ip_throttle(scope_name: str) -> type[SimpleRateThrottle]:
    return type(
        f"{scope_name.title().replace('_', '')}Throttle", (_IpThrottle,), {"scope": scope_name}
    )


SecureLinkCreateBurst = ip_throttle("secure_link_create_burst")
SecureLinkCreateDay = ip_throttle("secure_link_create_day")
SecureLinkOpen = ip_throttle("secure_link_open")
SecureLinkMeta = ip_throttle("secure_link_meta")
SiteRulesThrottle = ip_throttle("site_rules")
CspReportThrottle = ip_throttle("csp_report")
HealthThrottle = ip_throttle("health")
