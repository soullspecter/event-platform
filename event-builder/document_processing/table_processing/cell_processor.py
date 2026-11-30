
from document_processing.table_processing.text_cleaner import (
    clean_text,
    clean_activity,
)
from document_processing.table_processing.header_matcher import has_group_header


def split_cell_lines(cell) -> list[str]:
    lines = []

    for paragraph in cell.paragraphs:
        for line in (paragraph.text or "").splitlines():
            line = clean_text(line)

            if line:
                lines.append(line)

    return lines


def build_activity_list(lines: list[str]) -> tuple[list[str], bool]:
    activities = []
    group_found = False

    for line in lines:
        if has_group_header(line):
            group_found = True
            continue

        activity = clean_activity(line)

        if activity:
            activities.append(activity)

    return activities, group_found


def normalize_activity_lists(cell) -> bool:
    if cell.tables:
        return False

    lines = split_cell_lines(cell)

    if not lines:
        return False

    activities, group_found = build_activity_list(lines)

    if not group_found or not activities:
        return False

    normalized_text = "\n".join(
        f"{index}. {activity}"
        for index, activity in enumerate(activities, start=1)
    )

    if normalized_text == (cell.text or "").strip():
        return False

    cell.text = normalized_text
    return True
