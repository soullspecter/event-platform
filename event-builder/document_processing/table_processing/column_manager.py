
from docx.table import Table, _Cell
from docx.oxml.ns import qn

from document_processing.table_processing.header_matcher import (
    is_drop_header,
    is_target_column,
)


def get_row_cells(row, table):
    """
    Возвращает реальные XML-ячейки строки.
    Объединённая по горизонтали ячейка учитывается один раз.
    """
    return [
        _Cell(tc, table)
        for tc in row._tr.tc_lst
    ]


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
