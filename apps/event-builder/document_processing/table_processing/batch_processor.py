
import traceback
from pathlib import Path

from docx import Document

from document_processing.table_processing.table_processor import process_table


def filter_table_columns(src: Path, dst: Path) -> None:
    doc = Document(str(src))

    if not doc.tables:
        doc.save(str(dst))
        print("    Таблицы не найдены. Документ сохранён без изменений.")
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


def process_column_filter(src_dir: Path, dst_dir: Path) -> None:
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
