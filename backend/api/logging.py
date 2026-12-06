"""Фильтр логов (ИНВ-02, ФТ-22.8): без тел запросов, query-строк и request-объектов."""

import logging
import re

_QUERY = re.compile(r"(/[^\s?#]*)[?#][^\s]*")


class RedactingFilter(logging.Filter):
    def filter(self, record: logging.LogRecord) -> bool:
        # django.request кладёт в запись объект запроса —
        # обработчики могли бы сериализовать тело/заголовки.
        for attr in ("request", "server_time"):
            if hasattr(record, attr):
                setattr(record, attr, None)
        try:
            message = record.getMessage()
        except Exception:  # noqa: BLE001 — некорректные аргументы форматирования
            message = str(record.msg)
        record.msg = _QUERY.sub(r"\1", message)
        record.args = None
        return True
