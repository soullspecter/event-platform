
import re
import traceback
from pathlib import Path

from docx import Document
from docx.table import Table, _Cell
from docx.oxml.ns import qn

from config.table_settings import DROP_COLUMN_RE


# --------------------------------------------------
# 1. Регулярные выражения
# --------------------------------------------------

BULLET_RE = re.compile(r"^\s*[-–—•▪◦●○]\s*")
NUMBER_RE = re.compile(r"^\s*\d+(?:\s*\.\s*\d+)*\s*[.)]?\s*")
WHITESPACE_RE = re.compile(r"\s+")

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


# --------------------------------------------------
# 2. Очистка текста
# --------------------------------------------------

def clean_text(text: str) -> str:
    return WHITESPACE_RE.sub(" ", (text or "")).strip()


def clean_activity(text: str) -> str:
    text = (text or "").strip()

    while text:
        previous = text
        text = NUMBER_RE.sub("", text, count=1)
        text = BULLET_RE.sub("", text, count=1)
        text = text.strip()

        if text == previous:
            break

    return clean_text(text)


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


# --------------------------------------------------
# 3. Ячейки таблицы
# --------------------------------------------------

def get_row_cells(row, table):
    """
    Возвращает реальные XML-ячейки строки.
    Объединённая по горизонтали ячейка учитывается один раз.
    """
    return [
        _Cell(tc, table)
        for tc in row._tr.tc_lst
    ]


# --------------------------------------------------
# 4. Поиск столбцов
# --------------------------------------------------

def find_target_columns(table: Table) -> list[int]:
    if not table.rows:
        return []

    cells = get_row_cells(table.rows[0], table)

    return [
        index
        for index, cell in enumerate(cells)
        if is_target_column(cell.text)
    ]


def find_drop_columns(table: Table) -> list[int]:
    if not table.rows:
        return []

    cells = get_row_cells(table.rows[0], table)

    return [
        index
        for index, cell in enumerate(cells)
        if is_drop_header(cell.text)
    ]


# --------------------------------------------------
# 5. Удаление лишних столбцов
# --------------------------------------------------

def drop_columns_from_table(table: Table) -> int:
    """
    Удаляет лишние столбцы только в таблицах без объединений.
    Таблицы с объединёнными ячейками оставляет без изменений.
    """
    drop_indices = find_drop_columns(table)

    if not drop_indices:
        return 0

    grid_span_tag = qn("w:gridSpan")
    v_merge_tag = qn("w:vMerge")

    # Не меняем структуру таблиц с объединёнными ячейками.
    for row in table.rows:
        for tc in row._tr.tc_lst:
            tc_pr = tc.tcPr

            if tc_pr is not None and (
                tc_pr.find(grid_span_tag) is not None
                or tc_pr.find(v_merge_tag) is not None
            ):
                print(
                    "    ⚠ Найдены объединённые ячейки. "
                    "Удаление столбцов пропущено."
                )
                return 0

    tbl = table._tbl
    tr_tag = qn("w:tr")
    tc_tag = qn("w:tc")
    grid_col_tag = qn("w:gridCol")

    for index in sorted(drop_indices, reverse=True):
        for row in tbl.findall(tr_tag):
            cells = row.findall(tc_tag)

            if index < len(cells):
                row.remove(cells[index])

        if tbl.tblGrid is not None:
            columns = tbl.tblGrid.findall(grid_col_tag)

            if index < len(columns):
                tbl.tblGrid.remove(columns[index])

    print(
        "    ✓ Удалены колонки: "
        + ", ".join(str(index + 1) for index in sorted(drop_indices))
    )

    return len(drop_indices)


# --------------------------------------------------
# 6. Извлечение строк ячейки
# --------------------------------------------------

def split_cell_lines(cell) -> list[str]:
    lines = []

    for paragraph in cell.paragraphs:
        for line in (paragraph.text or "").splitlines():
            line = clean_text(line)

            if line:
                lines.append(line)

    return lines


# --------------------------------------------------
# 7. Формирование списка активностей
# --------------------------------------------------

def build_activity_list(
    lines: list[str],
) -> tuple[list[str], bool]:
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


# --------------------------------------------------
# 8. Нормализация ячейки
# --------------------------------------------------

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


# --------------------------------------------------
# 9. Обработка таблицы
# --------------------------------------------------

def process_table(table: Table) -> tuple[int, int]:
    dropped_columns = drop_columns_from_table(table)
    changed_cells = 0

    target_indices = find_target_columns(table)

    if not target_indices:
        return dropped_columns, changed_cells

    for row in table.rows[1:]:
        cells = get_row_cells(row, table)

        for column_index in target_indices:
            if column_index >= len(cells):
                continue

            try:
                if normalize_activity_lists(cells[column_index]):
                    changed_cells += 1

            except Exception as exc:
                print(
                    f"    ⚠ Ошибка обработки ячейки "
                    f"столбца {column_index + 1}: {exc}"
                )

    return dropped_columns, changed_cells


# --------------------------------------------------
# 10. Обработка DOCX
# --------------------------------------------------

def filter_table_columns(src: Path, dst: Path) -> None:
    doc = Document(str(src))

    if not doc.tables:
        print("    ⚠ Таблицы не найдены. Файл пропущен.")
        return

    total_changed_cells = 0
    total_dropped_columns = 0

    for table_number, table in enumerate(doc.tables, start=1):
        try:
            dropped_columns, changed_cells = process_table(table)

            total_dropped_columns += dropped_columns
            total_changed_cells += changed_cells

        except Exception as exc:
            print(
                f"    ⚠ Ошибка в таблице №{table_number}: {exc}"
            )

    doc.save(str(dst))

    print(f"    Удалено колонок: {total_dropped_columns}")
    print(
        "    Преобразовано ячеек с активностями: "
        f"{total_changed_cells}"
    )


# --------------------------------------------------
# 11. Пакетная обработка
# --------------------------------------------------

def process_column_filter(
    src_dir: Path,
    dst_dir: Path,
) -> None:
    dst_dir.mkdir(parents=True, exist_ok=True)

    files = sorted(src_dir.glob("*.docx"))

    for src in files:
        if src.name.startswith("~$"):
            continue

        dst = dst_dir / f"{src.stem}_без_лишних_колонок.docx"

        print(f"\n  [Columns] {src.name}")

        try:
            filter_table_columns(src, dst)
            print(f"    ✓ Готово: {dst.name}")

        except Exception as exc:
            print(f"    ✗ Ошибка: {exc}")
            traceback.print_exc()
