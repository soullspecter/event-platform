
import re

from config.table_settings import DROP_COLUMN_RE
from document_processing.table_processing.text_cleaner import clean_text


TARGET_COLUMN_PATTERNS = [
    r"краткое\s+описание",
    r"механизм\s+проведения\s*/\s*примечание",
    r"\bмероприятие\b",
    r"содержание\s+деятельности",
    r"наименование\s+мероприятия",
]

TARGET_COLUMN_RE = [
    re.compile(pattern, re.IGNORECASE)
    for pattern in TARGET_COLUMN_PATTERNS
]

GROUP_HEADER_RE = [
    re.compile(
        r"интерактивные\s+площадки\s+молодёжных\s+сообществ",
        re.IGNORECASE,
    )
]


def is_drop_header(text: str) -> bool:
    text = clean_text(text)
    return bool(text) and any(
        pattern.search(text) for pattern in DROP_COLUMN_RE
    )


def is_target_column(text: str) -> bool:
    text = clean_text(text)
    return bool(text) and any(
        pattern.search(text) for pattern in TARGET_COLUMN_RE
    )


def has_group_header(text: str) -> bool:
    text = clean_text(text)
    return any(pattern.search(text) for pattern in GROUP_HEADER_RE)
