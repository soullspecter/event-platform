
from pathlib import Path

from config.settings import INPUT_DIR, RAW_DIR, OUTPUT_DIR
from config.table_settings import OUTPUT_TABLES_DIR

from document_processing.converter import process_conversion
from document_processing.normalizer import process_normalization
from document_processing.exporter import process_markdown_export
from document_processing.table_processing import process_column_filter

from event_extraction.services.file_processor import process_file


def prepare_documents() -> Path:
    print("=== ШАГ 1: Конвертация .doc -> .docx ===")
    process_conversion(INPUT_DIR, RAW_DIR)

    print("\n=== ШАГ 2: Нормализация документов ===")
    process_normalization(RAW_DIR, OUTPUT_DIR)

    print("\n=== ШАГ 2B: Очистка таблиц и нормализация активностей ===")
    process_column_filter(OUTPUT_DIR, OUTPUT_TABLES_DIR)

    print("\n=== ШАГ 3: Экспорт канонических DOCX в Markdown ===")
    markdown_dir = OUTPUT_DIR.parent / "markdown"
    process_markdown_export(OUTPUT_TABLES_DIR, markdown_dir)

    print(f"\n✓ Markdown-файлы: {markdown_dir}")
    print(f"✓ Docx без лишних колонок: {OUTPUT_TABLES_DIR}")

    return markdown_dir


def extract_markdown_files(markdown_dir: Path, locations: list[dict]) -> None:
    files = sorted(markdown_dir.glob("*.md"))

    if not files:
        print(f"В папке нет Markdown-файлов: {markdown_dir}")
        return

    for input_path in files:
        print(f"\nОбрабатываю: {input_path.name}")
        process_file(input_path, locations)
