
import shutil
import tempfile
from pathlib import Path

from config.settings import INPUT_DIR, RAW_DIR, OUTPUT_DIR
from config.table_settings import OUTPUT_TABLES_DIR

from document_processing.converter import process_conversion
from document_processing.normalizer import process_normalization
from document_processing.exporter import process_markdown_export
from document_processing.table_processing import process_column_filter

from event_extraction.services.file_processor import process_file


def prepare_documents(
    input_dir: Path = INPUT_DIR,
    raw_dir: Path = RAW_DIR,
    output_dir: Path = OUTPUT_DIR,
    tables_dir: Path = OUTPUT_TABLES_DIR,
    *,
    check_artifacts: bool = False,
) -> Path:
    print("=== ШАГ 1: Конвертация .doc -> .docx ===")
    process_conversion(input_dir, raw_dir)
    if check_artifacts and not any(raw_dir.glob("*.docx")):
        raise RuntimeError("Конвертация не создала DOCX")

    print("\n=== ШАГ 2: Нормализация документов ===")
    process_normalization(raw_dir, output_dir)
    if check_artifacts and not any(output_dir.glob("*.docx")):
        raise RuntimeError("Нормализация не создала DOCX")

    print("\n=== ШАГ 2B: Очистка таблиц и нормализация активностей ===")
    process_column_filter(output_dir, tables_dir)
    if check_artifacts and not any(tables_dir.glob("*.docx")):
        raise RuntimeError("Очистка таблиц не создала DOCX")

    print("\n=== ШАГ 3: Экспорт канонических DOCX в Markdown ===")
    markdown_dir = output_dir.parent / "markdown"
    process_markdown_export(tables_dir, markdown_dir)
    if check_artifacts and not any(markdown_dir.glob("*.md")):
        raise RuntimeError("Markdown не создан")

    print(f"\n✓ Markdown-файлы: {markdown_dir}")
    print(f"✓ Docx без лишних колонок: {tables_dir}")

    return markdown_dir


def prepare_single_document(source: Path) -> Path:
    """Prepare a single file locally and retain all intermediate artifacts."""
    suffix = source.suffix.lower()
    if suffix not in (".doc", ".docx", ".md"):
        raise ValueError("Поддерживаются .doc, .docx, .md")

    debug_root = INPUT_DIR.parent / "debug"
    debug_root.mkdir(parents=True, exist_ok=True)
    run_dir = Path(tempfile.mkdtemp(prefix="run-", dir=debug_root))
    print(f"Промежуточные файлы: {run_dir}")

    input_dir = run_dir / "input"
    input_dir.mkdir()
    staged = input_dir / source.name
    shutil.copy2(source, staged)

    if suffix == ".md":
        markdown_dir = run_dir / "markdown"
        markdown_dir.mkdir()
        shutil.copy2(staged, markdown_dir / staged.name)
    else:
        markdown_dir = prepare_documents(
            input_dir,
            run_dir / "raw_converted",
            run_dir / "output",
            run_dir / "output_tables",
            check_artifacts=True,
        )

    files = sorted(markdown_dir.glob("*.md"))
    if len(files) != 1:
        raise RuntimeError(f"Ожидался один Markdown, получено: {len(files)}")
    return files[0]


def extract_markdown_files(markdown_dir: Path, locations: list[dict]) -> None:
    files = sorted(markdown_dir.glob("*.md"))

    if not files:
        print(f"В папке нет Markdown-файлов: {markdown_dir}")
        return

    for input_path in files:
        print(f"\nОбрабатываю: {input_path.name}")
        process_file(input_path, locations)
