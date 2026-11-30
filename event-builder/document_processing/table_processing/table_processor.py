
from docx.table import Table

from document_processing.table_processing.column_manager import (
    drop_columns_from_table,
    find_target_columns,
    get_row_cells,
)
from document_processing.table_processing.cell_processor import (
    normalize_activity_lists,
)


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
