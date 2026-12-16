import json
from pathlib import Path

FIELDS = ('name', 'address', 'place')


def clean(value):
    if value is None:
        return None
    if not isinstance(value, str):
        raise ValueError('Поля локации должны быть строками или null')
    return ' '.join(value.split()) or None


def key(row):
    return tuple((clean(row.get(k)) or '').casefold() for k in FIELDS)


def normalize_catalog(rows):
    if not isinstance(rows, list):
        raise ValueError('locations должен быть JSON-массивом')
    result = {}
    for row in rows:
        if not isinstance(row, dict):
            raise ValueError('Некорректная запись справочника')
        # Allowlist: internal IDs and other metadata never enter the prompt.
        normalized = {k: clean(row.get(k)) for k in FIELDS}
        if any(normalized.values()):
            result.setdefault(key(normalized), normalized)
    return list(result.values())


def parse_catalog(raw: str) -> list[dict]:
    return normalize_catalog(json.loads(raw))


def read_catalog(path: Path) -> list[dict]:
    return parse_catalog(path.read_text(encoding='utf-8-sig'))


def resolve_locations(items, catalog, new_locations):
    by_key = {key(row): row for row in normalize_catalog(catalog)}
    for item in items:
        loc = item.get('location')
        if loc is None:
            continue
        if not isinstance(loc, dict):
            raise ValueError('Некорректная локация в ответе модели')
        normalized = {k: clean(loc.get(k)) for k in FIELDS}
        if not any(normalized.values()):
            item['location'] = None
            continue
        k = key(normalized)
        canonical = by_key.get(k)
        if canonical is None:
            canonical = new_locations.setdefault(k, normalized)
        item['location'] = dict(canonical)
