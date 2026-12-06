"""Чтение и проверка YAML-карточек `docs/site-rules/*.yml` (ДТ-02, ФТ-19.2, ПР-19.1)."""

from __future__ import annotations

import datetime as dt
import json
from dataclasses import dataclass
from pathlib import Path

import yaml
from jsonschema import Draft202012Validator


class CardError(Exception):
    pass


@dataclass(frozen=True)
class Card:
    path: Path
    data: dict


def _validator(directory: Path, name: str) -> Draft202012Validator:
    schema = json.loads((directory / name).read_text(encoding="utf-8"))
    return Draft202012Validator(schema)


def card_files(directory: Path) -> list[Path]:
    return sorted(p for p in directory.glob("*.yml") if not p.name.startswith("_"))


def load_cards(directory: Path) -> list[Card]:
    """Читает и валидирует все карточки; любая ошибка — CardError (вся загрузка отменяется)."""
    if not directory.is_dir():
        raise CardError(f"site rules directory not found: {directory}")
    card_schema = _validator(directory, "card.schema.json")
    rule_schema = _validator(directory, "rule.schema.json")
    cards: list[Card] = []
    errors: list[str] = []
    seen: set[str] = set()
    for path in card_files(directory):
        try:
            data = yaml.safe_load(path.read_text(encoding="utf-8"))
        except yaml.YAMLError as exc:
            errors.append(f"{path.name}: invalid YAML ({exc.__class__.__name__})")
            continue
        if isinstance(data, dict) and isinstance(data.get("verified_on"), dt.date):
            data["verified_on"] = data["verified_on"].isoformat()
        problems = [e.message for e in card_schema.iter_errors(data)]
        if not problems:
            problems += [f"rule: {e.message}" for e in rule_schema.iter_errors(data["rule"])]
            rule = data["rule"]
            if rule.get("minLength", 1) > rule.get("maxLength", 256):
                problems.append("rule: minLength > maxLength")
            try:
                verified = dt.date.fromisoformat(data["verified_on"])
                if verified > dt.date.today():
                    problems.append("verified_on is in the future")
            except ValueError:
                problems.append("verified_on is not a valid date")
            if path.stem != data["slug"]:
                problems.append("file name must equal slug")
            if data["slug"] in seen:
                problems.append("duplicate slug")
            seen.add(data["slug"])
        if problems:
            errors.append(f"{path.name}: " + "; ".join(problems))
        else:
            cards.append(Card(path, data))
    if errors:
        raise CardError("\n".join(errors))
    return cards
